import {variation,variedSeed} from './feature-variants.js'
import {center,key,clamp,rand,noise,mix,localSeed} from './world.js'
import {crestHeight,featureScale} from './peak-levels.js'
import {featureBins} from './coast.js'

// A higher surface gives way sooner, including on its own side of
// the boundary. Matching neighbors retain their full shared grade.
// Keep the original lowland blend below .48 so minor changes in soil
// height do not alter drainage on otherwise level plains.
export function terrainGrade({level,relief},id){
  const h=id===3?.69:level
  const rise=id===15?.94:id===28?.37:.85*relief
  const grade=1/(1+1.9*Math.max(0,level+rise-.48))
  return {grade,h,relief,excess:Math.max(0,h-.48)}
}

export function peakHeight(x,z,q,r,seed,local,level){
  return crestHeight(1.52+noise(x*.28,z*.28,seed+97)*.67+rand(q,r,local)*.56,level)
}

// Each pair of neighbors is visited once. Prefer through-routes over short
// cross-links. A maximum spanning tree leaves valleys open to the lowlands
// instead of enclosing a triangular basin between every three summits.
const directions=[[1,0],[0,1],[-1,1]]
const reach=2.85
export function rangeBins(w){
  const nodes=new Map(),edges=[],ridges=[]
  for(const k of Object.keys(w.cells)){
    if(w.cells[k]!==3&&w.features?.[k]?.relief!==3)continue
    const [q,r]=k.split(',').map(Number),[x,z]=center(q,r),s=variedSeed(localSeed(w,k),w.cells[k]===3?0:variation(w.features?.[k],'mountain'))
    const levels=w.features?.[k]?.heights,small=w.cells[k]!==3
    const h=peakHeight(x,z,q,r,w.seed,s,levels?.land),scale=small?featureScale(levels?.peak):1
    nodes.set(k,{k,q,r,x:x+.42*(rand(q,r,s+3)-.5),z:z+.42*(rand(q,r,s+2)-.5),h,small,scale})
  }
  for(const a of nodes.values()){
    for(const [q,r] of directions){
      const b=nodes.get(key(a.q+q,a.r+r))
      if(!b)continue
      const x=(a.x+b.x)/2,z=(a.z+b.z)/2
      const bearing=Math.PI*noise(x*.12,z*.12,w.seed+153)
      const along=Math.abs(Math.cos(Math.atan2(b.z-a.z,b.x-a.x)-bearing))
      const straight=Number(nodes.has(key(a.q-q,a.r-r)))+Number(nodes.has(key(b.q+q,b.r+r)))
      const rank=.35*straight+.54*along+.46*noise(x*.93,z*.93,w.seed+151)
        -(a.small||b.small?2:0)
      edges.push({a,b,rank})
    }
  }
  const parent=new Map()
  function root(k){
    while(parent.has(k)){
      const p=parent.get(k)
      if(parent.has(p))parent.set(k,parent.get(p))
      k=p
    }
    return k
  }
  function link(a,b){
    const dx=b.x-a.x,dz=b.z-a.z
    const x=(a.x+b.x)/2,z=(a.z+b.z)/2
    if(a.small&&a===b)return
    ridges.push({x,z,dx,dz,small:a.small||b.small,inv:1/(dx*dx+dz*dz||1),start:a.h,end:b.h,
      spurStart:a.scale,spurEnd:b.scale,
      saddle:.04+.31*noise(x*1.31,z*1.31,w.seed+175)})
  }
  edges.sort((u,v)=>v.rank-u.rank||u.a.q-v.a.q||u.a.r-v.a.r||u.b.q-v.b.q||u.b.r-v.b.r)
  for(const {a,b} of edges){
    const p=root(a.k),q=root(b.k)
    if(p===q)continue
    parent.set(p,q)
    // A narrow spur cannot replace the summit of a full mountain.
    if(a.small===b.small)a.joined=b.joined=true
    link(a,b)
  }
  const isolated=[...nodes.values()].filter(a=>!a.joined)
  for(const a of isolated.sort((a,b)=>a.q-b.q||a.r-b.r))link(a,a)
  // Include both endpoints and the maximum displacement of the sample.
  return featureBins(ridges,reach+1.6)
}

