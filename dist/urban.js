// Overland adaptation of Emilien et al. (2012), terrain and accessibility
// interests, and Vanegas et al. (2012), frontage strips with street access.
// Coordinates are world XZ. The local front of a lot points toward its road.
import {offset,distance,bearing,closest,ring} from './landmarks.js'
import {footprints,modelName} from './models.js'
import {laneWidth} from './scale.js'

const dot=(p,u)=>p[0]*u[0]+p[1]*u[1]
const sub=(p,q)=>[p[0]-q[0],p[1]-q[1]]
const dir=a=>[Math.cos(a),Math.sin(a)]
const extent=(lot,u)=>lot.halfW*Math.abs(dot(lot.right,u))+lot.halfD*Math.abs(dot(lot.front,u))
export function overlaps(a,b){
  const delta=sub(a.p,b.p)
  return [a.front,a.right,b.front,b.right].every(u=>Math.abs(dot(delta,u))<extent(a,u)+extent(b,u)+.004)
}
function onPlot(lot,p,pad){
  const x=p[0]-lot.p[0],z=p[1]-lot.p[1]
  return Math.abs(x*lot.right[0]+z*lot.right[1])<lot.halfW+pad&&Math.abs(x*lot.front[0]+z*lot.front[1])<lot.halfD+pad
}
function edgesOf(lines){
  return lines.flatMap(line=>line.slice(1).map((b,i)=>[line[i],b]))
}
function clearLane(p,q,lots,dry){
  const n=Math.ceil(distance(p,q)/.014)
  for(let i=0;i<=n;i++){
    const v=[p[0]+(q[0]-p[0])*i/n,p[1]+(q[1]-p[1])*i/n]
    if(!dry(v)||lots.some(l=>onPlot(l,v,laneWidth*.52)))return false
  }
  return true
}

// Clip actual player roads to the neighborhood, including long two-point
// strokes. Both shoulders can host street-facing lots.
function roadFronts(net,origin,radius){
  const lines=[]
  for(const road of net.strokes){
    let line
    for(let i=1;i<road.samples.length;i++){
      const u=road.samples[i-1],v=road.samples[i],a=[u.x,u.z],b=[v.x,v.z]
      const c=closest(origin,a,b)
      if(distance(c,origin)>radius+.1){line=null;continue}
      const angle=bearing(a,b),before=Math.min(distance(a,c),radius+.1),after=Math.min(distance(c,b),radius+.1)
      if(before+after<1e-6)continue
      const p=offset(c,angle,-before),q=offset(c,angle,after)
      if(!line||distance(line.at(-1),p)>.001){
        line=[p];lines.push({line,margin:road.width*.68+.017})
      }
      line.push(q)
    }
  }
  return lines
}

