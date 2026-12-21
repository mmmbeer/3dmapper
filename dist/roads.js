import {reliefAt} from './relief.js'
import {landform,wooded} from './layers.js'
import {inside} from './outlines.js'
import {roadWeight} from './scale.js'
import {surfaces,radiusOf} from './biomes.js'
import {centerline} from './strokes.js'
import {clamp,hex,key,noise,mix} from './world.js'
import {Queue} from './rivers.js'

// Multipliers on grade, steering, rough ground and local variations in cost.
// Wide roads favor long sightlines. Walkers can take short, steep bends.
export const styles={
  dirt:{name:'Dirt road',width:.18,slope:8,turn:.38,rough:.8,wander:.64,colors:['#805132','#ca854b','#ffda91']},
  stone:{name:'Cobblestone',width:.25,slope:12,turn:1.15,rough:1.25,wander:.28,colors:['#514747','#95877b','#e0d7bc']},
  cart:{name:'Cart track',width:.20,slope:10,turn:.6,rough:1,wander:.53,colors:['#79502f','#dab16d','#ad8047']},
  trail:{name:'Footpath',width:.10,slope:3,turn:.14,rough:.23,wander:1.15,colors:['#724428','#b37943','#efb26a']},
  gravel:{name:'Gravel',width:.22,slope:9,turn:.83,rough:.95,wander:.45,colors:['#69594a','#a89a84','#d6c6a7']},
  snow:{name:'Snow cobble',width:.25,slope:13,turn:1.2,rough:1.32,wander:.23,colors:['#615958','#a39d9d','#fffefa']}
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const lerp=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)]
const point=p=>[p.x,p.z]
const vertex=([x,z])=>({x,z})
const EPS=1e-6
const bin=(x,z)=>128*Math.floor(x)+Math.floor(z)
function project([x,z],{a,b}){
  const dx=b.x-a.x,dz=b.z-a.z
  const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1))
  const p=[a.x+t*dx,a.z+t*dz]
  return {p,d:Math.hypot(x-p[0],z-p[1])}
}
function nearby(bins,[x,z],radius){
  const found=new Set()
  for(let i=Math.floor(x-radius);i<=x+radius;i++)
    for(let j=Math.floor(z-radius);j<=z+radius;j++)
      for(const s of bins.get(bin(i,j))||[])found.add(s)
  return found
}
// Retain the original samples at turns, discarding only points within
// tolerance of the retained segments. Never move a bend or fit a spline.
function simplifyStroke(points,tolerance){
  if(points.length<3)return points.slice()
  const end=points.length-1,keep=new Uint8Array(points.length)
  keep[0]=keep[end]=1
  const stack=[[0,end]]
  while(stack.length){
    const [lo,hi]=stack.pop()
    const [x,z]=points[lo],dx=points[hi][0]-x,dz=points[hi][1]-z
    const length2=dx*dx+dz*dz||1
    let far=tolerance*tolerance,split=-1
    for(let i=lo+1;i<hi;i++){
      const u=points[i][0]-x,v=points[i][1]-z,t=clamp((u*dx+v*dz)/length2)
      const d=(u-t*dx)**2+(v-t*dz)**2
      if(d>far){far=d;split=i}
    }
    if(split!==-1){
      keep[split]=1
      stack.push([lo,split],[split,hi])
    }
  }
  return points.filter((_,i)=>keep[i])
}

