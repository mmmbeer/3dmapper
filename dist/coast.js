import {landform} from './layers.js'
import {islands} from './islands.js'
// Derived geometry only. The saved map remains a set of editable biomes.
// Use the six shared edges to estimate relief and the local seaward normal.
// Ocean connectivity prevents island chains growing into inland lakes.
import {bound,center,clamp,hex,key,noise,rand,root} from './world.js'
import {isWater,surfaces} from './biomes.js'

const dirs=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]].map(([q,r])=>{
  const [x,z]=center(q,r)
  return {q,r,x:x/root,z:z/root}
})
const high=id=>surfaces[id]?.relief>=.25
const relief=id=>surfaces[id].level+surfaces[id].relief*.72

function openSea(cells){
  // One hex of open water outside the canvas connects all four edges.
  const row=Math.floor(bound/1.5)+1,col=Math.ceil(bound/root)+1
  const sea=new Set(),queue=[[0,-row]]
  for(let i=0;i<queue.length;i++){
    const [q,r]=queue[i]
    for(const d of dirs){
      const a=q+d.q,b=r+d.r,k=key(a,b)
      if(sea.has(k)||!isWater(cells[k]??7))continue
      if(Math.abs(b)>row||Math.abs(a+b/2)>col)continue
      sea.add(k);queue.push([a,b])
    }
  }
  return sea
}

// Continue a headland as an eroded ridge. Each surviving summit has its
// own ellipse, but the chain shares a bearing, curvature and bedrock.
function ridge(cells,seed,tip,sea){
  const {q,r,x,z,angle,rocky}=tip
  const roll=i=>rand(q,r,seed+330+i)
  const bend=(roll(0)-.5)*.48
  const count=3+Math.floor(roll(1)*3),islets=[]
  let u=x,v=z
  for(let i=0;i<count;i++){
    const a=angle+bend*i+(roll(3+i)-.5)*.35
    const radius=(.53-.067*i)*(.87+.21*roll(20+i))
    const step=i===0?2.18+roll(9)*.23:islets[i-1].radius+radius+.34+.32*roll(10+i)
    u+=Math.cos(a)*step;v+=Math.sin(a)*step
    if(Math.max(Math.abs(u),Math.abs(v))>bound-radius)break
    // Explicit water, deep water, coral and hand-painted islands take
    // precedence. Check the whole summit plus a channel back to shore.
    const [aq,ar]=hex(u,v)
    let clear=true
    for(const d of dirs){
      const id=cells[key(aq+d.q,ar+d.r)]
      if(id===undefined||id===19)continue
      const [cx,cz]=center(aq+d.q,ar+d.r)
      if(Math.hypot(cx-u,cz-v)<radius+(isWater(id)?1:1.52))clear=false
    }
    if(!clear||!sea.has(key(aq,ar))||![undefined,19].includes(cells[key(aq,ar)]))break
    islets.push({x:u,z:v,angle:a,radius,width:radius*(.63+.25*roll(30+i)),rocky,
      top:(rocky?.84:.58)*radius*(.86+.35*roll(40+i)),source:key(q,r)})
  }
  return islets
}

