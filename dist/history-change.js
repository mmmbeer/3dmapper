import {landscapes} from './landscape-brushes.js'
import {samples} from './terrain-lines.js'
import {hex,key} from './world.js'
// Saved snapshots contain plain JSON. Preserve references for unchanged
// layers, since erasing and selecting use identity in the rendered graph.
const equal=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b)
// Landscape stamps have no influence outside their own hex. Changes to
// forests, relief, legacy rainforest cover or other layers need full blending.
const stamps=new Set(Object.values(landscapes).map(([name])=>name))
function surroundings({landscape,crystalCount,floatingCount,variations,...rest}={}){
  if(variations)for(const [name,value] of Object.entries(variations)){
    if(!stamps.has(name))(rest.variations??={})[name]=value
  }
  return rest
}
export function groundChange(previous,next,identifyPatch=false){
  if(previous.gridSize!==next.gridSize||previous.hexMiles!==next.hexMiles||previous.sceneryPercent!==next.sceneryPercent||previous.seed!==next.seed||!equal(previous.climate,next.climate))return {layer:'world'}
  const changed=new Set()
  if(!equal(previous.terrainLines,next.terrainLines)){
    // Dirty both the old and the new footprint, also for undo and erase.
    const before=previous.terrainLines??[],after=next.terrainLines??[]
    for(const [a,b] of [[before,after],[after,before]]){
      const keys=new Set(b.map(l=>JSON.stringify(l)))
      for(const l of a)if(!keys.has(JSON.stringify(l))){
        for(const p of samples(l.points,.75))changed.add(key(...hex(...p)))
      }
    }
    if(!changed.size||changed.size>128)return {layer:'world'}
  }
  // The worker owns the spatial indexes. Undo and redo only need cells.
  let patch=identifyPatch?(changed.size?'lines':'stamps'):undefined
  for(const layer of ['cells','features','variants']){
    const a=previous[layer]??{},b=next[layer]??{}
    for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
      if(!equal(a[key],b[key])){
        changed.add(key)
        if(patch!=='stamps'||layer!=='features'||next.cells[key]===11&&(!a[key]||!b[key])||
          !equal(surroundings(a[key]),surroundings(b[key])))patch=undefined
      }
      // Beyond this point the per-cell dirty rectangles overlap enough
      // that a single sequential pass costs less than tracking each one.
      if(changed.size>128)return {layer:'world'}
    }
  }
  if(changed.size){
    const change={layer:'ground',cells:[...changed].map(k=>k.split(',').map(Number))}
    if(patch)change.patch=patch
    return change
  }
}
export function historyChange(previous,next){
  const terrain=groundChange(previous,next)
  if(terrain)return terrain
  if(!equal(previous.paths,next.paths)||!equal(previous.villages,next.villages))return {layer:'routes'}
  next.paths=previous.paths
  next.villages=previous.villages
  if(!equal(previous.rural,next.rural)||!equal(previous.moves,next.moves))return {layer:'places'}
  if(previous.rural)next.rural=previous.rural
  const change={layer:'metadata'}
  // Painting the existing depth by hand changes only its automatic flag.
  if(!equal(previous.labels,next.labels)||!equal(previous.autoWater,next.autoWater))change.clouds=true
  if(!equal(previous.sun,next.sun))change.sun=true
  if(!equal(previous.atmosphere,next.atmosphere))change.atmosphere=true
  return change
}