// Draw follows the pointer. Only the last sample can move to finish
// a snap, so tight turns immediately before a junction survive.
export function drawnRoad(samples,pointer,end=pointer){
  const points=samples.slice()
  if(points.length>1&&dist(points.at(-1),pointer)<.012)points.pop()
  if(dist(points.at(-1),end)>.005)points.push(end)
  if(points.length<2||points.length===2&&dist(points[0],points[1])<.025)return []
  return simplifyStroke(points,.012)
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
function groups(n){
  const parent=Array.from({length:n},(_,i)=>i)
  function root(i){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i
  }
  return {root,join:(a,b)=>{parent[root(a)]=root(b)}}
}

// Derive connectivity from the same curves used for painting and bridges.
// A node records each distinct approach, including both halves of a through
// road. Adjacent segments that touch at a sample contribute only one arm.
export function roadNetwork(paths){
  const strokes=paths.filter(p=>p.type==='Road'&&p.points.length>1).map((path,id)=>({
    path,id,width:roadWeight(path.width),kind:path.kind??'dirt',samples:sample(path)
  }))
  const bins=new Map(),nodes=new Map(),components=groups(strokes.length)
  function meet(p,s,t){
    const k=p.map(v=>Math.round(v*1e5)).join(',')
    if(!nodes.has(k))nodes.set(k,{p,angles:[],roads:new Set(),width:0})
    const node=nodes.get(k)
    components.join(s.road.id,t.road.id)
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
  return {strokes,junctions,segments:(p,r)=>nearby(bins,p,r),nearest,snap,sameRoad,component:components.root}
}

// Terrain-aware paths adapt Galin et al., Procedural Generation of Roads
// (2010). Twenty-four headings avoid axes imposed by a hex or square grid.
const step=.32,half=95,size=half*2+1,total=size*size
const moves=[]
for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){
  if(Math.min(Math.abs(x),Math.abs(z))!==1)continue
  const length=Math.hypot(x,z)
  moves.push({x,z,offset:x+z*size,len:step*length,ux:x/length,uz:z/length})
}
const at=(x,z)=>x+half+(z+half)*size
const coord=i=>[(i%size-half)*step,(Math.floor(i/size)-half)*step]
export function roadPlanner(world,height,channels=[],network=roadNetwork(world.paths)){
  const saddle=new Float32Array(total),exposure=new Float32Array(total)
  const river=new Float32Array(total),grades=new Float64Array(total).fill(NaN)
  const cost=new Float32Array(total),rough=new Float32Array(total),variation=new Float32Array(total)
  for(const c of channels)for(const p of c.samples){
    const r=p.width*.5+.2
    for(let x=Math.max(-half,Math.ceil((p.x-r)/step));x<=Math.min(half,(p.x+r)/step);x++)
    for(let z=Math.max(-half,Math.ceil((p.z-r)/step));z<=Math.min(half,(p.z+r)/step);z++){
      const i=at(x,z)
      if(Math.hypot(x*step-p.x,z*step-p.z)<=r)river[i]=Math.max(river[i],1+p.width*2)
    }
  }
  // Charge more for following an existing road than for crossing it.
  // Store a local tangent to favor transverse approaches at intersections.
  const proximity=new Float32Array(total),txRoad=new Float32Array(total),tzRoad=new Float32Array(total)
  function indexRoad({samples,width}){
    const r=.58+.63*width
    for(let j=1;j<samples.length;j++){
      const a=samples[j-1],b=samples[j],l=Math.hypot(a.x-b.x,a.z-b.z)
      if(l<EPS)continue
      for(let x=Math.max(-half,Math.ceil((Math.min(a.x,b.x)-r)/step));x<=Math.min(half,(Math.max(a.x,b.x)+r)/step);x++)
      for(let z=Math.max(-half,Math.ceil((Math.min(a.z,b.z)-r)/step));z<=Math.min(half,(Math.max(a.z,b.z)+r)/step);z++){
        const i=at(x,z),f=1-project([x*step,z*step],{a,b}).d/r
        if(f<=proximity[i])continue
        proximity[i]=f
        txRoad[i]=(b.x-a.x)/l;tzRoad[i]=(b.z-a.z)/l
      }
    }
  }
  network.strokes.forEach(indexRoad)
  function read(i){
    if(!Number.isNaN(grades[i]))return grades[i]
    const [x,z]=coord(i),h=height(x,z)
    grades[i]=h
    if(h>.022){
      const b=landform(world,key(...hex(x,z)),x,z)??7
      rough[i]=surfaces[b].cost+(b===3&&wooded(world,key(...hex(x,z)),x,z)?.4:0)
      variation[i]=noise(x*.52,z*.52,world.seed+318)**2
      // Sample beyond individual mesh facets. Favor notches with high
      // shoulders and two descending approaches over exposed ridge tops.
      if(h>.5){
        const local=reliefAt(height,x,z,h,.66),wide=reliefAt(height,x,z,h,1.22)
        saddle[i]=clamp(2.8*local.pass+1.7*wide.pass)
        exposure[i]=(1-saddle[i])*(1.9*local.ridge+.8*wide.ridge+.58*Math.max(0,h-.8))
        rough[i]*=1-.72*saddle[i]
      }
      cost[i]=1+Math.max(0,.22-h)*6+river[i]*1.9
    }
    return h
  }
  function dry(a,b){
    const n=Math.ceil(dist(a,b)/.09)
    for(let i=1;i<n;i++)if(height(...lerp(a,b,i/n))<=.022)return false
    return true
  }
  function anchor(p){
    const x=Math.round(p[0]/step),z=Math.round(p[1]/step)
    let best=-1,d=Infinity
    for(let a=Math.max(-half,x-1);a<=Math.min(half,x+1);a++)
    for(let b=Math.max(-half,z-1);b<=Math.min(half,z+1);b++){
      const i=at(a,b),q=coord(i),l=dist(p,q)
      if(l<d&&read(i)>.022&&dry(p,q)){d=l;best=i}
    }
    return best
  }
  // Round off the search polygon. A smooth lateral offset follows a seeded
  // field on flat ground and fades at rivers, mountains and pinned ends.
  function smooth(line,style,guided){
    const raw=[line[0]]
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],n=Math.ceil(dist(a,b)/.26)
      for(let j=1;j<n;j++)raw.push(lerp(a,b,j/n))
      if(n)raw.push(b)
    }
    let points=raw
    const passes=guided?3:6
    for(let pass=0;pass<passes;pass++){
      const next=points.slice()
      for(let i=1;i<points.length-1;i++){
        const a=points[i-1],b=points[i+1],p=points[i]
        // Retain the reach of a hairpin. Its landing is rounded below.
        const reversal=(p[0]-a[0])*(b[0]-p[0])+(p[1]-a[1])*(b[1]-p[1])<0
        if(reversal)continue
        let q=lerp(p,lerp(a,b,.5),.62)
        if(pass===Math.floor(passes/2)){
          const dx=b[0]-a[0],dz=b[1]-a[1]
          const t=clamp(Math.min(i,points.length-1-i)/6)
          const offset=t*style.wander*.86*(noise(q[0]*.56,q[1]*.56,world.seed+99)-.5)
          const f=offset/(Math.hypot(dx,dz)||1)
          const k=at(Math.round(q[0]/step),Math.round(q[1]/step))
          if(!river[k]&&!proximity[k]&&height(...p)<.85)q=[q[0]-dz*f,q[1]+dx*f]
        }
        const h=height(...q)
        const rise=(u,v)=>Math.abs(height(...u)-height(...v))/Math.max(.06,dist(u,v))
        if(h>.045&&Math.abs(h-height(...p))<.095&&
          Math.max(rise(next[i-1],q),rise(q,b))<=Math.max(.27,rise(a,p),rise(p,b))+.053&&
          dry(next[i-1],q)&&dry(q,b))next[i]=q
      }
      points=next
    }
    // Give a tight reversal a short curved landing. Only round internal
    // nodes of a leg. Its pinned guide points and river crossings stay put.
    const rounded=[points[0]]
    for(let i=1;i<points.length-1;i++){
      const a=points[i-1],p=points[i],b=points[i+1]
      const dot=(p[0]-a[0])*(b[0]-p[0])+(p[1]-a[1])*(b[1]-p[1])
      const k=at(Math.round(p[0]/step),Math.round(p[1]/step))
      if(dot<.54*dist(a,p)*dist(p,b)&&!river[k]&&!proximity[k]){
        const l=lerp(p,a,.43),r=lerp(p,b,.43),arc=[]
        for(let j=0;j<=5;j++){
          const t=j/5
          arc.push(lerp(lerp(l,p,t),lerp(p,r,t),t))
        }
        if(arc.every((q,j)=>height(...q)>.055&&Math.abs(height(...q)-height(...p))<.15&&
          dry(j?arc[j-1]:rounded.at(-1),q))){
          rounded.push(...arc)
          continue
        }
      }
      rounded.push(p)
    }
    rounded.push(points.at(-1))
    return rounded
  }
  const best=new Float64Array(total),prev=new Int32Array(total),heading=new Int8Array(total)
  // A failed search exhausts a landmass. Remember it so village batches
  // and repeated preview drags don't keep searching across open sea.
  const region=new Int32Array(total)
  let regionId=0
  const anchors=new WeakMap()
  function island(p){
    if(!anchors.has(p))anchors.set(p,anchor(p))
    return region[anchors.get(p)]??-1
  }
  function accessible(p){return height(...p)>.022&&island(p)>=0}
  function route(start,end,kind='dirt',guided=false){
    const style=styles[kind]
    const preferred={stone:.21,snow:.2,gravel:.28,cart:.26,dirt:.31,trail:.46}[kind]
    if(dist(start,end)<.09||height(...start)<=.022||height(...end)<=.022)return null
    const from=anchor(start),to=anchor(end)
    if(from<0||to<0||region[from]!==region[to])return null
    if(dist(start,end)<.55&&dry(start,end))return [start,end]
    const direct=dist(start,end),gx=(end[0]-start[0])/direct,gz=(end[1]-start[1])/direct
    const queue=new Queue(),tx=to%size,tz=Math.floor(to/size)
    best.fill(Infinity);best[from]=0;heading[from]=-1
    queue.push({i:from,g:0},0)
    while(queue.items.length){
      const {value:{i,g}}=queue.pop()
      if(g>best[i])continue
      if(i===to){
        const line=[end]
        for(let k=i;k!==from;k=prev[k])line.push(coord(k))
        line.push(coord(from),start)
        // A rounded endpoint may land just behind the user's pin. Drop
        // this grid anchor when the pin can reach the next node directly.
        if(line.length>3&&dry(start,line.at(-3)))line.splice(-2,1)
        if(line.length>3&&dry(end,line[2]))line.splice(1,1)
        return smooth(line.reverse(),style,guided)
      }
      const x=i%size,z=Math.floor(i/size),last=moves[heading[i]]
      for(let d=0;d<moves.length;d++){
        const m=moves[d],u=x+m.x,v=z+m.z,j=i+m.offset
        if(u<0||u>=size||v<0||v>=size||best[j]<=g+m.len)continue
        const h=read(j)
        if(h<=.022)continue
        const turn=last?1-last.ux*m.ux-last.uz*m.uz:0
        const slope=(h-grades[i])/m.len
        const align=txRoad[j]*m.ux+tzRoad[j]*m.uz
        const overlap=proximity[j]*(.65+4.5*align*align)
        const lateral=Math.abs(((u-half)*step-start[0])*gz-((v-half)*step-start[1])*gx)
        const detour=guided?.94*Math.max(0,lateral-1.35-direct*.13)**2:0
        const terrain=cost[j]+style.rough*(rough[j]+exposure[j])+style.wander*variation[j]+overlap+detour
        // Look along the entire traverse, including the spaces between
        // grid nodes. Small bumps can be graded away by the roadbed.
        // A sustained steep grade costs more than a longer contour climb.
        const base=g+m.len*terrain
        if(base>=best[j])continue
        const count=Math.ceil(m.len/.155)
        let deviation=0,dryLand=true
        for(let k=1;k<count;k++){
          const t=k/count,y=height((x-half+m.x*t)*step,(z-half+m.z*t)*step)
          if(y<=.022){dryLand=false;break}
          deviation=Math.max(deviation,Math.abs(y-mix(grades[i],h,t)))
        }
        if(!dryLand)continue
        const change=2*Math.max(0,deviation-.028)/m.len
        const excess=Math.max(0,Math.abs(slope)+.42*change-preferred)
        const climb=slope*slope+.72*change*change+6.5*excess*excess
        const pass=Math.max(saddle[i],saddle[j])
        const bend=style.turn*turn*(Math.abs(slope)>.14?.62:1)
        const next=base+m.len*style.slope*climb*(1-.29*pass)+bend
        if(next>=best[j]||!dry(coord(i),coord(j)))continue
        best[j]=next;prev[j]=i;heading[j]=d
        queue.push({i:j,g:next},next+step*Math.hypot(tx-u,tz-v))
      }
    }
    regionId++
    for(let i=0;i<total;i++)if(best[i]!==Infinity)region[i]=regionId
    return null
  }
  // Keep distinct turns as exact pins, leaving terrain search to choose
  // each intervening stretch. A drag across water can still go around it.
  function guidedRoute(samples,kind){
    const start=samples[0],end=samples.at(-1)
    if(!accessible(start)||!accessible(end))return null
    const pins=simplifyStroke(samples,.33)
    const result=[start]
    for(let i=1;i<pins.length;i++){
      const p=pins[i],last=result.at(-1)
      if(i<pins.length-1&&(!accessible(p)||dist(last,p)<.2||dist(p,end)<.12))continue
      const leg=route(last,p,kind,true)
      if(!leg){
        if(i<pins.length-1)continue
        return route(start,end,kind,true)
      }
      result.push(...leg.slice(1))
    }
    return result.length>1?result:null
  }
  return {route,guidedRoute,island,accessible,indexRoad}
}

