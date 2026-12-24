import {floodPatch} from './flood.js'
import {groundPatch,meshChanges} from './ground-patch.js'
import {useScale} from './scale.js'
import {reusableLayout,sameLakeMask} from './layout-inputs.js'
import {vegetationCache} from './vegetation-cache.js'
import {waveCache} from './shoreline.js'
import {waveExposure} from './wave-exposure.js'
import {previewSolver} from './worker-previews.js'
import {routeSnapshot} from './generation-core.js'
import {routeCache} from './route-cache.js'
import {finishPlaces} from './settlements.js'
import {groundCache} from './worker-ground.js'
import {meshCache} from './mesh-cache.js'
import {districtLayout,scatter as scatterSurface} from './worker-surface.js'

// Keep a single map in the worker. Only a ground edit resets drainage.
// Reuse the same surface for place edits and previews.
const grades={}
const terrain=groundCache()
const solve=routeCache()
const shape=meshCache()
const waves=waveCache(waveExposure)
let ground,n,world,basin,routes,layout,mesh,plan,preview,trees
let pendingLayout,pond
let revision=0,items,serial=0,previousWaves
function scatter(models){
  return scatterSurface(world,ground,n,mesh,layout,plan,models,trees,terrain.forest)
}
function routesFor(data){
  pendingLayout=null
  const old={world,ground,basin,routes,layout,mesh}
  world=data.world
  useScale(world.hexMiles)
  preview=null
  if(data.base){
    n=data.n
    ground=terrain.commit(world,data.base)
    if(data.partial&&terrain.changed?.size){
      const progress=terrain.patch(terrain.changed)
      self.postMessage({progress},[progress.indices.buffer,progress.values.buffer])
    }
  }
  // Painted ponds affect the wet test independently of elevation.
  // Keep a committed copy because brush previews mutate ground in place.
  let samePonds=!!pond&&!!terrain.changed
  if(samePonds)for(const k of terrain.changed)if(pond[k]!==ground.pond[k]){
    // A wet footprint may move even if the final height did not.
    terrain.plants.cover.add(k)
    samePonds=false
  }
  if(!samePonds)pond=ground.pond.slice()
  const solved=solve(world,ground,n,terrain.changed,data)
  basin=solved.basin
  routes=solved.routes
  const shaped=shape(world,ground,routes,n,data.base?terrain.changed:null,samePonds&&solved.sameElevation)
  mesh=shaped.mesh
  const result=routeSnapshot(routes,world,basin,data.needSea,data.needFlood)
  const currentWaves=result.sea?waves(result.sea,n,ground):undefined
  const sameWaves=currentWaves&&previousWaves?.shore===currentWaves.shore
  previousWaves=currentWaves
  // A layout may be reused for many edits. Its revision alone doesn't
  // prove that the renderer saw the previous terrain buffers.
  const continuous=data.serial===serial
  const output={...result,...currentWaves,serial:++serial,mesh,ground:data.full?ground:undefined}
  // Structured cloning preserves aliases. Avoid copying two more height
  // grids and a full color array on land without cuts or leveled valleys.
  if(data.full&&!routes.channels.length&&!routes.water?.lakes.size&&!world.villages.some(v=>v[6]?.valley||v[6]?.level)){
    output.mesh={...mesh,heights:ground.base,natural:ground.base,colors:ground.dryColors}
  }
  const accepted=continuous&&data.full&&plan&&data.revision===revision
  // Only omit data held by the renderer at this exact commit. Cancelled
  // jobs advance serial even if their layout revision stays the same.
  if(accepted&&routes.network===old.routes.network&&routes.channels===old.routes.channels){
    output.keepRoutes=true
    output.graph=output.channels=output.paths=undefined
    if(routes.water&&routes.field===old.routes.field){
      output.keepFlood=true
      output.flood=undefined
    }
  }
  if(accepted&&data.hasFlood&&solved.localFlood&&output.flood){
    output.floodPatch=floodPatch(old.routes.field,output.flood,solved.localFlood)
    output.flood=undefined
  }
  if(accepted&&sameWaves){
    output.shore=output.exposure=undefined
    output.keepWaves=true
  }
  if(accepted&&terrain.changed&&terrain.changed.size<16384&&!ground.vents.length&&!old.ground.vents.length){
    const indices=shaped.local??meshChanges(terrain.changed,old.mesh,mesh)
    if(indices){
      output.ground=groundPatch(ground,indices,shaped.local&&!shaped.repaint?null:mesh)
      output.mesh=output.keepRoutes&&shaped.local?{keepCrossings:true}:{bridges:mesh.bridges,strokes:mesh.strokes}
    }
  }
  // Only reuse a layout the renderer actually accepted. A cancelled job
  // can advance the worker while the editor still shows the previous map.
  // Both reuse paths depend on the same clipped lake triangles and wet
  // cells. A changed shoreline requires new pixels from the renderer.
  const stableLakes=data.full&&plan&&data.revision===revision&&
    sameLakeMask(old.routes,routes,terrain.changed,solved.sameElevation)
  const stableWater=samePonds&&stableLakes
  if(stableWater&&reusableLayout(old,{world,ground,basin,routes,mesh})){
    trees.invalidate(terrain.plants,n,old.mesh,mesh,shaped.local)
    // Road sampling closures retain the lattice from the original layout.
    // Refill it before new previews or planting outside the graded strips.
    layout.heights.set(mesh.heights)
    if(layout.delta){
      layout.delta.reset()
      layout.delta.update(layout.now)
    }
    layout.inputs[4].ocean=layout.ocean(basin)
    return {...output,revision,items,reused:true,scenery:scatter(data.models)}
  }
  // A local change may require new streets or farms without affecting
  // distant forests. Carry the cache only to the matching surface pass.
  // A terrain line rebuilds crossings, including clipped fjord roads.
  // The original road alignment still governs vegetation setbacks.
  const sameGraph=old.routes?.network===routes.network
  if(accepted&&data.base===true&&terrain.plants&&old.world.seed===world.seed&&
    (sameGraph||JSON.stringify(old.world.paths)===JSON.stringify(world.paths))&&
    JSON.stringify(old.world.villages)===JSON.stringify(world.villages)){
    trees.invalidate(terrain.plants,n,old.mesh,mesh,shaped.local)
    // Decks and lake interiors exclude trees independently of atlas pixels.
    // Only the placement cache can survive a change to either footprint.
    const sameBridges=JSON.stringify(old.mesh.bridges)===JSON.stringify(mesh.bridges)
    if(!sameBridges||!stableLakes)for(const state of [old,{mesh,routes}]){
      trees.crossings(sameBridges?[]:state.mesh.bridges,stableLakes?[]:state.routes.water?.lakes,state.routes.field)
    }
    // The atlas contains only the road graph, clipped strokes, rivers
    // and lakes. A changed district can use identical placement pixels.
    const sameMask=sameGraph&&stableLakes&&sameBridges&&!ground.vents.length&&!old.ground.vents.length&&
      (old.routes.channels===routes.channels||JSON.stringify(old.routes.channels)===JSON.stringify(routes.channels))&&
      (old.mesh.strokes===mesh.strokes||JSON.stringify(old.mesh.strokes)===JSON.stringify(mesh.strokes))
    const keepDistricts=sameMask&&samePonds&&layout.reads.matches(old.world,world,old.basin.sea,basin.sea,old.mesh,mesh,layout.districtInputs)
    pendingLayout={trees,flows:layout.flows,patch:layout.patch,pixels:layout.pixels,
      districts:keepDistricts?layout.districts:undefined,districtInputs:keepDistricts?layout.districtInputs:undefined}
    if(sameMask){
      if(samePonds)pendingLayout.sites={farms:layout.inputs[4].farms,entries:layout.entries,world:old.world,sea:old.basin.sea,mesh:old.mesh,patch:layout.patch}
      const surface={pixels:layout.pixels,now:layout.now}
      const places=placesFor({surface,rural:world.rural,moves:world.moves,models:data.models})
      return {...output,...places,replanned:true}
    }
  }
  layout=plan=trees=null
  return output
}