// Warp the sampling coordinates once for the whole range so branches
// meet exactly. The same cross section continues through every join.
export function rangeHeight(parts,x,z,seed,rough,support=1){
  const u=x+.44*(noise(x*.83,z*.83,seed+169)-.5)+.1*rough
  const v=z+.44*(noise(x*.83,z*.83,seed+170)-.5)+.09*rough
  let spurHeight=0,high=0,near=reach,nx=0,nz=0,total=0
  for(const p of parts){
    const dx=u-p.x,dz=v-p.z
    const t=clamp((dx*p.dx+dz*p.dz)*p.inv,-.5,.5)
    const ex=dx-t*p.dx,ez=dz-t*p.dz,d2=ex*ex+ez*ez
    if(d2>=reach*reach)continue
    const d=Math.sqrt(d2)
    if(p.small){
      // A narrow shared saddle joins neighboring feature peaks without
      // importing the wide skirts of a mountain biome.
      spurHeight=Math.max(spurHeight,.52*mix(p.spurStart,p.spurEnd,t+.5)*clamp(1-d/.55)**1.6)
      continue
    }
    near=Math.min(near,d)
    const crest=mix(p.start,p.end,t+.5)-p.saddle*(1-4*t*t)
    const falloff=1-d/reach
    high=Math.max(high,crest*falloff**2.35)
    // Facing slopes have opposing downhill vectors. Their cancellation
    // follows the winding valley floor, even as two ranges diverge.
    const weight=falloff**3
    nx+=weight*ex
    nz+=weight*ez
    total+=weight*d
  }
  if(!high)return spurHeight
  // Fluted slopes: broad spurs alternate with narrow ravines. Their
  // influence fades on the spine and at the outer foot of the range.
  const fold=noise(u*.85,v*.85,seed+195)+.28*(noise(u*1.81,v*1.81,seed+193)-.5)
  const spur=clamp(Math.abs(fold-.5)*3.6)
  const shoulder=clamp(near*1.25)*clamp((reach-near)*.92)
  const trough=clamp((.77-Math.sqrt(nx*nx+nz*nz)/(total||1))*1.65)
  const valley=trough*clamp((near-.34)*2.1)
  const relief=high*(1+shoulder*(spur-.45)*.87)+shoulder*spur*.23
  // Leave a low, irregular skirt outside the main shoulder.
  return Math.max(spurHeight,relief*(1-.66*valley)*(.055+.945*support**.65))
}

// Keep the original spine as the primary divide. Smaller peaks flank it
// at mesh vertices, so the additional summits survive triangulation.
export function satellitePeaks(x,z,seed,extra,height,step){
  const count=Math.floor(extra+rand(x,z,seed+813))
  const phase=rand(x,z,seed+814)*Math.PI*2
  const peaks=[]
  for(let i=0;i<count;i++){
    const a=phase+i*2.39996+(rand(i,1,seed)-.5)*.32
    const d=.52+.20*rand(i,2,seed)
    peaks.push({x:Math.round((x+Math.cos(a)*d)/step)*step,
      z:Math.round((z+Math.sin(a)*d)/step)*step,
      rise:height*(.32+.18*rand(i,3,seed)),radius:.40+.18*rand(i,4,seed)})
  }
  return peaks
}

export function satelliteRise(summits,x,z){
  let rise=0
  for(const top of summits){
    const r2=(x-top.x)**2+(z-top.z)**2
    if(r2>=top.radius**2)continue
    const t=1-Math.sqrt(r2)/top.radius
    rise=Math.max(rise,top.rise*t**1.35)
  }
  return rise
}