// Add short links first, reusing any connected stretch serving a village.
// Recheck the network after each link since it may also cross a third road.
export function connectVillages(world,planner,kind,width){
  const added=[],failed=new Set(),villages=world.villages
  let budget=80000-world.paths.reduce((n,p)=>n+p.points.length,0)
  for(;;){
    const net=roadNetwork([...world.paths,...added])
    const entries=villages.map(([x,z],i)=>{
      const poly=villages[i][5]
      if(poly){
        let best
        for(const road of net.strokes)for(const p of road.samples){
          const d=Math.hypot(p.x-x,p.z-z)
          if((!best||d<best.d)&&inside([p.x,p.z],poly))best={d,p:[p.x,p.z],id:net.component(road.id)}
        }
        return best??{p:[x,z],id:-i-1}
      }
      const near=net.nearest([x,z],radiusOf(villages[i])+.08)
      const gate=[x,z+.32]
      return near?{p:near.p,id:net.component(near.road.id)}:{p:planner.accessible(gate)?gate:[x,z],id:-i-1}
    })
    if(new Set(entries.map(e=>e.id)).size<=1)return {added,complete:true}
    let link
    function offer(a,b){
      const d=dist(a,b)
      if(link&&link.d<=d)return
      if(planner.island(a)!==planner.island(b))return
      const k=JSON.stringify([a,b])
      if(!failed.has(k))link={a,b,d,k}
    }
    for(let i=0;i<entries.length;i++){
      const a=entries[i]
      for(let j=i+1;j<entries.length;j++){
        const b=entries[j]
        if(a.id!==b.id)offer(a.p,b.p)
      }
    }
    // Prefer a branch into the middle of an established route when closer.
    const occupied=new Set(entries.map(e=>e.id))
    for(const a of entries)for(const road of net.strokes){
      const id=net.component(road.id)
      if(id===a.id||!occupied.has(id))continue
      let best
      for(let i=1;i<road.samples.length;i++){
        const start=road.samples[i-1],end=road.samples[i],limit=best?.d??link?.d??Infinity
        if(Math.min(start.x,end.x)>a.p[0]+limit||Math.max(start.x,end.x)<a.p[0]-limit||
          Math.min(start.z,end.z)>a.p[1]+limit||Math.max(start.z,end.z)<a.p[1]-limit)continue
        const q=project(a.p,{a:start,b:end})
        if(!best||q.d<best.d)best=q
      }
      if(best)offer(a.p,best.p)
    }
    if(!link)return {added,complete:false}
    const points=planner.route(link.a,link.b,kind)
    failed.add(link.k)
    if(!points)continue
    if(points.length>budget||world.paths.length+added.length>=2500)return {added,complete:false,full:true}
    budget-=points.length
    planner.indexRoad({samples:points.map(vertex),width:roadWeight(width)})
    added.push({type:'Road',kind,width,routed:true,points})
  }
}

