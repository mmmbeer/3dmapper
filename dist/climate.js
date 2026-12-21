import {clamp,noise} from './world.js'
import {layers} from './layers.js'

const ease=n=>{const t=clamp(n);return t*t*(3-2*t)}
// Coordinates are map rows, independent of the camera and painted extent.
// One coherent displacement keeps the climate boundary off the hex grid.
export function climateAt(w,x,z){
  const c=w.climate
  if(!c)return {warm:0,cold:0}
  const row=z/1.5+(noise(x*.26,z*.18,w.seed+971)-.5)*1.35+
    (noise(x*.69,z*.54,w.seed+972)-.5)*.48
  const cold=Math.max(c.north?ease((1-row-c.north)/2.5):0,c.south?ease((1+row-c.south)/2.5):0)
  const width=c.width??3
  const warm=c.equator===undefined?0:ease((width+.65-Math.abs(row-c.equator))/(width*.75+.5))*(1-cold)
  return {warm,cold}
}
export function coverAt(w,k,x,z){
  const [base,f]=layers(w,k)
  const {warm,cold}=climateAt(w,x,z)
  const humidity=clamp((noise(x*.33,z*.33,w.seed+973)-.22)*2.3)
  // Equatorial grasslands retain clearings. Dry sand keeps its identity.
  const jungle=base===4||base===5?0:warm*(f.forest?1:base===6?.86:.17+.68*humidity)
  return {jungle,cold}
}
