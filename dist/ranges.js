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
export function rangeBins(w,previous,changes){
  // The ridge graph depends only on mountain cells and their variants.
  // Look up both memberships because a new biome may remove a summit.
  if(changes&&previous&&previous.seed===w.seed&&!changes.some(([q,r])=>{
    const k=key(q,r)
    return previous.peaks.has(k)||w.cells[k]===3||w.features?.[k]?.relief===3
  }))return previous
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
  function link(a,b,secondary=false){
    const dx=b.x-a.x,dz=b.z-a.z
    const x=(a.x+b.x)/2,z=(a.z+b.z)/2
    if(a.small&&a===b)return
    const [ax,az]=center(a.q,a.r),[bx,bz]=center(b.q,b.r)
    ridges.push({x,z,dx,dz,secondary,cx:(ax+bx)/2,cz:(az+bz)/2,ux:bx-ax,uz:bz-az,small:a.small||b.small,inv:1/(dx*dx+dz*dz||1),start:a.h,end:b.h,
      spurStart:a.scale,spurEnd:b.scale,
      saddle:.04+.31*noise(x*1.31,z*1.31,w.seed+175)})
  }
  edges.sort((u,v)=>v.rank-u.rank||u.a.q-v.a.q||u.a.r-v.a.r||u.b.q-v.b.q||u.b.r-v.b.r)
  for(const {a,b} of edges){
    const p=root(a.k),q=root(b.k)
    if(p===q){link(a,b,true);continue}
    parent.set(p,q)
    // A narrow spur cannot replace the summit of a full mountain.
    if(a.small===b.small)a.joined=b.joined=true
    link(a,b)
  }
  const isolated=[...nodes.values()].filter(a=>!a.joined)
  for(const a of isolated.sort((a,b)=>a.q-b.q||a.r-b.r))link(a,a)
  // Include both endpoints and the maximum displacement of the sample.
  const segments=new Map()
  const bins=featureBins(ridges,reach+1.6,segments)
  bins.seed=w.seed
  bins.peaks=new Set(nodes.keys())
  bins.segments=segments
  return bins
}

// Index bins include the longest possible half-segment plus a full bin
// of padding. For edits use each changed segment's actual endpoints and
// the maximum sample displacement (.44 / 2 + .1 / 2). A rerouted branch
// can be far from the brush, so check removed and added edges globally.
export function changedRidges(before,after,mark){
  if(before===after)return
  for(const [a,b] of [[before.segments,after.segments],[after.segments,before.segments]]){
    for(const [signature,p] of a){
      if(b.has(signature))continue
      const rx=Math.abs(p.dx)/2+reach+.27,rz=Math.abs(p.dz)/2+reach+.27
      mark(p.x-rx,p.z-rz,2*rx,2*rz)
    }
  }
}

// Warp the sampling coordinates once for the whole range so branches
// meet exactly. The same cross section continues through every join.
export function rangeHeight(parts,x,z,seed,rough,support=1,blend=0){
  const u=x+.44*(noise(x*.83,z*.83,seed+169)-.5)+.1*rough
  const v=z+.44*(noise(x*.83,z*.83,seed+170)-.5)+.09*rough
  let backbone=0,spurHeight=0,high=0,near=reach,nx=0,nz=0,total=0
  for(const p of parts){
    const dx=u-p.x,dz=v-p.z
    const t=clamp((dx*p.dx+dz*p.dz)*p.inv,-.5,.5)
    const ex=dx-t*p.dx,ez=dz-t*p.dz,d2=ex*ex+ez*ez
    if(d2>=reach*reach)continue
    const d=Math.sqrt(d2)
    // Every shared face carries a shoulder. Only the chosen through-routes
    // have sharp crests. Use less warp for the shoulder so displaced peaks
    // on opposite sides of a hex still connect. Neighbor centers are √3 apart.
    if(p.dx||p.dz){
      const rx=mix(x,u,.32)-p.cx,rz=mix(z,v,.32)-p.cz
      const f=clamp((rx*p.ux+rz*p.uz)/3,-.5,.5)
      const r2=(rx-f*p.ux)**2+(rz-f*p.uz)**2
      if(p.small){
        // Feature cones already contribute at the ends of the pass.
        const arch=clamp(1.38*(1-4*f*f))
        const rise=.65*mix(p.spurStart,p.spurEnd,f+.5)*arch*clamp(1-r2/.62)**1.65
        spurHeight=Math.max(spurHeight,rise)
      }else if(r2<1){
        const h=mix(p.start,p.end,f+.5)*(.88-(.15+.33*p.saddle)*(1-4*f*f))
        backbone=Math.max(backbone,h*(1-r2)**1.45)
      }
    }
    if(p.small||p.secondary)continue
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
  const spine=relief*(1-.66*valley)*(1-.74*blend)
  return Math.max(spurHeight,Math.max(backbone*(1-.31*blend),spine)*(.055+.945*support**.65))
}

// Distribute whole-hex relief over the extra area. Pick well-separated
// mesh vertices inside each hex so triangulation cannot erase the crests.
// The seed belongs to the painted cell, independent of its neighbors.
export function summitPlan(w,k,q,r,{density,spacing,blend},step){
  if(!blend)return
  const id=w.cells[k],f=w.features?.[k]
  if(f?.volcano)return
  const mountain=id===3,local=f?.relief
  const peak=mountain||local===3
  if(!peak&&!local&&![2,8,9,10].includes(id))return
  const [x,z]=center(q,r),seed=localSeed(w,k)
  let height=local?.34:.52
  if(mountain)height=peakHeight(x,z,q,r,w.seed,seed,f?.heights?.land)
  else if(peak)height=.91*featureScale(f.heights?.peak)
  else if(id===10&&!local)height=.84
  const variant=mountain?0:variation(f,peak?'mountain':'hill')
  const salt=rand(q,r,variedSeed(seed,variant)+813)*2**31|0
  const count=Math.floor(density+rand(q,r,salt)),tops=[]
  for(let i=0;i<count;i++){
    let best=-1,top
    for(let j=0;j<24;j++){
      const a=rand(i,j,salt+1)*Math.PI*2
      const d=(i?.62:.28)*Math.sqrt(rand(i,j,salt+2))
      const u=Math.round((x+d*Math.cos(a))/step)*step
      const v=Math.round((z+d*Math.sin(a))/step)*step
      if((u-x)**2+(v-z)**2>.69**2)continue
      let gap=.72**2
      for(const p of tops)gap=Math.min(gap,(p.x-u)**2+(p.z-v)**2)
      const score=gap*(.8+.2*rand(i,j,salt+3))
      if(score>best){best=score;top={x:u,z:v}}
    }
    if(!top||!best)continue
    const scale=spacing*(i?.82+.19*rand(i,4,salt):1.04)
    const radius=clamp(scale*(mountain?1.55:peak?.96:1.15),2*step,1.04)
    tops.push({...top,rise:height*scale,radius,peak})
  }
  return tops
}

// Use the envelope of overlapping slopes. Summing them would make a
// dense range taller and steeper each time the map scale increased.
export function summitRise(tops,x,z){
  let rise=0
  for(const top of tops){
    const r2=(x-top.x)**2+(z-top.z)**2
    if(r2>=top.radius**2)continue
    const t=1-Math.sqrt(r2)/top.radius
    rise=Math.max(rise,top.rise*(top.peak?t:t*t*(3-2*t)))
  }
  return rise
}
