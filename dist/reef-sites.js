import {climateAt} from './climate.js'
import {center,key,rand,localSeed,noise,clamp,root} from './world.js'
import {landscapeScale} from './scale.js'

const sides=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]]
const tau=Math.PI*2

// Natural colonies are derived from the climate and saved seed. They never
// take ownership of a painted shallow or of an automatically managed shelf.
export function hasReef(w,k){
  const id=w.cells[k],f=w.features?.[k]
  if(f?.volcano||f?.icebergs)return false
  if(id===20&&w.autoWater?.[k]===undefined)return true
  if(id!==19&&id!==20)return false
  if(w.climate?.equator===undefined){
    if(id!==20)return false
    return climateAt(w,...center(...k.split(',').map(Number))).cold<=.1
  }
  const [q,r]=k.split(',').map(Number),[x,z]=center(q,r)
  const {warm,cold}=climateAt(w,x,z)
  if(warm<.24||cold>.1)return false
  const patch=noise(x*.27,z*.27,w.seed+1637)
  return rand(q,r,localSeed(w,k)+1638)<warm*(.11+.51*patch)
}

// Bend a continuous band of suitable habitat around sand channels. Sample
// in world space so a bank can run across several painted hexes. A repaint
// changes the individual heads without moving the neighboring habitat.
function reefField(seed){
  const angle=tau*rand(5,3,seed+1639),cos=Math.cos(angle),sin=Math.sin(angle)
  return (x,z)=>{
    const u=x*cos+z*sin,v=z*cos-x*sin
    const bend=noise(u*.85,v*.78,seed+1641)-.5
    const ripple=noise(u*2.5,v*2.5,seed+1642)-.5
    const crest=Math.sin(3.6*v+5.8*bend+1.85*ripple+angle)
    const patches=noise(1.76*u+.72*bend,1.93*v+.65*ripple,seed+1643)
    return .24*crest+.67*patches+.22*noise(x*4,z*4,seed+1644)
  }
}

export function reefColonies(w,k,depth,blocked,distance){
  const seed=localSeed(w,k),[q,r]=k.split(',').map(Number),[cx,cz]=center(q,r)
  const size=clamp(landscapeScale(w).size,.58,1.28)
  const field=reefField(w.seed),sites=[],candidates=[]
  // Leave a ragged margin on exposed edges. Shared edges have no seam.
  const borders=sides.map(([a,b])=>[(a+b/2),b*root/2,!hasReef(w,key(q+a,r+b))])
  let serial=0
  const roll=()=>rand(q,r,seed+1800+serial++)
  const budget=Math.min(58,Math.round((28+24*roll())/size))
  for(let i=0;i<360;i++){
    const dx=(roll()-.5)*root,dz=roll()*2-1
    if(Math.abs(dx)+root*Math.abs(dz)>root)continue
    const x=cx+dx,z=cz+dz
    let rim=1
    for(const [nx,nz,exposed] of borders)if(exposed)rim=Math.min(rim,root/2-nx*dx-nz*dz)
    const edge=clamp(rim/.34)
    const bed=depth(x,z),shore=distance?.(x,z)??2.4
    // Rank an undulating strip offshore. The existing wave field measures
    // distance to the actual waterline, including islets and concave bays.
    const drift=noise(x*1.3,z*1.3,w.seed+1724)-.5
    const band=Math.exp(-(((shore-.56-.28*drift)/.29)**2))
    const near=clamp((2.1-shore)/.8)
    const light=clamp((.72-bed)/.41)*clamp((bed-.091)/.094)
    const contour=clamp(1-Math.max(0,Math.abs(bed-.245)-.05)*4.8)
    const score=field(x,z)*(1-.49*near)+near*(.62*band+.13)+.19*roll()-.46*(1-edge)+.24*(contour-1)
    const growth=light*clamp((shore-.055)/.16)
    const radius=Math.min(rim*.9,size*(.045+.093*roll()**1.35)*(.66+.34*edge))
    if(radius>=.028&&growth>0)candidates.push({x,z,radius,score,bed,growth})
  }
  candidates.sort((a,b)=>b.score-a.score)
  let cost=0
  for(const {x,z,radius,score,bed,growth} of candidates){
    if(cost>=budget)break
    if(cost>=18&&score<.58)break
    const weight=1/growth
    if(cost+weight>budget+.5)continue
    // Mix dense thickets with small satellite heads in the open sand.
    if(sites.some(p=>(p.x-x)**2+(p.z-z)**2<(.57*(p.radius+radius))**2))continue
    if(bed<.096||blocked(x,z,radius))continue
    if(sides.some(([a,b])=>depth(x+radius*(a+.5*b),z+radius*b*root/2)<.04))continue
    const pick=roll()
    const shape=pick<(radius<.072*size?.19:.06)?4:pick<.41?1:pick<.66?0:pick<.85?2:3
    const palette=Math.min(2,Math.floor(3*noise(x*1.8,z*1.8,w.seed+1645)))
    const angle=roll()*tau,shade=Math.floor(roll()*5)
    const aspect=[1.02,.85,.69,.83,.55][shape]*(.8+.35*roll())
    const height=Math.min(bed-.052,2*radius*aspect)
    const rise=Math.min(bed-height-.052,.35*radius+Math.max(0,bed-.28)*.65)
    cost+=weight
    sites.push({x,z,bed,radius,shape,height,rise,angle,shade,palette})
  }
  return sites
}
