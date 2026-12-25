import {clamp,rand,noise} from './world.js'
import {ease} from './climate.js'

// Cycle silhouettes on every click. The saved roll also changes the
// bearing, erosion, proportions and position within the hex.
export function drylandPlan(q,r,seed,local,roll=0){
  const angle=rand(q,r,seed+487)*Math.PI*2+roll*2.4
  return {
    kind:(Math.floor(rand(q,r,seed+739)*4)+roll)%4,
    a:Math.cos(angle),b:Math.sin(angle),seed:local+781,
    ox:(rand(q,r,local+207)-.5)*.32,oz:(rand(q,r,local+208)-.5)*.32,
    scale:.9+.23*rand(q,r,local+209),strength:.84+.32*rand(q,r,local+210)
  }
}

export function badlandRise(plan,x,z){
  const {a,b,ox,oz,scale,kind,seed,strength}=plan
  const u=((x-ox)*a+(z-oz)*b)/scale,v=((z-oz)*a-(x-ox)*b)/scale
  const erosion=noise(u*2.8,v*2.1,seed)-.5
  const cut=Math.abs(erosion)*.23
  const r=Math.hypot(u*.84,v*1.19)+cut
  let hill
  switch(kind){
    case 0: // Broad stepped mesa
      hill=.29*ease((.85-r)*3.7)+.39*ease((.52-r)*5)
      break
    case 1: // Two unequal buttes
      hill=Math.max(.76*ease((.53-Math.hypot(u+.34,v)-cut)*3.7),
        .48*ease((.44-Math.hypot(u-.39,v+.12)-cut)*4.2))
      break
    case 2: { // Parallel, eroded ribs
      const bend=v+.14*Math.sin(4*u)+.14*erosion
      hill=(.18+.39*clamp(1-Math.abs(Math.abs(bend)-.32)*3.7))*ease((1.05-r)*2.3)
      break
    }
    case 3: // A tapered hill with a projecting spur
      hill=.83*clamp(1-r*1.16)+.26*ease((.35-Math.hypot((u-.42)*.69,v-.17)-cut)*3)
  }
  return strength*(hill+.13*erosion)-.09
}

// Negative samples mark shallow mineral pans. Positive samples mark
// the raised white crust, so shading always follows the actual relief.
export function saltProfile(plan,x,z){
  const {a,b,ox,oz,scale,kind,seed,strength}=plan
  const u=((x-ox)*a+(z-oz)*b)/scale,v=((z-oz)*a-(x-ox)*b)/scale
  const warp=noise(2.2*u,2.2*v,seed)-.5
  let d
  switch(kind){
    case 0:d=Math.hypot(.78*u,1.2*v)-.49;break
    case 1:d=Math.hypot(Math.abs(u)-.37,v)-.245;break
    case 2:d=Math.abs(v+.21*Math.sin(3.7*u))-.2;break
    case 3:d=Math.abs(Math.hypot(u,v)-.49)-.14
  }
  d+=warp*.24
  return strength*(clamp(1-Math.abs(d)*6.6)-ease(-d*6.6))
}
