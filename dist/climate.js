import {iceId} from './biomes.js'
import {clamp,noise} from './world.js'
import {layers} from './layers.js'

export const ease=n=>{const t=clamp(n);return t*t*(3-2*t)}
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
// Only the upper tail of natural ridges crosses the temperate snowline.
// Cold ground and polar zones lower it continuously, even across hex edges.
export function snowCover(h,warm=0,cold=0,dry=0,variation=0){
  const line=3.01+1.04*warm+.24*dry-2.04*cold
  const cap=ease((h+variation-line)/.24)
  return Math.max(cap,cold*clamp(.16+(h-.47)*.9+variation))
}
export function snowyAt(w,x,h,z,id){
  if(frozenGround(id))return true
  const {warm,cold}=climateAt(w,x,z)
  return snowCover(h,warm,cold,Number(dryGround(id)))>.5
}
export function coverAt(w,k,x,z){
  const [base,f]=layers(w,k)
  const {warm,cold}=climateAt(w,x,z)
  const id=w.cells[k]
  const jungle=dryGround(base)||frozenGround(base)||[21,23,24,25,31,32,34].includes(base)?0:
    id===11&&f.forest!==false?1-cold:jungleAt(w,x,z,warm,Number(!!f.forest),Number(base===6||base===26))
  return {jungle,cold}
}

// Sample the same triangle for every cover layer, in the worker and editor.
export function coverSamplers(fields,sample){
  const fraction=data=>{
    const read=sample(data)
    return (x,z)=>read(x,z)/255
  }
  return {trees:sample(fields.treeCover),rain:sample(fields.rainCover),dry:sample(fields.arid),
    frost:fraction(fields.frost),marsh:fraction(fields.marsh),savanna:fraction(fields.savanna)}
}

export function jungleAt(w,x,z,warm,forest,marsh){
  if(!warm)return 0
  const humidity=clamp((noise(x*.33,z*.33,w.seed+973)-.22)*2.3)
  return warm*Math.max(forest,.86*marsh,.17+.68*humidity)
}

export const treeline=(y,patch)=>ease((2.08-y+.22*patch)/.65)
export const highland=(y,patch)=>ease((y-.77-.26*patch)/.52)
export const dryGround=id=>id===4||id===9||id===14||id===27||id===29||id===33
export const frozenGround=id=>id===5||id===10||id===12||id===30||id===iceId
