import {inSite} from './outlines.js'
import {radiusOf} from './biomes.js'
import {planLava} from './volcanoes.js'

export const lavaKey=(x,z)=>Math.round(x*8)+512+1024*Math.round(z*8)

export function markLava(cells,flows){
  for(const path of flows)for(const p of path){
    const k=lavaKey(p.x,p.z)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)cells.add(k+i+j*1024)
  }
}

// Include the narrow green bank bordering the blue river mask.
export function routeLava(vents,height,occupied,river,ocean,sites=[]){
  if(!vents.length)return []
  // Leveling a town changes the downhill route. Keep the new channel
  // outside the perimeter, including its hot margins, when rebuilding.
  const zones=new Map()
  for(const site of sites){
    const [x,z]=site,r=radiusOf(site)
    const [left,right,top,bottom]=site[5]?
      [Math.min(...site[5].map(p=>p[0])),Math.max(...site[5].map(p=>p[0])),
       Math.min(...site[5].map(p=>p[1])),Math.max(...site[5].map(p=>p[1]))]:[x-r,x+r,z-r,z+r]
    for(let i=Math.floor(left-.22);i<=right+.22;i++)for(let j=Math.floor(top-.22);j<=bottom+.22;j++){
      const k=i+j*128
      if(!zones.has(k))zones.set(k,[])
      zones.get(k).push(site)
    }
  }
  const blocked=(x,z)=>occupied(x,z)||zones.get(Math.floor(x)+Math.floor(z)*128)?.some(v=>inSite(v,[x,z],.22))
  const edge=(x,z)=>river(x,z)||occupied(x,z)&&(
    river(x+.055,z)||river(x-.055,z)||river(x,z+.055)||river(x,z-.055))
  return planLava(vents,height,sites.length?blocked:occupied,edge,ocean)
}
