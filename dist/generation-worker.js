import {shoreline} from './shoreline.js'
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
let ground,n,world,basin,routes,layout,mesh,plan,preview
function routesFor(data){
  world=data.world
  preview=layout=plan=null
  if(data.base){
    n=data.n
    ground=terrain.commit(world,data.base)
    const {base}=ground
    basin=drainage(i=>base[i],n,world.seed,data.sea)
    routes=data.flood?{field:restoreWatershed(base,n,data.flood)}:null
  }
  routes=solveRoutes(world,ground.vents,ground.base,n,basin,routes?.field)
  mesh=shapeMesh(world,ground,routes,n)
  const result=routeSnapshot(routes,world,basin,data.needSea,data.needFlood)
  if(result.sea){
    result.exposure=waveExposure(result.sea,n)
    result.shore=shoreline(result.sea,ground.shoreDepth,ground.shoreRock,n)
  }
  return {...result,mesh,ground:data.full?ground:undefined}
}

function placesFor(data){
  preview=null
  if(data.surface)layout=districtLayout(world,ground,n,basin,routes,mesh,data.surface)
  world.rural=data.rural
  world.moves=data.moves
  plan=finishPlaces(structuredClone(layout.districts),world,...layout.inputs)
  const ids=new Map((world.rural??[]).map((f,i)=>[f,i]))
  const items=plan.rural.map(f=>ids.get(f.item))
  const {patch,flows,now}=layout
  const surface=data.surface?{patch,flows,now}:undefined
  return {plan,items,surface,scenery:scatter(world,ground,n,mesh,layout,plan,data.models)}
}

function send(result){
  const transfer=[]
  if(result.exposure)transfer.push(result.exposure.buffer,result.shore.buffer)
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
  if(data.type==='scenery')return send({scenery:scatter(world,ground,n,mesh,layout,plan,data.models)})
  send(placesFor(data))
}
