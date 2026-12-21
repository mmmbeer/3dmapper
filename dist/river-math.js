import {clamp} from './world.js'
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const ease=t=>{t=clamp(t);return t*t*(3-2*t)}
export const bin=(x,z)=>Math.floor(x)*128+Math.floor(z)
export const inside=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<31.95
