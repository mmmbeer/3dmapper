import {changedRoutes} from './route-atlas.js'
import {groundPatch} from './ground-patch.js'
import {useScale} from './scale.js'
import {reusableLayout} from './layout-inputs.js'
import {vegetationCache} from './vegetation-cache.js'
import {waveCache} from './shoreline.js'
import {waveExposure} from './wave-exposure.js'
import {previewSolver} from './worker-previews.js'
import {routeSnapshot} from './generation-core.js'
import {routeCache} from './route-cache.js'
import {finishPlaces} from './settlements.js'
import {groundCache} from './worker-ground.js'
import {meshCache} from './mesh-cache.js'
import {districtLayout,scatter} from './worker-surface.js'

// Keep a single map in the worker. Only a ground edit resets drainage.
// Reuse the same surface for place edits and previews.
const grades={}
const terrain=groundCache()
const solve=routeCache()
const shape=meshCache()
const waves=waveCache(waveExposure)
let ground,n,world,basin,routes,layout,mesh,plan,preview,trees
let pendingLayout
let revision=0,items,serial=0,previousWaves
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
  const solved=solve(world,ground,n,terrain.changed,data)
  basin=solved.basin
  routes=solved.routes
  const shaped=shape(world,ground,routes,n,data.base?terrain.changed:null)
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
  // Only reuse a layout the renderer actually accepted. A cancelled job
  // can advance the worker while the editor still shows the previous map.
  if(data.full&&plan&&data.revision===revision&&
    reusableLayout(old,{world,ground,basin,routes,mesh},terrain.changed)){
    if(continuous&&sameWaves){
      output.shore=output.exposure=undefined
      output.keepWaves=true
    }
    if(continuous&&shaped.local&&shaped.local.size<16384&&!ground.vents.length){
      output.ground=groundPatch(ground,shaped.local)
      output.mesh={bridges:mesh.bridges,strokes:mesh.strokes}
    }
    trees.invalidate(terrain.plants,n,old.mesh,mesh,shaped.local)
    // Road sampling closures retain the lattice from the original layout.
    // Refill it before new previews or planting outside the graded strips.
    layout.heights.set(mesh.heights)
    if(layout.delta){
      layout.delta.reset()
      layout.delta.update(layout.now)
    }
    layout.inputs[4].ocean=layout.ocean(basin)
    return {...output,revision,items,reused:true,scenery:scatter(world,ground,n,mesh,layout,plan,data.models,trees)}
  }
  // A local change may require new streets or farms without affecting
  // distant forests. Carry the cache only to the matching surface pass.
  if(continuous&&data.full&&data.base===true&&plan&&data.revision===revision&&terrain.plants&&
    !ground.vents.length&&!old.ground.vents.length&&!routes.water?.lakes.size&&!old.routes.water?.lakes.size&&
    old.routes.network===routes.network&&old.world.seed===world.seed&&
    JSON.stringify(old.world.villages)===JSON.stringify(world.villages)&&
    JSON.stringify(old.mesh.bridges)===JSON.stringify(mesh.bridges)){
    trees.invalidate(terrain.plants,n,old.mesh,mesh,shaped.local)
    const keepDistricts=layout.reads.matches(old.world,world,old.basin.sea,basin.sea,old.mesh,mesh,layout.districtInputs)&&
      (old.routes.channels===routes.channels||JSON.stringify(old.routes.channels)===JSON.stringify(routes.channels))&&
      JSON.stringify(old.mesh.strokes)===JSON.stringify(mesh.strokes)
    pendingLayout={trees,patch:layout.patch,pixels:layout.pixels,
      districts:keepDistricts?layout.districts:undefined,districtInputs:keepDistricts?layout.districtInputs:undefined}
  }
  layout=plan=trees=null
  return output
}

function placesFor(data){
  preview=null
  const prior=data.surface&&pendingLayout
  const pixels=data.surface?.pixels
  const box=prior&&changedRoutes(prior.pixels,pixels)
  const keep=prior&&!box&&pixels?.scale===prior.pixels?.scale
  if(data.surface)layout=districtLayout(world,ground,n,basin,routes,mesh,data.surface,grades,keep?prior:undefined)
  world.rural=data.rural
  world.moves=data.moves
  plan=finishPlaces(structuredClone(layout.districts),layout.reads.track(world),...layout.inputs)
  layout.reads.finish(layout.patch)
  if(prior){
    trees=prior.trees
    trees.surface(prior,layout,box)
  }else trees=vegetationCache()
  pendingLayout=null
  revision++
  const ids=new Map((world.rural??[]).map((f,i)=>[f,i]))
  items=plan.rural.map(f=>ids.get(f.item))
  const {patch,flows,now}=layout
  const surface=data.surface?{patch,flows,now}:undefined
  return {revision,plan,items,surface,scenery:scatter(world,ground,n,mesh,layout,plan,data.models,trees)}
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
