import * as T from './lib/three.module.min.js'
import {defaults} from './atmosphere-settings.js'
import {siteSurvey} from './atmosphere-sites.js'
import {structure,villageMotion} from './atmosphere-village.js'
import {flyDragon,swimShark,surfaceKraken,creatureTriangles,marineTriangles,sharkLimit} from './creatures.js'
import {whale} from './whale.js'
import {whaleTriangles} from './optional-whale.js'
import {swim} from './reef-fish.js'
import {gust} from './atmosphere-wind.js'
import {wildlife} from './atmosphere-wildlife.js'
import {stream,motionTriangles} from './atmosphere-mesh.js'
import {hex,key} from './world.js'
import {localSegment} from './segments.js'

// Limits apply to the entire view. A large grid doesn't increase frame work.
const limits={reefFish:[3,5,7],smoke:[3,7,12],flag:[2,5,9],
  leaves:[2,4,6],snow:[2,4,6],sand:[2,4,6],butterfly:[2,4,5],fireflies:[2,4,6],
  wisps:[1,2,3],fishing:[1,2,4],merchant:[1,2,4],
  watermill:[8,8,8],beacon:[6,6,6]}
const tiny=new Set(['butterfly','snow','sand','fireflies','wisps','leaves'])
const village=new Set(['smoke','flag','fishing','merchant','watermill','beacon'])
const building=s=>s.kind==='beacon'||s.kind==='watermill'
const clock=()=>performance.now()/1000

// Select once when the view settles. Start near the focus, then spread
// the remaining birds across the screen and favor different species.
function selectBirds(candidates,active,limit,slots,cam){
  const species=new Set()
  for(let i=0;i<limit&&slots>0;i++){
    let best,score=-Infinity
    for(const c of candidates){
      if(c.gap<.018)continue
      const variety=species.has(c.site.species)?0:.24
      const value=c.gap+variety-c.focus*(i===0?1:.25)
      if(value>score){best=c;score=value}
    }
    if(!best)break
    // A group shares one location, but each body counts against the
    // existing mesh budget. Keep room for a second location when possible.
    const site=best.site
    slots--
    const extra=Math.min(site.companions?.length??0,slots-(i===0?1:0))
    if(extra>0){
      const members=[site,...site.companions.slice(0,extra)]
      const m=cam.matrixWorld.elements
      const depth=b=>b.p[0]*m[8]+b.y*m[9]+b.p[1]*m[10]
      members.sort((a,b)=>depth(a)-depth(b))
      active.push({...site,members})
      slots-=extra
    }else active.push(site)
    species.add(best.site.species)
    for(const c of candidates){
      const dx=best.site.p[0]-c.site.p[0],dz=best.site.p[1]-c.site.p[1]
      // Circling routes must not cross, even at maximum wingspan.
      if(dx*dx+dz*dz<1.12)c.gap=0
      else c.gap=Math.min(c.gap,(best.x-c.x)**2+(best.y-c.y)**2)
    }
  }
}