export function coastPlan(world){
  const {seed}=world
  const cells={...world.cells}
  for(const k of Object.keys(world.features??{}))cells[k]=landform(world,k)
  const edges=[],tips=[],islets=[]
  const sea=openSea(cells)
  for(const [k,id] of Object.entries(cells)){
    if(isWater(id)||[15,16,17].includes(id))continue
    const [q,r]=k.split(',').map(Number),[x,z]=center(q,r)
    const at=(d,n=1)=>cells[key(q+d.q*n,r+d.r*n)]??7
    const around=dirs.map(d=>at(d))
    let nx=0,nz=0,water=0,backing=0
    const upland=high(id)
    const feature=world.features?.[k]
    // Small volcanic islands already taper to sea level. A cliff ring
    // would rise above their flanks and trap lava behind the shoreline.
    if(feature?.volcano&&(isWater(world.cells[k])||world.cells[k]===17))continue
    for(const [i,d] of dirs.entries()){
      const other=around[i],wet=isWater(other)
      if(wet&&sea.has(key(q+d.q,r+d.r))){
        nx+=d.x;nz+=d.z;water++
      }
      if(high(other))backing++
      // A short run of open water approximates exposure to waves. Wet
      // lowlands stay soft. A single low bench can front an upland ridge.
      const behind=around[(i+3)%6]
      const bench=wet&&high(behind)&&[0,1,4,11,12,21].includes(id)
      if(!upland&&!bench)continue
      const drop=relief(id)-(wet?0:relief(other))
      // Ordinary inland mountain slopes descend through generated foothills.
      if(!wet&&id===3)continue
      if(!wet&&(drop<1.08||high(other)||[14,15,16,17].includes(other)))continue
      const u=x+d.x*root/2,v=z+d.z*root/2
      const fetch=wet&&isWater(at(d,2))?(isWater(at(d,3))?1:.5):0
      const hardness=noise(u*.34,v*.34,seed+121)
      const cliff=upland&&(!wet||drop+.21*fetch+.32*hardness+(high(behind)?.15:0)>1.55)
      edges.push({x:u,z:v,dx:d.x,dz:d.z,wet,cliff,
        strength:clamp(.32*drop+.28*fetch+.22*hardness,.32,1),source:k})
    }
    // Require a convex cape, not a straight coastline, a spit between
    // two bays, a lone painted cell or a flat stretch of marsh.
    if(water<3||water>5||[6,13,14].includes(id))continue
    const length=Math.hypot(nx,nz)
    if(length<.95||water===3&&(!upland||!backing))continue
    // A straight hex shore can alternate between two and three wet
    // sides. Check both shoulders a full hex farther along the coast.
    if(water===3){
      const side=sign=>key(...hex(x+sign*3*nz/length,z-sign*3*nx/length))
      if(!sea.has(side(-1))&&!sea.has(side(1)))continue
    }
    const score=(water-3)*.21+(upland?.35:0)+(backing?.17:0)+rand(q,r,seed+317)*.55
    if(score<.65)continue
    tips.push({q,r,x,z,score,angle:Math.atan2(nz,nx),rocky:upland||backing>0})
  }
  // Order by local suitability, independent of paint/save order.
  const chosen=[]
  tips.sort((a,b)=>b.score-a.score||a.q-b.q||a.r-b.r)
  for(const tip of tips){
    if(chosen.some(t=>Math.hypot(t.x-tip.x,t.z-tip.z)<6.6))continue
    const chain=ridge(cells,seed,tip,sea)
    if(chain.length<2||chain.some(a=>islets.some(b=>Math.hypot(a.x-b.x,a.z-b.z)<2.2)))continue
    chosen.push(tip)
    islets.push(...chain)
  }
  edges.sort((a,b)=>a.x-b.x||a.z-b.z)
  return {edges,islets,painted:islands(world)}
}

// Bin by map units so an edit can invalidate both old and new locations,
// even when closing a strait changes a distant chain in the same bay.
export const binAt=(x,z)=>Math.floor(x/2)+32+64*(Math.floor(z/2)+32)
export function coastBins({edges,islets,painted=[]}){
  return featureBins([...edges,...islets,...painted],1.3)
}
export function featureBins(features,reach){
  const bins=new Map()
  for(const feature of features){
    // A long ridge overlaps many bins. Serialize each part just once.
    const {x,z}=feature,signature=JSON.stringify(feature)
    for(let i=Math.floor((x-reach)/2);i<=Math.floor((x+reach)/2);i++)
    for(let j=Math.floor((z-reach)/2);j<=Math.floor((z+reach)/2);j++){
      const k=binAt(i*2,j*2)
      if(!bins.has(k))bins.set(k,{x:i*2,z:j*2,items:[],signatures:[]})
      const bin=bins.get(k)
      bin.items.push(feature)
      bin.signatures.push(signature)
    }
  }
  return bins
}
