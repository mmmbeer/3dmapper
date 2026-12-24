import {applyFloodPatch} from './flood.js'
import {startGeneration} from './generation-queue.js'

// Two worker phases share a single renderer-owned route atlas. No WebGL
// resources or model files cross the boundary.
export function generationClient(events,fallback){
  let pending=false,groundReady=false,placesReady=false,stage,models
  let queue,revision,serial,retained,restart=false
  function failed(error){
    queue=undefined
    console.warn('Using synchronous generation',error)
    finish()
  }
  queue=events&&startGeneration(failed)
  function status(value){
    if(value===pending)return
    pending=value
    events?.busy(value)
  }
  function invalidate(keepLayout=false){
    if(!keepLayout)serial=revision=retained=undefined
    queue?.cancel()
    groundReady=placesReady=false
    status(false)
  }
  function finish(){
    if(!pending)return
    // An immediate export or population command takes over synchronously.
    // Stop the obsolete computation and its timeout. A genuine worker
    // failure has already cleared queue and must not trigger a retry.
    if(queue){
      queue.stop()
      queue=undefined
      restart=true
    }
    invalidate()
    fallback(stage)
    events.ready()
  }
  function routes({world,ground,full,n,basin,field,progress},accept){
    placesReady=false
    if(restart){
      restart=false
      queue=startGeneration(failed)
    }
    if(!queue)return false
    status(true)
    stage='routes'
    const data={type:'routes',n,world,full,revision,serial,models,partial:!!progress,needSea:!basin,needFlood:!field,hasFlood:!!retained?.flood}
    if(!groundReady){
      data.base=full?true:ground
      data.sea=basin?.sea
      data.flood=field?.snapshot()
    }
    queue.run(data,result=>{
      // restoreRoutes reconnects path references to editable objects.
      // Snapshot their order before undo or a splice changes the array.
      if(result.keepRoutes){
        result.graph=retained.graph
        result.channels=retained.channels
        result.paths=retained.paths
        if(result.keepFlood)result.flood=retained.flood
        if(result.mesh.keepCrossings)Object.assign(result.mesh,retained.crossings)
      }
      if(result.floodPatch)result.flood=applyFloodPatch(retained.flood,result.floodPatch)
      retained={graph:result.graph,channels:result.channels,paths:world.paths.slice(),
        flood:result.flood??data.flood??field?.snapshot(),
        crossings:{bridges:result.mesh.bridges,strokes:result.mesh.strokes}}
      groundReady=true
      if(result.reused||result.replanned)return complete(result,data.models,accept)
      revision=undefined
      serial=result.serial
      accept(result)
    },[],progress)
    return true
  }
  function complete(result,requested,accept){
    // A model pack can finish loading while the worker plans the map.
    // Refresh only instance buffers in that case.
    if(models!==requested){
      const current=models
      queue.run({type:'scenery',models:current},({scenery})=>{
        complete({...result,scenery},current,accept)
      })
      return
    }
    if(result.revision)revision=result.revision
    if(result.serial)serial=result.serial
    placesReady=true
    status(false)
    accept(result)
    events.ready()
  }
  function places(world,accept,mask){
    if(!queue||!mask&&!placesReady)return false
    status(true)
    stage=mask?'layout':'places'
    const data={type:'places',rural:world.rural,moves:world.moves,models}
    if(mask)data.surface={pixels:mask.pixels,changes:mask.changes,now:Date.now()}
    queue.run(data,result=>{
      result.plan.rural.forEach((f,i)=>{f.item=world.rural[result.items[i]]})
      complete(result,data.models,accept)
    })
    return true
  }
  function setModels(pack,accept){
    models={gate:!!pack.gate,wall:!!pack.wall}
    if(pending)return true
    if(!queue||!placesReady)return false
    status(true)
    stage='scenery'
    const requested=models
    queue.run({type:'scenery',models},data=>complete(data,requested,accept))
    return true
  }
  function brush(world,accept){
    invalidate(true)
    if(accept)queue?.run({type:'brush',world},accept)
  }
  function preview(request,accept){
    // A speculative result may replace another preview, never an edit.
    if(!queue||pending||!placesReady)return false
    queue.run({type:'preview',request,now:Date.now()},accept)
    return true
  }
  // The next route edit needs the new bed colors. The current layout,
  // previews and placement queries depend only on dry ground.
  function changedDepth(){groundReady=false;serial=undefined}
  return {brush,preview,routes,places,setModels,finish,invalidate,changedDepth,get available(){return !!queue||restart},get pending(){return pending}}
}
