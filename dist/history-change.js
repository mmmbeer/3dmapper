// Saved snapshots contain plain JSON. Preserve references for unchanged
// layers, since erasing and selecting use identity in the rendered graph.
const equal=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b)
export function groundChange(previous,next){
  if(previous.gridSize!==next.gridSize||previous.hexMiles!==next.hexMiles||previous.sceneryPercent!==next.sceneryPercent||previous.seed!==next.seed||!equal(previous.climate,next.climate))return {layer:'world'}
  const changed=new Set()
  for(const layer of ['cells','features','variants']){
    const a=previous[layer]??{},b=next[layer]??{}
    for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
      if(!equal(a[key],b[key]))changed.add(key)
      // Beyond this point the per-cell dirty rectangles overlap enough
      // that a single sequential pass costs less than tracking each one.
      if(changed.size>128)return {layer:'world'}
    }
  }
  if(changed.size)return {layer:'ground',cells:[...changed].map(k=>k.split(',').map(Number))}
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
