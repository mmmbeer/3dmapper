import {clamp,hex,key,localSeed,mix,rand} from './world.js'
import {isWater} from './biomes.js'
import {inSite} from './outlines.js'
import {distance,bin,ease,inside} from './river-math.js'

// Test the whole candidate, including the first bend after the fork.
// The banks may touch as they separate, but the centerlines may never
// cross and the banks must stay apart once the branch has cleared them.
export function deltaGuard(edges){
  const bins=new Map()
  function add(a,b){
    for(let x=Math.floor(Math.min(a.x,b.x));x<=Math.max(a.x,b.x);x++)
    for(let z=Math.floor(Math.min(a.z,b.z));z<=Math.max(a.z,b.z);z++){
      const id=bin(x,z)
      if(!bins.has(id))bins.set(id,[])
      bins.get(id).push([a,b])
    }
  }
  for(const {a,b} of edges)add(a,b)
  function clear(line){
    const start=line[0]
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],dx=b.x-a.x,dz=b.z-a.z
      const limit=Math.min(.12,distance(start,b)*.22)
      for(let x=Math.floor(b.x-.27);x<=b.x+.27;x++)
      for(let z=Math.floor(b.z-.27);z<=b.z+.27;z++){
        for(const [c,d] of bins.get(bin(x,z))??[]){
          const u=d.x-c.x,v=d.z-c.z,det=dx*v-dz*u
          if(Math.abs(det)>1e-10){
            const t=((c.x-a.x)*v-(c.z-a.z)*u)/det
            const s=((c.x-a.x)*dz-(c.z-a.z)*dx)/det
            if(t>1e-7&&t<=1&&s>=0&&s<=1)return false
          }
          const f=clamp(((b.x-c.x)*u+(b.z-c.z)*v)/(u*u+v*v||1))
          if(Math.hypot(c.x+f*u-b.x,c.z+f*v-b.z)<limit)return false
        }
      }
    }
    return true
  }
  return {clear,add}
}

const tile=p=>key(...hex(p.x,p.z))
const wetTile=(world,k)=>world&&isWater(world.cells[k]??7)

// A low approach is an eligibility test, not the footprint of the delta.
// Walk upstream past any shallow beach on a painted water tile and stop
// at the first change of land hex, even if the river loops back later.
function approach(last,world){
  if(last.end<.205||last.b.run<3&&last.end<.32)return
  const trunk=[]
  let reach=0
  for(let e=last;e&&reach<2.55;e=e.a.up[0]){
    if(e.hidden||e.a.h<=.001||e.a.h>.56||e.a.up.length>1||e.a.down.length>1)break
    trunk.push(e)
    reach+=e.length
  }
  if(reach<(last.overflow?2.55:1.25))return
  const origin=trunk.at(-1).a,extent=distance(origin,last.b)
  if(extent<1.1||origin.h/extent>.29)return
  const first=trunk.findIndex(e=>!wetTile(world,tile(e.a)))
  if(first<0)return
  const cell=tile(trunk[first].a)
  let count=first+1
  while(count<trunk.length&&tile(trunk[count].a)===cell)count++
  const edges=trunk.slice(0,count).reverse()
  const line=[...edges.map(e=>e.a),last.b]
  if(distance(line[0],last.b)<.38||distance(trunk[first].a,last.b)>.48)return
  return {cell,edges,line}
}

function distances(line){
  const run=[0]
  for(let i=1;i<line.length;i++)run.push(run[i-1]+distance(line[i-1],line[i]))
  return run
}

// Follow a slightly bending bearing until it hits the sea. Only the last
// low beach may continue onto a water tile. Reject paths that would have
// to cross dry land in a neighboring hex or turn back from open water.
function trace(start,angle,curve,env){
  const {height,ocean,water,world,cell,villages}=env
  const samples=[start],dx=Math.cos(angle),dz=Math.sin(angle)
  let climb=0,beach=0
  for(let i=1;i<=52;i++){
    const d=.04*i,bend=curve*Math.sin(d*5)*ease(d/.42)
    const x=start.x+d*dx-bend*dz,z=start.z+d*dz+bend*dx
    if(!inside(x,z)||water?.wet(x,z))return
    const h=height(x,z),p={x,z,h},k=tile(p)
    if(k!==cell){
      if(!wetTile(world,k)||h>.1||++beach>9)return
    }else if(beach)return
    if(villages.some(v=>inSite(v,[x,z],.18)||!v[5]&&Math.hypot(v[0]-x,v[1]-z)<.74))return
    climb+=Math.max(0,h-samples.at(-1).h)
    if(h>.55||climb>.11)return
    samples.push(p)
    if(h<=.001){
      if(d<.24||!ocean(x,z))return
      // Reject a grazing hit on a single wet triangle. The current
      // needs clear water beyond the tip to disperse into the sea.
      const back=samples.at(-Math.min(8,samples.length))
      const scale=.04/(distance(back,p)||1)
      const u=x+(x-back.x)*scale,v=z+(z-back.z)*scale
      if(!inside(u,v)||!ocean(u,v)||height(u,v)>.001)return
      return {samples,climb}
    }
  }
}

