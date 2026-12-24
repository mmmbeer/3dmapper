import {landform} from './layers.js'
import {islands} from './islands.js'
// Derived geometry only. The saved map remains a set of editable biomes.
// Use the six shared edges to estimate relief and the local seaward normal.
// Only open water can host automatically generated islets.
import {bound,center,clamp,key,noise,rand,root} from './world.js'
import {iceId,isWater,surfaces} from './biomes.js'

const dirs=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]].map(([q,r])=>{
  const [x,z]=center(q,r)
  return {q,r,x:x/root,z:z/root}
})
const high=id=>surfaces[id]?.relief>=.25
const relief=id=>surfaces[id].level+surfaces[id].relief*.72

// The surrounding ring and six neighbors never move. Index them once so
// each coast edit can flood the grid without rebuilding string keys for
// every edge, including the open sea beyond the painted part of the map.
function oceanGrid(){
  const row=Math.floor(bound/1.5)+1,col=Math.ceil(bound/root)+1
  const keys=[],coords=[],ids=new Map()
  for(let r=-row;r<=row;r++)for(let q=Math.ceil(-col-r/2);q<=col-r/2;q++){
    const k=key(q,r)
    ids.set(k,keys.length)
    keys.push(k)
    coords.push([q,r])
  }
  const neighbors=coords.map(([q,r])=>dirs.map(d=>ids.get(key(q+d.q,r+d.r))).filter(i=>i!==undefined))
  return {keys,ids,neighbors,start:ids.get(key(0,-row))}
}
const grid=oceanGrid()
function openSea(cells){
  const {keys,ids,neighbors,start}=grid
  const state=new Uint8Array(keys.length),queue=new Uint16Array(keys.length)
  for(const k of Object.keys(cells))if(!isWater(cells[k]??7))state[ids.get(k)]=2
  let count=1
  state[start]=1
  queue[0]=start
  for(let i=0;i<count;i++){
    for(const j of neighbors[queue[i]]){
      if(state[j])continue
      state[j]=1
      queue[count++]=j
    }
  }
  return {has:k=>state[ids.get(k)]===1}
}

// Sample neighboring water cells independently. A companion sits around
// the coast from the first islet, never farther out along the same ray.
function shoreIslets(cells,seed,tip,sea){
  const {q,r,x,z,angle,rocky,cap}=tip
  const roll=i=>rand(q,r,seed+330+i)
  const candidates=dirs.map((d,i)=>({
    d,i,score:d.x*Math.cos(angle)+d.z*Math.sin(angle)+.74*roll(i)
  })).sort((a,b)=>b.score-a.score)
  const result=[]
  const count=roll(7)<.28?2:1
  for(const {d,i} of candidates){
    const aq=q+d.q,ar=r+d.r,k=key(aq,ar)
    if(!sea.has(k)||cells[k]!==undefined&&cells[k]!==19)continue
    const outward=root+.09+.23*roll(10+i),side=(roll(20+i)-.5)*.48
    const u=x+outward*d.x-side*d.z,v=z+outward*d.z+side*d.x
    const radius=.29+.18*roll(30+i)
    if(Math.max(Math.abs(u),Math.abs(v))>bound-radius)continue
    if(result.length&&Math.hypot(u-result[0].x,v-result[0].z)>2.45)continue
    // Keep a strip of open water around rock, land and painted exclusions.
    const overlaps=dirs.some(n=>{
      const id=cells[key(aq+n.q,ar+n.r)]
      if(id===undefined||id===19)return false
      const [cx,cz]=center(aq+n.q,ar+n.r)
      return Math.hypot(cx-u,cz-v)<radius+(isWater(id)?1:1.39)
    })
    if(overlaps)continue
    result.push({x:u,z:v,angle:Math.atan2(d.z,d.x)+Math.PI/2+roll(40+i)-.5,
      radius,width:radius*(.57+.31*roll(50+i)),rocky,cap,
      top:(rocky?.7:.49)*radius*(.88+.32*roll(60+i)),source:key(q,r)})
    if(result.length===count)break
  }
  return result
}

