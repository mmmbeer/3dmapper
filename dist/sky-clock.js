import {defaultSun,solarClock,direction} from './sun.js'
import {sunlight} from './sunlight.js'
import {terrainShade} from './terrain-shade.js'
import {gridExtent} from './world.js'

export function skyClock(scene,renderer,session,land,redraw){
  const lights=sunlight(scene)
  let held=false,saved=solarClock(),preview,notify,previous,lastGrid,shade,dirty=true,due=0
  const current=()=>preview??saved
  // A restored history entry may be a fresh copy of the same lighting.
  const same=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b)
  function sync(){
    const config=session.map?.sun??defaultSun
    if(!same(saved.settings,config))saved=solarClock(config)
  }
  function show(settings,listener){
    sync()
    const now=performance.now()
    if(settings){
      if(!preview)saved.pause()
      preview=solarClock(settings)
      notify=listener
    }else{
      if(preview&&same(preview.settings,saved.settings))saved=preview
      preview=notify=null
      saved.sample(now)
    }
    redraw()
  }
  function pause(){
    current().pause()
  }
  // A PNG may be reframed and rendered in many tiles. Hold the last
  // displayed light until the export dialog closes.
  function hold(value){
    held=value
    if(held)pause()
    else{
      current().sample(performance.now())
      if(current().settings.mode==='cycle')redraw()
    }
  }
  function apply(now){
    sync()
    const clock=current(),settings=clock.settings
    const moving=settings.mode==='cycle'
    if(clock===previous&&lastGrid===session.map.gridSize&&!dirty&&(!moving||held||now<due))return false
    previous=clock
    lastGrid=session.map.gridSize
    dirty=false
    const minute=clock.sample(now,held||document.hidden)
    const pos=lights.update(settings,minute,gridExtent(session.map))
    if(renderer.shadowMap.enabled)renderer.shadowMap.needsUpdate=true
    else{
      shade??=terrainShade(land.mesh)
      shade(direction(pos))
    }
    if(moving){
      const interval=renderer.shadowMap.enabled?125:500
      due=now+Math.max(interval,Math.min(1000,settings.duration*45))
      notify?.(minute)
    }
    return true
  }
  return {
    apply,show,pause,hold,watch(listener){notify=listener},
    get cycling(){return !held&&current().settings.mode==='cycle'},
    get minute(){return current().minute},
    get due(){return due},
    invalidate(){dirty=true}
  }
}
