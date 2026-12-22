import {clamp,noise} from './world.js'

// Broad, shallow folds continue across the ice sheet. Only short sections
// of the folds open into crevasses, including at distant zoom levels.
export function glacierSurface(x,z,m,rough,seed){
  const warp=noise(x*.88,z*.88,seed+834)
  const flow=2.1*x-2.6*z+2*m+1.9*warp+.18*rough
  const fissure=clamp((.38-Math.abs(Math.sin(flow)))*2.7)*clamp((warp-.31)*2.3)
  return {rise:.017*Math.cos(flow*2+1.7)-.042*fissure+.008*rough,fissure}
}
