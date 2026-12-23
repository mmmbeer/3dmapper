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

// Each touching pair meets halfway across its shared edge. Isolated
// colonies form open arcs, with a second spur on some larger walls.
export function reefPaths(w,k){
  const [q,r]=k.split(',').map(Number),[cx,cz]=center(q,r)
  const seed=localSeed(w,k)+1640
  const roll=i=>rand(q,r,seed+i)
  const exits=[]
  for(const [a,b] of sides)if(hasReef(w,key(q+a,r+b))){
    const [x,z]=center(a,b)
    exits.push([x/2,z/2])
  }
  const links=exits.length,angle=roll(0)*tau
  function end(a){
    const length=.62+.14*roll(1+exits.length)
    exits.push([Math.cos(a)*length,Math.sin(a)*length])
  }
  if(!links)end(angle)
  const start=Math.atan2(exits[0][1],exits[0][0])
  if(links<2)end(start+Math.PI+(roll(4)-.5)*1.8)
  if(links<=2&&roll(5)<.74)end(start+(roll(6)<.5?-1:1)*(1.13+roll(7)*.78))
  if(links<2&&roll(12)<.24)end(start+(roll(6)<.5?1:-1)*(1.15+.54*roll(13)))
  const bend=links>2?.14:.19+.22*roll(8)
  const side=start+(roll(9)>.5?1:-1)*Math.PI/2
  const u=bend*Math.cos(side),v=bend*Math.sin(side)
  return exits.map(([x,z],i)=>{
    const bow=(roll(10+i)-.5)*.34,phase=roll(21+i)*tau
    const path=[]
    for(let j=0;j<=18;j++){
      const t=j/18,s=1-t
      const off=j===18?0:Math.sin(t*Math.PI)*(bow+.052*Math.sin(phase+7*t))
      path.push([cx+u*s*(1+t)+x*t*t-z*off,cz+v*s*(1+t)+z*t*t+x*off])
    }
    return path
  })
}

export function reefColonies(w,k,depth,blocked){
  const seed=localSeed(w,k),[q,r]=k.split(',').map(Number),[cx,cz]=center(q,r)
  const size=clamp(landscapeScale(w).size,.58,1.28)
  const paths=reefPaths(w,k),sites=[]
  let serial=0
  const roll=()=>rand(q,r,seed+1800+serial++)
  const palette=Math.floor(roll()*3)
  for(const path of paths){
    let gap=0
    for(let j=1;j<path.length;j++){
      const [a,b]=path[j-1],[x,z]=path[j],d=Math.hypot(x-a,z-b)
      while(gap<d){
        const t=gap/d,px=a+(x-a)*t,pz=b+(z-b)*t
        const radius=(.082+.056*roll())*size
        const offset=(roll()-.5)*.095
        const nx=(b-z)/d,nz=(x-a)/d
        add(px+nx*offset,pz+nz*offset,radius,false)
        if(roll()<.79){
          const delta=(roll()<.5?-1:1)*radius*(.77+.48*roll())
          add(px+nx*delta,pz+nz*delta,radius*(.43+.34*roll()),true)
        }
        gap+=radius*(.95+.55*roll())
      }
      gap-=d
    }
  }
  return sites

  function add(x,z,radius,small){
    // Consume the same draws even if a port or river hides this site.
    // Favor staghorn and finger corals along the crest. Keep more of
    // the low, rounded heads along the flanks.
    const pick=roll()
    const shape=pick<(small?.26:.065)?4:pick<.41?1:pick<.66?0:pick<.85?2:3
    const angle=roll()*tau,shade=Math.floor(roll()*5)
    const aspect=[1.02,.85,.69,.83,.55][shape]*(.8+.35*roll())
    const dx=Math.abs(x-cx),dz=Math.abs(z-cz)
    const margin=root/2-Math.max(dx,.5*(dx+root*dz))
    radius=Math.min(radius,margin*.87)
    if(radius<.028||sites.some(p=>Math.hypot(p.x-x,p.z-z)<.41*(p.radius+radius)))return
    const bed=depth(x,z)
    if(bed<.096||blocked(x,z,radius))return
    for(const [a,b] of sides){
      if(depth(x+radius*(a+.5*b),z+radius*b*root/2)<.04)return
    }
    // The swell shader biases waves up by their full amplitude, so even
    // the lowest trough stays above zero. Keep a visible water column.
    const height=Math.min(bed-.052,2*radius*aspect)
    const rise=Math.min(bed-height-.052,.35*radius+Math.max(0,bed-.28)*.65)
    sites.push({x,z,bed,radius,shape,height,rise,angle,shade,palette})
  }
}
