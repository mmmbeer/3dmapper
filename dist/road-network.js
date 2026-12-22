import {roadWeight} from './scale.js'
import {centerline} from './strokes.js'
import {dist,point,vertex,EPS,project} from './road-geometry.js'
const bin=(x,z)=>128*Math.floor(x)+Math.floor(z)
function nearby(bins,[x,z],radius){
  const found=new Set()
  for(let i=Math.floor(x-radius);i<=x+radius;i++)
    for(let j=Math.floor(z-radius);j<=z+radius;j++)
      for(const s of bins.get(bin(i,j))||[])found.add(s)
  return found
}
function crossing({a,b},{a:c,b:d}){
  const dx=b.x-a.x,dz=b.z-a.z,ux=d.x-c.x,uz=d.z-c.z
  const det=dx*uz-ux*dz
  if(Math.abs(det)<1e-10)return
  const t=((c.x-a.x)*uz-(c.z-a.z)*ux)/det,u=((c.x-a.x)*dz-(c.z-a.z)*dx)/det
  if(t>=-EPS&&t<=1+EPS&&u>=-EPS&&u<=1+EPS)return [a.x+t*dx,a.z+t*dz]
}
function sample(path){
  return centerline(path).map(vertex)
}
function representative(parent,i){
  while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
  return i
}

// Derive connectivity from the same curves used for painting and bridges.
// A node records each distinct approach, including both halves of a through
// road. Adjacent segments that touch at a sample contribute only one arm.
export function roadNetwork(paths){
  const strokes=paths.filter(p=>p.type==='Road'&&p.points.length>1).map((path,id)=>({
    path,id,width:roadWeight(path.width,path.fine===true),kind:path.kind??'dirt',samples:sample(path)
  }))
  const bins=new Map(),nodes=new Map(),parent=strokes.map(r=>r.id)
  function meet(p,s,t){
    const k=p.map(v=>Math.round(v*1e5)).join(',')
    if(!nodes.has(k))nodes.set(k,{p,angles:[],roads:new Set(),width:0})
    const node=nodes.get(k)
    parent[representative(parent,s.road.id)]=representative(parent,t.road.id)
    for(const {a,b,road} of [s,t]){
      node.roads.add(road)
      if(road.width>node.width){node.width=road.width;node.kind=road.kind}
      for(const v of [a,b]){
        if(dist(point(v),p)<EPS)continue
        const angle=Math.atan2(v.z-p[1],v.x-p[0])
        if(!node.angles.some(u=>Math.cos(u-angle)>.99999))node.angles.push(angle)
      }
    }
  }
  for(const road of strokes){
    const {samples}=road
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],s={a,b,road,i}
      if(Math.hypot(a.x-b.x,a.z-b.z)<EPS)continue
      const seen=new Set()
      for(let x=Math.floor(Math.min(a.x,b.x)-EPS);x<=Math.max(a.x,b.x)+EPS;x++)
      for(let z=Math.floor(Math.min(a.z,b.z)-EPS);z<=Math.max(a.z,b.z)+EPS;z++){
        const id=bin(x,z)
        if(!bins.has(id))bins.set(id,[])
        for(const t of bins.get(id)){
          if(seen.has(t)||t.road===road&&i-t.i<=1)continue
          seen.add(t)
          const p=crossing(s,t)
          if(p)meet(p,s,t)
          else if(t.road!==road){
            // Collinear extensions share an endpoint without a crossing.
            for(const v of [a,b])if((v===samples[0]||v===samples.at(-1))&&project(point(v),t).d<EPS)meet(point(v),s,t)
            for(const v of [t.a,t.b])if((v===t.road.samples[0]||v===t.road.samples.at(-1))&&project(point(v),s).d<EPS)meet(point(v),s,t)
          }
        }
        bins.get(id).push(s)
      }
    }
  }
  const junctions=[...nodes.values()].filter(n=>n.angles.length>=3)
  return roadQueries({strokes,junctions,bins,parent})
}

// Reconnect spatial queries after structured cloning the worker's graph.
export function roadQueries(graph){
  const {strokes,junctions,bins,parent}=graph
  const component=i=>representative(parent,i)
  function nearest(p,radius,accept=()=>true){
    let best
    for(const s of nearby(bins,p,radius)){
      if(!accept(s.road))continue
      const q=project(p,s)
      if(q.d<=radius&&(!best||q.d<best.d))best={...q,road:s.road}
    }
    return best
  }
  function snap(p){
    let match,score=Infinity
    const offer=(v,range,factor)=>{
      const d=dist(v,p)
      if(d<=range&&d*factor<score){match=v;score=d*factor}
    }
    for(const s of nearby(bins,p,.72)){
      const {width,samples}=s.road
      const range=Math.min(.7,.235+width*.58)
      offer(project(p,s).p,range,1)
      for(const v of [s.a,s.b])if(v===samples[0]||v===samples.at(-1))offer(point(v),range+.06,.45)
    }
    for(const {p:v} of junctions)if(dist(v,p)<.23)return v
    return match
  }
  function sameRoad(a,b){
    const ids=new Set()
    for(const s of nearby(bins,a,.005))if(project(a,s).d<1e-5)ids.add(s.road.id)
    for(const s of nearby(bins,b,.005))if(ids.has(s.road.id)&&project(b,s).d<1e-5)return true
    return false
  }
  return {strokes,junctions,segments:(p,r)=>nearby(bins,p,r),nearest,snap,sameRoad,component,snapshot:()=>graph}
}