// Paint all shoulders before the surfaces, so no outer stroke cuts across
// another road at a junction. Use the same renderer for the palette samples.
export function drawRoads(ctx,net){
  const lines=net.strokes.map(s=>{
    const path=new Path2D()
    path.moveTo(s.samples[0].x,s.samples[0].z)
    for(const v of s.samples)path.lineTo(v.x,v.z)
    return {...s,line:path}
  }).sort((a,b)=>a.width-b.width)
  ctx.save()
  ctx.lineJoin=ctx.lineCap='round'
  ctx.setLineDash([])
  function paint(s,mult,c){
    ctx.lineWidth=s.width*mult
    ctx.strokeStyle=c
    ctx.stroke(s.line)
  }
  for(const [index,mult] of [1.34,1.12,.8].entries()){
    for(const s of lines)paint(s,mult,styles[s.kind].colors[index])
    for(const {p,width,kind} of net.junctions){
      ctx.fillStyle=styles[kind].colors[index]
      ctx.beginPath();ctx.arc(...p,width*mult*.66,0,2*Math.PI);ctx.fill()
    }
  }
  for(const s of lines){
    if(s.kind==='cart'){
      paint(s,.74,'#ffe0a1')
      paint(s,.32,'#9e924c')
      paint(s,.16,'#ac9f58')
    }
    if(s.kind==='gravel'){
      paint(s,.56,'#c0ae94')
    }
    if(s.kind==='stone'||s.kind==='snow'){
      paint(s,.76,s.kind==='snow'?'#f5f3ed':'#c1b6a5')
    }
    if(s.kind==='trail')paint(s,.46,'#e4b071')
  }
  ctx.restore()
}

// Replace just the surface. Preserve the exact centerline and width,
// including on curved strokes saved before road types were introduced.
export function resurface(paths,road,kind){
  const i=paths.indexOf(road?.path)
  if(i<0||road.path.type!=='Road'||!Object.hasOwn(styles,kind)||(road.path.kind??'dirt')===kind)return false
  paths[i]={...road.path,kind}
  return true
}