export function subdivide({origin,hub,radius,plaza,rank,style,roll,rotation,streets,net,height,occupied,dry,ports,fortified,zone,level}){
  const lots=[],alleys=[],fronts=roadFronts(net,origin,radius)
  const target=zone?.target??[8,25,57][rank]+Math.floor(roll()*[3,6,12][rank])
  const axis=fronts.length?bearing(fronts[0].line[0],fronts[0].line.at(-1)):rotation
  const across=dir(axis+Math.PI/2),along=dir(axis)
  const breadth=[.84,.93,.75,.89][style]
  const localEdges=edgesOf(streets)
  // Spatial buckets keep a painted city from testing every frontage
  // against all the lanes and buildings on the other side of town.
  const bins=new Map()
  function bucket(p){
    const key=Math.floor(p[0]*4)*1024+Math.floor(p[1]*4)
    if(!bins.has(key))bins.set(key,{lots:[],edges:[]})
    return bins.get(key)
  }
  function index(p,r,value,name){
    for(let x=Math.floor((p[0]-r)*4);x<=(p[0]+r)*4;x++)
      for(let z=Math.floor((p[1]-r)*4);z<=(p[1]+r)*4;z++)
        bucket([x/4,z/4])[name].push(value)
  }
  if(zone)for(const edge of localEdges)index(edge[0],distance(...edge)+.13,edge,'edges')
  const harbor=ports.find(p=>distance(p.base,origin)<radius+1.5)
  const neighborhood=[['house','cottage','hut'],['inn','house','post'],['manor','house','cottage'],['cottage','manor','hut']][style]
  const within=(p,pad=0)=>{
    if(zone)return zone.within(p,pad)
    const d=sub(p,origin)
    const acrossLimit=breadth+dot(d,along)/radius*.093
    return distance(origin,p)<radius-pad&&Math.abs(dot(d,across))<radius*acrossLimit-pad
  }
  function makePlots(frontages,scale){
    const plots=[]
    for(const {line,margin} of frontages){
      // Constant-depth frontage along each block. Sample more densely
      // than a house width to allow smaller lots between large ones.
      let next=.012
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i],len=distance(a,b)
        if(!len)continue
        const angle=bearing(a,b)
        const tangent=bearing(line[Math.max(0,i-2)],line[Math.min(line.length-1,i+1)])
        while(next<len){
          const street=offset(a,angle,next)
          next+=zone?.step??.019
          if(!within(street))continue
          for(const side of [-1,1]){
            const outward=tangent+side*Math.PI/2
            const p=offset(street,outward,margin+.047)
            if(!within(p)||!dry(p)||!dry(street))continue
            const grade=Math.abs(height(...p)-height(...street))
            const coast=harbor?distance(harbor.base,p):2
            const score=distance(p,hub)/radius*(zone ? .14 : 1)+grade*6+.14*roll()+.08*Math.min(1,coast)-(margin>.03?.11:0)
            plots.push({street,outward,margin,score,coast,scale,tint:roll()})
          }
        }
        next-=len
      }
    }
    return plots.sort((a,b)=>a.score-b.score)
  }
  function tryPlot(plot,role,original){
    const {street,outward,margin,tint,scale}=plot
    const civic=role==='keep'||role==='hall'
    const name=modelName(role,tint)
    const [w,,d]=footprints[name]??[.65,1,.65]
    const size=original?.size??scale*(civic?1.16:role==='inn'?.86:1)*(.93+.14*tint)
    const halfW=size*w/2,halfD=size*d/2
    const p=original?.p??offset(street,outward,margin+halfD+.008)
    if(!within(p,Math.max(halfD,halfW)+(fortified?.04:0))||distance(p,hub)<plaza+Math.min(halfD,halfW)*.8)return
    if(ports.some(d=>distance(d.base,p)<halfW+.05)||occupied(...p))return
    const angle=original?.angle??-outward-Math.PI/2,front=dir(outward+Math.PI),right=dir(-angle)
    const r=Math.hypot(halfW,halfD)
    const lot={p,angle,role,tint,size,r,front,right,halfW,halfD,street}
    const nearby=zone?bucket(p):null
    for(const other of nearby?.lots??lots){
      const reach=r+other.r+.008
      if(Math.abs(p[0]-other.p[0])<reach&&Math.abs(p[1]-other.p[1])<reach&&
        distance(p,other.p)<reach&&overlaps(lot,other))return
      if(onPlot(lot,other.street,.012)||onPlot(other,street,.012))return
    }
    // Discard disconnected parcels on the other side of a waterway.
    const reach=distance(hub,p),a=bearing(hub,p)
    for(let t=.026;!zone&&t<reach;t+=.026)if(!dry(offset(hub,a,t)))return
    const corners=[]
    for(const side of [-1,1])for(const end of [-1,1]){
      corners.push([p[0]+right[0]*halfW*side+front[0]*halfD*end,p[1]+right[1]*halfW*side+front[1]*halfD*end])
    }
    const sample=[p,...corners,...corners.map((v,i)=>[(v[0]+corners[i^1][0])/2,(v[1]+corners[i^1][1])/2]),
      offset(p,outward,halfD),offset(p,outward,-halfD)]
    if(sample.some(q=>!dry(q)||occupied(...q)||zone&&!zone.build(q)))return
    const marginBox=r+.022
    for(const [a,b] of nearby?.edges??localEdges){
      if(p[0]<Math.min(a[0],b[0])-marginBox||p[0]>Math.max(a[0],b[0])+marginBox||
        p[1]<Math.min(a[1],b[1])-marginBox||p[1]>Math.max(a[1],b[1])+marginBox)continue
      const near=closest(p,a,b)
      if(distance(p,near)>r+.022)continue
      if(onPlot(lot,near,.018)||corners.some(v=>distance(v,closest(v,a,b))<.016))return
    }
    const levels=sample.map(v=>height(...v)),low=Math.min(...levels),high=Math.max(...levels)
    // Leave the sloping margin for access paths down to the quay.
    if(level&&(high-low>.012||low<level-.026||high>level+.026))return
    if(high-low>size*(civic?.26:.34))return
    lots.push({...lot,corners,low,high})
    if(zone)index(p,.25,lot,'lots')
    return true
  }
  function fill(frontages,scale){
    const plots=makePlots(frontages,scale)
    // Pick the civic anchor before splitting the remaining frontages.
    if(rank&&(!lots.length||zone&&!lots.some(l=>l.role===(rank===2?'keep':'hall')))){
      const candidates=zone?[...plots].sort((a,b)=>distance(a.street,hub)-distance(b.street,hub)):plots
      candidates.some(v=>tryPlot(v,rank===2?'keep':'hall'))
    }
    for(const plot of plots){
      if(lots.length>=target)break
      const n=lots.length
      const role=!n&&rank&&!zone?(rank===2?'keep':'hall'):rank&&[1,3,5].includes(n)?'stall':rank===2&&n===2?'hall':
        plot.coast<.27&&plot.tint>.55?'hut':n%5===4?neighborhood[Math.floor(plot.tint*3)]:'house'
      tryPlot(plot,role)
    }
  }
  const local=line=>({line,margin:laneWidth*.59})
  const all=[...fronts,...streets.map(local)]
  // Place existing buildings before adding new frontage. Rerun
  // clearance, grade, occupancy and lane checks before keeping a lot.
  for(const lot of zone?.retained??[]){
    const street=lot.street
    const access=net.nearest(street,.025)||bucket(street).edges.some(([a,b])=>distance(street,closest(street,a,b))<.025)
    if(access)tryPlot({street,tint:lot.tint,outward:-lot.angle-Math.PI/2},lot.role,lot)
  }
  fill(all,zone?.compact ? .096 : [.121,.134,.138][rank])
  // Extend short lanes into under-served blocks. Each spur joins a real
  // street and is retained only when it serves at least one new building.
  if(!zone&&rank&&lots.length<target){
    const available=ring(origin,radius*.725,16,rotation).filter(p=>within(p)&&dry(p))
    const roots=streets.flatMap(l=>l.filter((_,i)=>i%2===0))
    for(let i=0;i<rank*3&&available.length&&roots.length;i++){
      let best
      for(const p of available){
        let nearest=roots[0],d=distance(p,nearest)
        for(const v of roots)if(distance(p,v)<d){nearest=v;d=distance(p,v)}
        if(d<.127||lots.some(l=>distance(p,l.p)<l.r+.026))continue
        const score=d-2*Math.abs(height(...p)-height(...nearest))
        if(!best||score>best.score)best={p,nearest,score}
      }
      if(!best)break
      const {nearest,p}=best
      available.splice(available.indexOf(p),1)
      if(!clearLane(p,nearest,lots,dry))continue
      const line=[nearest,p],before=lots.length
      localEdges.push(line)
      fill([local(line)],.112)
      if(lots.length===before)localEdges.pop()
      else{alleys.push(line);roots.push(p)}
    }
  }
  if(lots.length<target)fill(all,zone?.compact ? .081 : [.096,.102,.103][rank])
  return {lots,alleys,axis}
}

