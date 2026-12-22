import {variation,variedSeed} from './feature-variants.js'
import {anchors} from './segments.js'
import {featureScale} from './peak-levels.js'
import {rand,clamp} from './world.js'

// Vary the center inside the painted area, without moving the shared
// anchors that connect neighboring hills and oases.
function offset(n,x,z,seed,r){
  if(!n)return [0,0]
  const angle=rand(x*50,z*50,seed+839)*Math.PI*2+n*2.4
  return [r*Math.cos(angle),r*Math.sin(angle)]
}

export function localRelief(f,x,z,seed,step,dx,dz,peak){
  const patches=[]
  const mask=f?.hills|f?.peaks|f?.pools
  if(mask)anchors.forEach(([u,v],i)=>{
    const bit=1<<i
    if(!(mask&bit))return
    const pool=!!(f.pools&bit),summit=!!(f.peaks&bit)
    const name=pool?'oasis':summit?'mountain':'hill'
    const n=f.variations?.[name]?.[i+1]
    const [a,b]=offset(n,x+u,z+v,seed,pool?.13:.094)
    const px=x+u+a,pz=z+v+b
    // Small pools need a real vertex on the water plane.
    patches.push({x:pool?Math.round(px/step)*step:px,z:pool?Math.round(pz/step)*step:pz,
      pool,peak:summit?featureScale(f.heights?.[i]):0,stretch:n?1+.19*Math.sin(n*2.4):1})
  })
  const n=variation(f,f?.oasis?'oasis':f?.relief===3?'mountain':'hill')
  const [u,v]=offset(n,x,z,seed,.155)
  return {patches,u,v,dx:n?u:dx*.31,dz:n?v:dz*.31,
    peak:n?1.1+rand(x*50,z*50,variedSeed(seed,n))*1.65:peak}
}

export function ventShape(f,x,z,seed,step,dx,dz,mountain,rim){
  if(!rim)return null
  const n=variation(f,'volcano')
  const [u,v]=offset(n,x,z,seed,.195)
  return {x:Math.round((x+(n?u:dx*.15))/step)*step,z:Math.round((z+(n?v:dz*.15))/step)*step,
    seed:variedSeed(seed,n),flowLimit:f.flowLimit,since:f.erupted,
    radius:mountain?.48:.39,floor:mountain?.29:.21,level:rim-.038}
}

export function patchRelief(patch,d,rough,detail,peak){
  const t=clamp(1-d/(.455+.078*rough+.042*detail))
  const height=patch.peak?.59*patch.peak*t**1.12:.205*t*t*(3-2*t)
  return height*(.89+.073*peak)
}
