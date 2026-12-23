import {shapeMesh} from './mesh-generation.js'

// Track the footprint of river cuts, bank tints and bridge landings during
// a full pass. Outside that footprint the finished mesh is the dry ground.
// Keep separate arrays because brush previews mutate the ground in place.
export function meshCache(){
  let protectedArea,previous,tinted
  return function update(world,ground,routes,n,changed,sameElevation=false){
    const grades=JSON.stringify(world.villages.filter(v=>v[6]?.valley||v[6]?.level))
    const craters=grades==='[]'?'':JSON.stringify(Object.keys(world.features??{}).filter(k=>world.features[k]?.volcano))
    const lakes=routes.water?.lakes.size?JSON.stringify([...routes.water.lakes]):''
    const same=protectedArea&&changed&&previous.seed===world.seed&&
      grades===previous.grades&&craters===previous.craters&&lakes===previous.lakes&&
      previous.network===routes.network&&(previous.channels===routes.channels||
        JSON.stringify(previous.channels)===JSON.stringify(routes.channels))
    // A canopy edit can recolor terrain inside a river cut without
    // changing its shape. Preserve the cut and send finished heights to
    // replace the dry brush preview. Reject old and new bank tints.
    if(same&&sameElevation&&!lakes&&grades==='[]'&&tinted&&repaintable(changed,tinted,ground.arid)){
      const colors=previous.mesh.colors.slice()
      for(const k of changed)for(let i=k*3;i<k*3+3;i++)colors[i]=ground.dryColors[i]
      const mesh={...previous.mesh,colors}
      previous.mesh=mesh
      return {mesh,local:changed,repaint:true}
    }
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
    protectedArea=new Uint8Array(ground.base.length)
    tinted=routes.channels.length&&!lakes&&grades==='[]'?new Uint8Array(ground.base.length):null
    const mesh=shapeMesh(world,ground,routes,n,protectedArea,tinted)
    previous={mesh,grades,craters,lakes,seed:world.seed,network:routes.network,channels:routes.channels}
    return {mesh}
  }
}

function outside(changed,area){
  for(const k of changed)if(area[k])return false
  return true
}

function repaintable(changed,tinted,arid){
  for(const k of changed)if(tinted[k]||arid[k])return false
  return true
}