// Intersect supporting half-planes of the actual building footprints.
// The clearance leaves a patrol strip. Corners and long wall runs get
// towers, with a reserved gap at each approach.
export function enclosure(lots,hub,axis){
  let poly=ring(hub,3,4,axis)
  const corners=lots.flatMap(l=>l.corners)
  if(!corners.length)return []
  // Use bearings from the longest exposed plot edges. Fuse nearly
  // parallel runs and bevel sharp tips so the ramparts fit the houses.
  const sorted=[...corners,hub].sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  function chain(points){
    const edge=[]
    for(const p of points){
      while(edge.length>1){
        const [u,v]=sub(edge.at(-1),edge.at(-2)),[x,z]=sub(p,edge.at(-1))
        if(u*z-v*x>1e-8)break
        edge.pop()
      }
      edge.push(p)
    }
    return edge.slice(0,-1)
  }
  const hull=[...chain(sorted),...chain(sorted.toReversed())]
  const edges=hull.map((p,i)=>{
    const q=hull[(i+1)%hull.length]
    return {a:bearing(p,q)-Math.PI/2,len:distance(p,q)}
  }).sort((a,b)=>b.len-a.len)
  const normals=[]
  for(const {a} of edges)if(normals.every(b=>Math.cos(a-b)<.89))normals.push(a)
  normals.sort((a,b)=>a-b)
  const bevels=[]
  for(let i=0;i<normals.length;i++){
    const a=normals[i],b=normals[i+1]??normals[0]+2*Math.PI
    if(b-a>1.24)bevels.push((a+b)/2)
  }
  for(const a of [...normals,...bevels]){
    const u=dir(a)
    const outer=Math.max(dot(hub,u),...corners.map(p=>dot(p,u)))+.068
    const next=[]
    for(let j=0;j<poly.length;j++){
      const p=poly[j],q=poly[(j+1)%poly.length]
      const a=dot(p,u)-outer,b=dot(q,u)-outer
      if(a<=0)next.push(p)
      if((a>0)!==(b>0)){
        const t=a/(a-b)
        next.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t])
      }
    }
    poly=next
  }
  return poly
}