function split(parent,side,fraction,env){
  const {line,run,depth}=parent
  const {rng,guard,tips,cell}=env
  const target=fraction*run.at(-1)
  let best,score=-Infinity
  const bearing=.48+.57*rng(),curve=(rng()-.5)*.15
  // Vary the fork along its parent and the departure angle independently.
  // Prefer distinct mouths and shallow beds over forcing a symmetric fan.
  for(const shift of [0,-.14,.16]){
    const at=clamp(target+shift*run.at(-1),0,run.at(-1))
    let j=0
    while(j+1<line.length&&Math.abs(run[j+1]-at)<Math.abs(run[j]-at))j++
    const start=line[j],tip=line.at(-1)
    if(tile(start)!==cell||start.h<.045||run.at(-1)-run[j]<.24||
      depth&&run[j]<.17||parent.children.some(c=>Math.abs(run[j]-run[c.index])<.14))continue
    const axis=Math.atan2(tip.z-start.z,tip.x-start.x)
    for(const theta of [bearing,.41,.61,.83,1.08,1.28]){
      const path=trace(start,axis+side*theta,curve,env)
      if(!path)continue
      const end=path.samples.at(-1)
      const gap=Math.min(...tips.map(p=>distance(p,end)))
      if(gap<.21||!guard.clear(path.samples))continue
      const value=Math.min(.62,gap)-.34*Math.abs(theta-bearing)-.5*Math.abs(shift)-path.climb*2
      if(value>score){
        score=value
        best={line:path.samples,index:j,depth:depth+1,children:[]}
      }
    }
  }
  if(!best)return
  const points=best.line
  best.run=distances(points)
  for(let i=1;i<points.length;i++)guard.add(points[i-1],points[i])
  tips.push(points.at(-1))
  parent.children.push(best)
  return best
}

// Split each parent's own discharge. Apply a short transition after each
// fork and finish it before the coast, even on the shortest child.
function distribute(parent,last,branches,rng){
  const {line,run,children,depth}=parent
  for(const child of children){
    const p=line[child.index]
    child.share=depth?.31+.11*rng():.235+.06*rng()
    child.flow=(depth?parent.flow:p.flow)*child.share
  }
  function loss(i){
    let diverted=0
    for(const c of children){
      const fork=run[c.index]
      diverted+=c.flow*ease((run[i]-fork)/Math.min(.24,run.at(-1)-fork))
    }
    return diverted
  }
  if(!depth){
    const fork=Math.min(...children.map(c=>c.index))
    const cap=w=>Math.min(w,.26)+.14*Math.tanh(Math.max(0,w-.26)/.28)
    const taper=(w,i,f)=>mix(w,cap(w)*(.84+.16*ease((run.at(-1)-run[i])/.5)),
      ease((run[i]-run[fork])/.32))*f**.78
    for(let i=fork;i<parent.edges.length;i++){
      const e=parent.edges[i]
      e.startFlow=e.flow-loss(i)
      e.endFlow=e.out-loss(i+1)
      e.start=taper(e.start,i,e.startFlow/e.flow)
      e.end=taper(e.end,i+1,e.endFlow/e.out)
      e.delta=true
    }
    parent.width=cap(parent.edges[fork].start)
  }else{
    let level=line[0].bed??line[0].h
    const samples=line.map((p,i)=>{
      level=Math.min(level,p.h)
      const flow=parent.flow-loss(i)
      const width=parent.width*mix(1,.72,ease(run[i]/run.at(-1)))*(flow/parent.flow)**.68
      return {x:p.x,z:p.z,h:p.h,bed:level,width,flow,bend:0,estuary:0}
    })
    branches.push({samples,delta:true,path:last.path,depth})
  }
  for(const child of children){
    child.width=parent.width*child.share**.78
    distribute(child,last,branches,rng)
  }
}

export function fan(last,height,ocean,seed,villages,guard,water,world){
  const root=approach(last,world)
  if(!root)return []
  root.run=distances(root.line)
  root.depth=0
  root.children=[]
  const {cell}=root
  const salt=world?localSeed(world,cell):seed
  let draw=0
  const rng=()=>rand(Math.round(last.b.x*29),Math.round(last.b.z*29)+draw++,salt)
  const env={height,ocean,water,world,cell,villages,guard,rng,tips:[last.b]}
  const side=rng()<.5?-1:1
  split(root,side,.04+.18*rng(),env)
  split(root,-side,.27+.22*rng(),env)
  if(!root.children.length)return []
  const budget=3+Math.floor(rng()*3)
  const queue=[...root.children]
  if(rng()<.5)queue.reverse()
  for(const arm of queue){
    if(env.tips.length>budget)break
    if(arm.depth>=3||arm.run.at(-1)<.48)continue
    const turn=rng()<.5?-1:1,at=.26+.36*rng()
    const child=split(arm,turn,at,env)??split(arm,-turn,at,env)
    if(child)queue.push(child)
  }
  const branches=[]
  distribute(root,last,branches,rng)
  return branches
}
