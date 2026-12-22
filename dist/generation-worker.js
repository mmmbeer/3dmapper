import {reusableLayout} from './layout-inputs.js'
import {vegetationCache} from './vegetation-cache.js'
import {waveCache} from './shoreline.js'
import {waveExposure} from './wave-exposure.js'
import {previewSolver} from './worker-previews.js'
import {solveRoutes,routeSnapshot} from './generation-core.js'
import {restoreWatershed} from './lakes.js'
import {drainage} from './drainage.js'
import {finishPlaces} from './settlements.js'
import {groundCache} from './worker-ground.js'
import {shapeMesh} from './mesh-generation.js'
import {districtLayout,scatter} from './worker-surface.js'

// Keep a single map in the worker. Only a ground edit resets drainage.
// Reuse the same surface for place edits and previews.
const terrain=groundCache()
const waves=waveCache(waveExposure)
let ground,n,world,basin,routes,layout,mesh,plan,preview,trees
let revision=0,items
function routesFor(data){
  const old={world,ground,basin,routes,layout,mesh}
  world=data.world
  preview=null
  if(data.base){
    n=data.n
    ground=terrain.commit(world,data.base)
    if(data.partial&&terrain.changed?.size){
      const progress=terrain.patch(terrain.changed)
      self.postMessage({progress},[progress.indices.buffer,progress.values.buffer])
    }
    const {base}=ground
    basin=drainage(i=>base[i],n,world.seed,data.sea)
    routes=data.flood?{field:restoreWatershed(base,n,data.flood)}:null
  }
  routes=solveRoutes(world,ground.vents,ground.base,n,basin,routes?.field)
  mesh=shapeMesh(world,ground,routes,n)
  const result=routeSnapshot(routes,world,basin,data.needSea,data.needFlood)
  if(result.sea)Object.assign(result,waves(result.sea,n,ground))
  const output={...result,mesh,ground:data.full?ground:undefined}
  // Structured cloning preserves aliases. Avoid copying two more height
  // grids and a full color array on land without cuts or leveled valleys.
  if(data.full&&!routes.channels.length&&!routes.water?.lakes.size&&!world.villages.some(v=>v[6]?.valley)){
    output.mesh={...mesh,heights:ground.base,natural:ground.base,colors:ground.dryColors}
  }
  // Only reuse a layout the renderer actually accepted. A cancelled job
  // can advance the worker while the editor still shows the previous map.
  if(data.full&&plan&&data.revision===revision&&
    reusableLayout(old,{world,ground,basin,routes,mesh})){
    trees.invalidate(terrain.changed,n,old.mesh,mesh)
    // Road sampling closures retain the lattice from the original layout.
    // Refill it before new previews or planting outside the graded strips.
    layout.heights.set(mesh.heights)
    layout.inputs[4].ocean=layout.ocean(basin)
    return {...output,revision,items,reused:true,scenery:scatter(world,ground,n,mesh,layout,plan,data.models,trees)}
  }
  layout=plan=trees=null
  return output
}

function placesFor(data){
  preview=null
  if(data.surface)layout=districtLayout(world,ground,n,basin,routes,mesh,data.surface)
  world.rural=data.rural
  world.moves=data.moves
  plan=finishPlaces(structuredClone(layout.districts),layout.reads.track(world),...layout.inputs)
  layout.reads.finish(layout.patch)
  trees=vegetationCache()
  revision++
  const ids=new Map((world.rural??[]).map((f,i)=>[f,i]))
  items=plan.rural.map(f=>ids.get(f.item))
  const {patch,flows,now}=layout
  const surface=data.surface?{patch,flows,now}:undefined
  return {revision,plan,items,surface,scenery:scatter(world,ground,n,mesh,layout,plan,data.models,trees)}
}

function send(result){
  const transfer=[]
  for(const {matrices,colors} of result.scenery?.parts.values()??[]){
    transfer.push(matrices.buffer,colors.buffer)
  }
  // Keep the patch coordinates here for picking and placement queries.
  const patch=result.surface?.patch
  if(patch)transfer.push(patch.rgb.buffer,patch.index.buffer)
  self.postMessage(result,transfer)
}

self.onmessage=({data})=>{
  if(data.type==='brush'){
    const patch=terrain.brush(data.world)
    return self.postMessage(patch,[patch.indices.buffer,patch.values.buffer])
  }
  if(data.type==='preview'){
    preview??=previewSolver(world,ground,n,basin,routes,mesh,layout,plan)
    return self.postMessage(preview(data.request,data.now))
  }
  if(data.type==='routes')return send(routesFor(data))
  if(data.type==='scenery')return send({scenery:scatter(world,ground,n,mesh,layout,plan,data.models,trees)})
  send(placesFor(data))
}
