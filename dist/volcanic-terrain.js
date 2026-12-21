import {planLava} from './volcanoes.js'

export const lavaKey=(x,z)=>Math.round(x*8)+512+1024*Math.round(z*8)

export function markLava(cells,flows){
  for(const path of flows)for(const p of path){
    const k=lavaKey(p.x,p.z)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)cells.add(k+i+j*1024)
  }
}

// Include the narrow green bank bordering the blue river mask.
export function routeLava(vents,height,occupied,river,ocean){
  const edge=(x,z)=>river(x,z)||occupied(x,z)&&(
    river(x+.055,z)||river(x-.055,z)||river(x,z+.055)||river(x,z-.055))
  return planLava(vents,height,occupied,edge,ocean)
}
