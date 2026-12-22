import {shapeMesh} from './mesh-generation.js'

// Track the footprint of river cuts, bank tints and bridge landings during
// a full pass. Outside that footprint the finished mesh is the dry ground.
// Keep separate arrays because brush previews mutate the ground in place.
export function meshCache(){
  let protectedArea,previous
  return function update(world,ground,routes,n,changed){
    const graded=world.villages.some(v=>v[6]?.valley||v[6]?.level)
    const eligible=!graded&&!routes.water?.lakes.size
    const same=eligible&&protectedArea&&changed&&previous.seed===world.seed&&
      previous.network===routes.network&&(previous.channels===routes.channels||
        !previous.channels.length&&!routes.channels.length)
    if(same&&outside(changed,protectedArea)){
      const {heights,natural,colors}=previous.mesh
      const mesh={...previous.mesh,heights:heights.slice(),natural:natural.slice(),colors:colors.slice(),
        protectedBank:previous.mesh.protectedBank.slice()}
      for(const k of changed){
        mesh.heights[k]=mesh.natural[k]=ground.base[k]
        mesh.protectedBank[k]=ground.pond?.[k]??0
        for(let i=k*3;i<k*3+3;i++)mesh.colors[i]=ground.dryColors[i]
      }
      previous.mesh=mesh
      return {mesh,local:changed}
    }
    protectedArea=eligible?new Uint8Array(ground.base.length):null
    const mesh=shapeMesh(world,ground,routes,n,protectedArea)
    previous={mesh,seed:world.seed,network:routes.network,channels:routes.channels}
    return {mesh}
  }
}

function outside(changed,area){
  for(const k of changed)if(area[k])return false
  return true
}