export function visibleSites(sites,cam,H,options,low){
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
  const ball=new T.Sphere(),used={},active=[],flocks=new Map()
  const projected=new T.Vector3()
  const large={whale:[],dragon:[],kraken:[],shark:[]}
  const birds=[],level=options.activity-1
  const birdLimit=options.birds===1?1:(low?[2,3,4]:[3,5,8])[level]
  for(const s of sites){
    const {kind,p,y,reach}=s
    const limit=limits[kind]?.[level]
    if(limit&&used[kind]>=(low&&!building(s)?Math.ceil(limit*.6):limit))continue
    ball.center.set(p[0],y,p[1])
    ball.radius=reach
    if(!frustum.intersectsSphere(ball))continue
    const pixels=H*cam.projectionMatrix.elements[5]/(2*ball.center.distanceTo(cam.position))
    if(large[kind]){
      if(!options.wildlife||!options.activity||pixels<(kind==='shark'?(low?38:24):(low?22:14)))continue
      if((kind==='dragon'||kind==='kraken')&&options.fantasy===0)continue
      const {x,y}=projected.copy(ball.center).project(cam)
      const focus=x*x+y*y
      large[kind].push({site:s,focus})
      continue
    }
    if(kind==='reefFish'&&(!options.wildlife||!options.activity||pixels<(low?63:40)))continue
    if(tiny.has(kind)&&pixels<(low?52:29))continue
    if(options.wind===1&&['sand','leaves','snow'].includes(kind))continue
    if(kind==='birds'||kind==='flock'){
      if(!options.birds||!options.wildlife||!options.activity)continue
      if(kind==='flock'){
        if(options.hover)flocks.set(s.k,s)
        continue
      }
      if(s.rest&&pixels<(low?75:52))continue
      const {x,y}=projected.copy(ball.center).project(cam)
      if(Math.abs(x)>1||Math.abs(y)>1)continue
      birds.push({site:s,x,y,focus:x*x+y*y+(s.rest?0:.035),gap:.65})
      continue
    }
    if(kind==='smoke'&&active.some(a=>a.kind==='smoke'&&Math.hypot(p[0]-a.p[0],p[1]-a.p[1])<.32))continue
    used[kind]=(used[kind]??0)+1
    // Keep small grains antialiased when zoomed out. Store the projection
    // on the visible copy only, leaving the cached survey camera-independent.
    active.push(kind==='sand'||kind==='snow'?{...s,pixels}:s)
  }
  for(const [kind,list] of Object.entries(large)){
    const limit=kind==='shark'&&!low&&level>0?sharkLimit:1
    list.sort((a,b)=>a.focus-b.focus)
    for(const {site} of list.slice(0,limit)){
      active.push(site)
      if(kind==='dragon')for(const bird of birds){
        if(!bird.site.rest&&Math.hypot(site.p[0]-bird.site.p[0],site.p[1]-bird.site.p[1])<2.2)bird.gap=0
      }
    }
  }
  if(birds.length)selectBirds(birds,active,birdLimit,options.birds===1?1:low?4:8,cam)
  return {active,flocks}
}

export function drawActivity(g,active,t,o,low){
  const count=low?2:o.activity+1
  const wind=[.8+.25*Math.sin(t*.29),0,.64,1.6][o.wind]
  for(const s of active){
    if(s.kind==='reefFish')swim(g.underwater??g,s,t,low?4:o.activity+4)
    else if(s.kind==='whale')whale(g,s,t)
    else if(s.kind==='dragon')flyDragon(g,s,t)
    else if(s.kind==='shark')swimShark(g,s,t)
    else if(s.kind==='kraken')surfaceKraken(g,s,t)
    else if(s.kind==='snow'||s.kind==='sand')gust(g,s,t,o,count)
    else if(village.has(s.kind))villageMotion(g,s,t,wind)
    else wildlife(g,s,t,wind,count)
  }
  g.underwater?.finish()
  g.finish()
}