export function coastPlan(world){
  const {seed}=world
  const cells={...world.cells}
  for(const [k,f] of Object.entries(world.features??{})){
    // Small features follow the coast of their base hex.
    if(f.volcano&&isWater(cells[k]))cells[k]=17
    if(f.volcano||f.relief)continue
    cells[k]=landform(world,k)
  }
  const edges=[],tips=[],islets=[]
  const sea=openSea(cells)
  for(const [k,id] of Object.entries(cells)){
    if(isWater(id)||[15,16,17].includes(id))continue
    const [q,r]=k.split(',').map(Number),[x,z]=center(q,r)
    const at=(d,n=1)=>cells[key(q+d.q*n,r+d.r*n)]??7
    const around=dirs.map(d=>at(d))
    let nx=0,nz=0,water=0,backing=0
    const upland=high(id)
    for(const [i,d] of dirs.entries()){
      const other=around[i],wet=isWater(other)
      if(wet&&sea.has(key(q+d.q,r+d.r))){
        nx+=d.x;nz+=d.z;water++
      }
      if(high(other))backing++
      // A short run of open water approximates exposure to waves. Wet
      // lowlands stay soft. A single low bench can front an upland ridge.
      const behind=around[(i+3)%6]
      const bench=wet&&high(behind)&&[0,1,4,11,12,21,23,24,25,31,34].includes(id)
      if(!upland&&!bench)continue
      const drop=relief(id)-(wet?0:relief(other))
      // Ordinary inland mountain slopes descend through generated foothills.
      if(!wet&&id===3)continue
      if(!wet&&(drop<1.08||high(other)||[14,15,16,17].includes(other)))continue
      const u=x+d.x*root/2,v=z+d.z*root/2
      const fetch=wet&&isWater(at(d,2))?(isWater(at(d,3))?1:.5):0
      const hardness=noise(u*.34,v*.34,seed+121)
      const cliff=upland&&(!wet||drop+.21*fetch+.32*hardness+(high(behind)?.15:0)>1.55)
      edges.push({x:u,z:v,dx:d.x,dz:d.z,wet,cliff,bench,
        strength:clamp(.32*drop+.28*fetch+.22*hardness,.32,1),source:k})
    }
    // Favor capes but allow an occasional islet along a quiet shore.
    if(water<2||water>5||[6,13,14,26,31].includes(id))continue
    const length=Math.hypot(nx,nz)
    if(length<.95)continue
    const score=(water-3)*.2+(upland?.29:0)+(backing?.11:0)+rand(q,r,seed+317)*.65
    if(score<.68)continue
    // Read the original terrain before a hill, mountain or forest changes
    // its landform. The cap is part of each islet's terrain cache key.
    const base=world.cells[k]
    const cap=base===5||base===10?'snow':base===iceId||base===30?'ice':undefined
    tips.push({q,r,x,z,score,cap,angle:Math.atan2(nz,nx),rocky:upland||backing>0})
  }
  // Order by local suitability, independent of paint/save order.
  const chosen=[]
  tips.sort((a,b)=>b.score-a.score||a.q-b.q||a.r-b.r)
  for(const tip of tips){
    if(chosen.some(t=>Math.hypot(t.x-tip.x,t.z-tip.z)<6.6))continue
    const group=shoreIslets(cells,seed,tip,sea)
    if(!group.length||group.some(a=>islets.some(b=>Math.hypot(a.x-b.x,a.z-b.z)<3.4)))continue
    chosen.push(tip)
    islets.push(...group)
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
export function featureBins(features,reach,bySignature){
  const bins=new Map()
  for(const feature of features){
    // A long ridge overlaps many bins. Serialize each part just once.
    const {x,z}=feature,signature=JSON.stringify(feature)
    bySignature?.set(signature,feature)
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
