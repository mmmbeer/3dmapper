import {startGeneration} from './generation-queue.js'

// Coordinate the two sides of the canvas pass. Ground and derived meshes
// stay owned by the renderer. Transfer only freshly packed height samples.
export function generationClient(events,fallback){
  let pending=false,groundReady=false,placesReady=false,stage
  let queue
  queue=events&&startGeneration(error=>{
    queue=undefined
    console.warn('Using synchronous generation',error)
    finish()
  })
  function status(value){
    if(value===pending)return
    pending=value
    events?.busy(value)
  }
  function invalidate(){
    queue?.cancel()
    groundReady=placesReady=false
    status(false)
  }
  // A dependent edit or image export needs the current result immediately.
  // Ignore late replies. Ordinary painting, navigation and undo never wait.
  function finish(){
    if(!pending)return
    invalidate()
    fallback(stage)
    events.ready()
  }
  function routes({world,base,n,vents,basin,field},accept){
    placesReady=false
    if(!queue||vents.length)return false
    status(true)
    stage='routes'
    const data={type:'routes',n,world,vents,needSea:!basin,needFlood:!field}
    if(!groundReady){
      data.base=base
      data.sea=basin?.sea
      data.flood=field?.snapshot()
    }
    queue.run(data,result=>{
      groundReady=true
      accept(result)
    })
    return true
  }
  function places(world,accept,mesh){
    if(!queue||!mesh&&!placesReady)return false
    status(true)
    stage=mesh?'layout':'places'
    const data={type:'places',rural:world.rural,moves:world.moves}
    const transfer=[]
    if(mesh){
      const {pos,mask,surface,bridges}=mesh
      const heights=new Float32Array(pos.count)
      for(let i=0;i<heights.length;i++)heights[i]=pos.getY(i)
      data.surface={heights,pixels:mask.pixels,patch:surface?.patch,bridges}
      transfer.push(heights.buffer)
    }
    queue.run(data,plan=>{
      for(const f of plan.rural)f.item=world.rural[f.item]
      placesReady=true
      status(false)
      accept(plan)
      events.ready()
    },transfer)
    return true
  }
  return {routes,places,finish,invalidate,get pending(){return pending}}
}
