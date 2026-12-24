import {reliefIndex} from './terrain-lines.js'
import {onCrater} from './feature-clearance.js'
import {reliefAt} from './relief.js'
import {landform,wooded} from './layers.js'
import {inside} from './outlines.js'
import {roadWeight} from './scale.js'
import {surfaces,radiusOf} from './biomes.js'
import {clamp,hex,key,noise,mix} from './world.js'
import {Queue} from './priority-queue.js'
import {dist,lerp,vertex,EPS,project,simplifyStroke} from './road-geometry.js'
import {roundJoins} from './road-bends.js'
import {styles} from './road-styles.js'
import {roadNetwork} from './road-network.js'
export {styles,drawRoads,resurface} from './road-styles.js'
export {roadNetwork} from './road-network.js'
export {drawnRoad} from './road-geometry.js'

// Terrain-aware paths adapt Galin et al., Procedural Generation of Roads
// (2010). Twenty-four headings avoid axes imposed by a hex or square grid.
const step=.32,half=95,size=half*2+1,total=size*size
const moves=[]
for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){
  if(Math.min(Math.abs(x),Math.abs(z))!==1&&Math.abs(x)+Math.abs(z)!==1)continue
  const length=Math.hypot(x,z)
  moves.push({x,z,offset:x+z*size,len:step*length,ux:x/length,uz:z/length})
}
const at=(x,z)=>x+half+(z+half)*size
const coord=i=>[(i%size-half)*step,(Math.floor(i/size)-half)*step]
export function roadPlanner(world,height,channels=[],network=roadNetwork(world.paths)){
  if(Object.values(world.features??{}).some(f=>f.volcano)){
    const ground=height
    height=(x,z)=>onCrater(world,x,z)?0:ground(x,z)
  }
  const resolution=Math.round(64/step)
  const passField=reliefIndex(world.terrainLines?.filter(l=>l.kind==='pass'),resolution)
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
      const cell=key(...hex(x,z))
      const b=landform(world,cell,x,z)??7
      rough[i]=Math.max(surfaces[b].cost,surfaces[world.cells?.[cell]]?.cost??0)+(b===3&&wooded(world,cell,x,z)?.4:0)
      variation[i]=noise(x*.52,z*.52,world.seed+318)**2
      // Sample beyond individual mesh facets. Favor notches with high
      // shoulders and two descending approaches over exposed ridge tops.
      if(h>.5){
        const local=reliefAt(height,x,z,h,.66),wide=reliefAt(height,x,z,h,1.22)
        saddle[i]=clamp(2.8*local.pass+1.7*wide.pass)
        exposure[i]=(1-saddle[i])*(1.9*local.ridge+.8*wide.ridge+.58*Math.max(0,h-.8))
        rough[i]*=1-.72*saddle[i]
      }
      if(passField){
        const k=Math.round((z+32)/step)*(resolution+1)+Math.round((x+32)/step)
        for(let p=passField.get(k);p;p=p.next){
          const opening=clamp((.88-p.d)*1.8)
          saddle[i]=Math.max(saddle[i],opening)
          rough[i]*=1-.91*opening
          exposure[i]*=1-opening
        }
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
        const h=height(...q),hp=height(...p)
        if(h<=.045||Math.abs(h-hp)>=.095)continue
        const hb=height(...b),left=next[i-1],ha=height(...a)
        const hl=left===a?ha:height(...left)
        const grade=(u,v,hu,hv)=>Math.abs(hu-hv)/Math.max(.06,dist(u,v))
        if(Math.max(grade(left,q,hl,h),grade(q,b,h,hb))<=Math.max(.27,grade(a,p,ha,hp),grade(p,b,hp,hb))+.053&&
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
  function protectedAt([x,z]){
    const k=at(Math.round(x/step),Math.round(z/step))
    return river[k]>0||proximity[k]>.6
  }
  // Route between distinct turns before blending their approaches.
  // A drag across water can still go around it.
  function guidedRoute(samples,kind){
    const start=samples[0],end=samples.at(-1)
    if(!accessible(start)||!accessible(end))return null
    const pins=simplifyStroke(samples,.33)
    const result=[start],joins=[0]
    for(let i=1;i<pins.length;i++){
      const p=pins[i],last=result.at(-1)
      if(i<pins.length-1&&(!accessible(p)||dist(last,p)<.2||dist(p,end)<.12))continue
      const leg=route(last,p,kind,true)
      if(!leg){
        if(i<pins.length-1)continue
        return route(start,end,kind,true)
      }
      result.push(...leg.slice(1))
      joins.push(result.length-1)
    }
    return result.length>1?roundJoins(result,joins,height,protectedAt):null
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
    added.push({type:'Road',fine:true,kind,width,routed:true,points})
  }
}