function placesFor(data){
  preview=null
  const prior=data.surface&&pendingLayout
  const keep=prior&&prior.pixels===data.surface.pixels
  if(data.surface)layout=districtLayout(world,ground,n,basin,routes,mesh,data.surface,grades,keep?prior:undefined)
  world.rural=data.rural
  world.moves=data.moves
  plan=finishPlaces(structuredClone(layout.districts),layout.reads.track(world),...layout.inputs)
  layout.reads.finish(layout.patch)
  if(prior){
    trees=prior.trees
    trees.surface(prior,layout,data.surface.changes)
  }else trees=vegetationCache()
  pendingLayout=null
  revision++
  const ids=new Map((world.rural??[]).map((f,i)=>[f,i]))
  items=plan.rural.map(f=>ids.get(f.item))
  const {patch,flows,now}=layout
  const surface=!data.surface?undefined:layout.keepGrade?{keepGrade:true,rgb:layout.rgb}:{patch,flows,now}
  return {revision,plan,items,surface,scenery:scatter(data.models)}
}

function send(result){
  const transfer=[]
  if(result.ground?.indices)transfer.push(result.ground.indices.buffer,result.ground.values.buffer)
  for(const {matrices,colors} of result.scenery?.parts.values()??[]){
    transfer.push(matrices.buffer,colors.buffer)
  }
  // Keep the patch coordinates here for picking and placement queries.
  const patch=result.surface?.patch
  if(patch)transfer.push(patch.rgb.buffer,patch.index.buffer)
  if(result.surface?.rgb)transfer.push(result.surface.rgb.buffer)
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
  if(data.type==='scenery')return send({scenery:scatter(data.models)})
  send(placesFor(data))
}