export function atmosphere(scene,session,land,cam){
  let cache,active=[],flocks,flock,options,low,ready=false,last=-Infinity
  let models,moving,fixed,task,delay,wake,nextFlock=0
  const enabled=()=>session.map?.atmosphere?.activity!==0
  const busy=()=>!!session.drag||land.pending||document.hidden
  function suspend(){
    ready=false
    if(moving)moving.mesh.visible=fixed.mesh.visible=false
    if(moving?.underwater)moving.underwater.mesh.visible=false
    clearTimeout(delay)
    if(task!=null){
      if(globalThis.requestIdleCallback)cancelIdleCallback(task)
      else clearTimeout(task)
      task=null
    }
  }
  function streams(){
    if(moving)return
    moving=stream('Wildlife and village motion',true,motionTriangles+whaleTriangles+320+creatureTriangles)
    moving.camera=cam
    moving.elevation=land.elevation
    fixed=stream('Harbor beacons and watermills',false)
    scene.add(moving.mesh,fixed.mesh)
  }
  function structures(list){
    for(const s of list)if(building(s))structure(fixed,s,models)
    fixed.finish()
  }
  function matching(){
    return cache&&cache.motion===land.motion&&cache.reefs===land.reefHabitat&&cache.settings===session.map.atmosphere
  }
  function commit(sites){
    cache={motion:land.motion,reefs:land.reefHabitat,settings:session.map.atmosphere,sites}
    models=land.atmosphereSites.models
    flock=null
  }
  function prepare(height,mobile,reduced,notify){
    suspend()
    if(!enabled()){cache=flocks=flock=models=null;active=[];return}
    if(!land.motion||document.hidden)return
    const motion=land.motion
    wake=notify
    let survey
    function queue(){
      task=globalThis.requestIdleCallback?requestIdleCallback(work,{timeout:250}):setTimeout(work,12)
    }
    function work(deadline){
      task=null
      if(busy()||motion!==land.motion)return
      if(!matching()){
        survey??=siteSurvey(session.map,land)
        const until=performance.now()+Math.min(3,deadline?.timeRemaining()??3)
        do{
          const step=survey.next()
          if(step.done){commit(step.value);break}
        }while(performance.now()<until)
        if(!matching())return queue()
      }
      options={...defaults,...session.map.atmosphere}
      low=options.quality===1||options.quality===0&&mobile
      const visible=visibleSites(cache.sites,cam,height,options,low)
      active=visible.active
      flocks=visible.flocks
      if(!active.length&&!flocks.size)return
      streams()
      if(!reduced&&!moving.underwater&&active.some(s=>['reefFish','whale','shark','kraken'].includes(s.kind))){
        // Fish schools and large swimmers. Draw before surface
        // reflections, testing against the cached coral and bed depth.
        const water=stream('Marine wildlife',true,7*7*14+whaleTriangles+marineTriangles)
        water.mesh.renderOrder=-2
        moving.underwater=water
        scene.add(water.mesh)
      }
      structures(active)
      ready=!reduced
      last=-Infinity
      if(reduced){
        // Retain buildings with stationary wheels, without a light sweep.
        drawActivity(moving,active.filter(s=>s.kind==='watermill'),0,options,low)
      }
      if(reduced?fixed.mesh.visible:active.length)notify()
    }
    // Wait for the last drag/zoom frame. A new edit cancels both timers.
    delay=setTimeout(function settle(){
      if(motion!==land.motion||document.hidden)return
      if(busy()){delay=setTimeout(settle,180);return}
      queue()
    },230)
  }
  function update(t){
    if(!ready)return false
    if(busy()){suspend();return false}
    if(flock&&t-flock.start>3)flock=null
    if(!flock&&!active.length){moving.mesh.visible=false;return false}
    if(t-last>=(low?.08:.039)){
      drawActivity(moving,flock?[...active,flock]:active,t,options,low)
      last=t
    }
    return true
  }
  function hover(p){
    if(!ready||!flocks.size||flock||busy())return
    const t=clock(),k=key(...hex(...p)),s=flocks.get(k)
    if(s&&t>=nextFlock&&(s.forest&(1<<localSegment(k,...p)))){
      // Share one cooldown across the map, even when crossing hex boundaries.
      nextFlock=t+45
      flock=s
      s.start=t
      wake()
    }
  }
  // Export may be requested before idle placement completes.
  function landmarks(){
    if(!enabled()||session.map.atmosphere?.settlements===false)return []
    if(!matching()){
      const survey=siteSurvey(session.map,land)
      let step
      do{step=survey.next()}while(!step.done)
      commit(step.value)
    }
    return cache.sites.filter(building)
  }
  function print(){
    suspend()
    const list=landmarks()
    if(!list.length)return
    streams()
    structures(list)
    drawActivity(moving,list.filter(s=>s.kind==='watermill'),0,defaults,false)
  }
  return {prepare,suspend,update,hover,landmarks,print,get interval(){return low?84:42}}
}
