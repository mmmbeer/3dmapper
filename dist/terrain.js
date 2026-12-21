import {routeMask} from './route-mask.js'
import {kit} from './optional-kit.js'
import {castleGate} from './models.js'
import {valleyPatch,setValley} from './valleys.js'
import {paving,defaultScale} from './paving.js'
import {roadSurface} from './roadbed.js'
import {regionProposal} from './regions.js'
import {ruralProposal} from './rural.js'
import {canMove} from './landmarks.js'
import {generationClient} from './generation-client.js'
import {solveRoutes,restoreRoutes,pondMask,sampleGrid} from './generation-core.js'
import * as T from './lib/three.module.min.js'
import {center,hex,span,noise,rand,clamp} from './world.js'
import {watershed,drawLakes} from './lakes.js'
import {currents} from './currents.js'
import {floodWeight,carve,drainage,drawRivers,rivers} from './rivers.js'
import {roadNetwork,roadPlanner,drawRoads} from './roads.js'
import {planBridges,onBridge} from './bridges.js'
import {deposits,volcanicEffects} from './basalt.js'
import {drawLava,smoke} from './volcanoes.js'
import {populate} from './scenery.js'
import {defaultRiver} from './biomes.js'
import {planPlaces,drawStreets,chooseSites,enoughLots} from './settlements.js'
import {heightfield,resolution as N} from './heightfield.js'
const stride=N+1, step=span/N
const C=h=>new T.Color(h)
const fertile=C('#61ac42')
const bank=C('#9ac556'),sand=C('#ffdc93'),shallows=C('#46d7cf'),deep=C('#17588a')
export function terrain(scene,events){
  const client=generationClient(events,stage=>{
    if(stage==='routes')synchronous(world.paths)
    else {
      if(stage==='places')paintRoutes()
      layout()
    }
    scenery()
  })
  const geometry=new T.PlaneGeometry(span,span,N,N).rotateX(-Math.PI/2)
  const pos=geometry.attributes.position
  let basin,fieldWater,water,channels=[]
  const color=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  geometry.setAttribute('color',color)

  const {update,base,arid,dryColors,treeCover,rainCover}=heightfield(pos,color)
  const field={getY:i=>base[i]}
  const col=C(0)
  let world,coast
  // Fixed 64 by 64 map. Allow an additional half-span for peaks. Picking
  // samples the height field directly, so no per-stamp sphere scan is needed.
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),span)
  const atlas=document.createElement('canvas')
  atlas.width=atlas.height=3072
  const ctx=atlas.getContext('2d',{willReadFrequently:true})
  const tex=new T.CanvasTexture(atlas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  const mat=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0x000000})
  const grid={value:1}, routes={value:tex}
  mat.onBeforeCompile=s=>{
    s.uniforms.grid=grid;s.uniforms.routes=routes
    s.vertexShader='varying vec3 land;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nland=position;')
    s.fragmentShader='varying vec3 land; uniform sampler2D routes;uniform float grid;\n'+s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 p=land.xz;
    vec4 trail=texture2D(routes,vec2(p.x,-p.y)/64.+.5);
    if(trail.b>trail.r)trail.a*=smoothstep(.0,.067,land.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,trail.rgb,trail.a);
    float heat=smoothstep(.69,.95,trail.r)*(1.-smoothstep(.11,.22,trail.b))*trail.a;
    totalEmissiveRadiance+=trail.rgb*heat*.64;
    vec2 period=vec2(1.73205081,3.);
    vec2 a=mod(p+period*.5,period)-period*.5;
    vec2 b=mod(p,period)-period*.5;
    vec2 d=abs(dot(a,a)<dot(b,b)?a:b);
    float edge=.8660254-max(dot(d,vec2(.5,.8660254)),d.x);
    float line=1.-smoothstep(.0,.8*max(length(fwidth(p)),.002),edge);
    float fade=1.-smoothstep(29.,31.,max(abs(p.x),abs(p.y)));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,1.,.93),line*grid*fade*(land.y>.02?.19:.105));
    `)
  }
  const mesh=new T.Mesh(geometry,mat)
  mesh.receiveShadow=mesh.castShadow=true
  scene.add(mesh)
  const ocean=new T.Mesh(new T.PlaneGeometry(600,600).rotateX(-Math.PI/2),new T.MeshLambertMaterial({color:deep}))
  ocean.position.y=-.02;scene.add(ocean)
  let current,surface,tiles,tileScale=defaultScale,clipped
  const natural=new Float32Array(pos.count),beforeTown={getY:k=>natural[k]}
  const protectedBank=new Uint8Array(pos.count)
  function valley(site){
    return valleyPatch(site,world,(x,z)=>elevation(x,z,beforeTown),
      (x,z)=>protectedBank[Math.round((z+32)/step)*stride+Math.round((x+32)/step)],step)
  }
  function elevation(x,z,field=pos){
    const fine=field===pos?surface:field.surface
    if(fine){
      const y=fine.sample(x,z)
      if(y!==undefined)return y
    }
    return sampleGrid(x,z,field,N)
  }
  function clearSurface(){
    current?.dispose()
    current=undefined
    tiles?.dispose()
    tiles=undefined
    surface?.dispose()
    surface=undefined
  }
  function ground(w,changes){
    client.invalidate()
    clipped=undefined
    clearLava()
    clearSurface()
    basin=fieldWater=water=null

    world=w
    planner=null
    const land=update(w,changes)
    vents=land.vents
    coast=land.coast
  }
  const scale=atlas.width/span
  let bridges=[],network,planner,models
  function roads(){return planner??=roadPlanner(world,(x,z)=>water?.wet(x,z)?0:elevation(x,z),channels,network)}
  function hydrology(){return basin??=drainage(field.getY,N,world.seed)}
  function follow(guide){return hydrology().follow(guide)}
  function ponds(roads=network??roadNetwork(world.paths)){
    fieldWater??=watershed(base,N,hydrology().ocean)
    return pondMask(fieldWater,roads,world,vents)
  }
  function trace(point,width=defaultRiver){
    water??=ponds()
    return water.wet(...point)?null:hydrology().trace(point,channels,water,width)
  }
  function previewSpring(point,width){
    const points=trace(point,width)
    if(!points)return null
    if(!points.some(([x,z])=>water.basinAt(x,z,elevation(x,z,field),width)))return [points]
    // Preview the inlet and the spillway as separate strokes. Keep the
    // lake and its outlet derived, so they follow later terrain edits.
    const draft={points,width,type:'River',linear:true}
    const parts=rivers([draft],(x,z)=>elevation(x,z,field),hydrology().ocean,world.seed,world.villages,ponds())
    return parts.map(c=>c.samples.map(p=>[p.x,p.z]))
  }
  // New islands start with a few well-separated headwaters. Commit them
  // as editable paths only once, so deleting a river survives reloads.
  function seedRivers(w){
    ground(w)
    const peaks=[]
    for(const id of Object.keys(w.cells)){
      const [x,z]=center(...id.split(',').map(Number))
      const h=elevation(x,z,field)
      if(h>.7)peaks.push({x,z,h})
    }
    const chosen=[]
    let draws=[]
    const roads=roadNetwork(w.paths)
    let drainageWater=ponds(roads)
    // Favor peaks with room for a long valley over isolated coastal peaks.
    const sources=peaks.sort((a,b)=>b.h-a.h).slice(0,18)
    for(const p of sources){
      const path=hydrology().trace([p.x,p.z],[],drainageWater)
      p.trace=path
      p.score=p.h+Math.min(48,path?.length||0)*.075
    }
    for(const p of sources.sort((a,b)=>b.score-a.score)){
      if(chosen.some(a=>Math.hypot(a.x-p.x,a.z-p.z)<3.4))continue
      const width=chosen.length ? .28 : defaultRiver
      const points=chosen.length?hydrology().trace([p.x,p.z],draws,drainageWater,width):p.trace
      if(!points||points.length<12)continue
      w.paths.push({type:'River',linear:true,points,width})
      chosen.push(p)
      if(chosen.length===4)break
      drainageWater=ponds(roads)
      draws=rivers(w.paths,(x,z)=>elevation(x,z,field),hydrology().ocean,w.seed,w.villages,drainageWater)
    }
  }
  const wet=new Float32Array(base.length)
  let vents=[],flows=[],delta,heat
  const effects=new T.Group()
  scene.add(effects)
  function clearLava(){
    delta?.reset()
    delta=undefined
    if(heat||effects.children.length)volcanicEffects(effects,[],[],elevation)
    heat=undefined
  }
  function advance(now){
    if(!delta?.update(now))return false
    heat=volcanicEffects(effects,flows,delta.outlets,elevation)
    planner=null
    return true
  }
  const lavaCells=new Set()
  const lavaKey=(x,z)=>Math.round(x*8)+512+1024*Math.round(z*8)
  function paths(list){
    if(list===world.paths&&client.routes({world,base,n:N,vents,basin,field:fieldWater},data=>{
      const result=restoreRoutes(data,world,vents,base,N,basin,fieldWater)
      basin=result.basin
      applyRoutes(result)
      client.places(world,finishLayout,{pos,mask,surface,bridges})
    }))return
    client.invalidate()
    synchronous(list)
  }
  function synchronous(list){
    applyRoutes(solveRoutes(world,vents,base,N,hydrology(),fieldWater,list))
    layout()
  }
  function applyRoutes(result){
    clearLava()
    clearSurface()
    network=result.network
    water=result.water
    channels=result.channels
    fieldWater=result.field
    for(let k=0;k<pos.count;k++)pos.setY(k,base[k])
    carve(channels,base,pos,N)
    colorBanks()
    levelTowns()
    color.needsUpdate=true
    pos.needsUpdate=true
    planner=null
    gradeRoads()
    if(vents.length)routeLava()
    current=currents(scene,channels,elevation,tex)
  }
  function colorBanks(){
    // Keep this layer reversible. Moving or erasing a channel restores the
    // original dune colors and never modifies the saved biome decisions.
    color.array.set(dryColors)
    protectedBank.fill(0)
    wet.fill(0)
    water?.fill(pos,protectedBank,wet)
    // Color the permanently wet soil too. It shows at the margins of
    // the water texture and greens the exposed edges of desert lakes.
    if(water?.lakes.size)for(let k=0;k<pos.count;k++){
      if(!protectedBank[k])continue
      if(wet[k]&&arid[k])col.fromArray(dryColors,k*3).lerp(bank,.88*arid[k])
      else if(!wet[k])col.copy(shallows)
      else continue
      color.setXYZ(k,col.r,col.g,col.b)
    }
    for(let k=0;k<pos.count;k++)natural[k]=pos.getY(k)
    for(const {samples} of channels)for(const p of samples){
      if(p.h<.002)continue
      const reach=1.21+p.width*1.3+.43*(p.bend??0)
      const u=(p.x+32)/step,v=(p.z+32)/step,d=reach/step
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(N,v+d);j++)
      for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(N,u+d);i++){
        const k=j*stride+i
        const distance=Math.hypot(i-u,j-v)*step
        if(distance<p.width*.7+.19)protectedBank[k]=1
        if(!arid[k]||distance>reach)continue
        const f=floodWeight(p,distance,base[k],arid[k],noise(i*.37,j*.37,world.seed+412)-.5)
        if(f<=wet[k])continue
        wet[k]=f
        col.fromArray(dryColors,k*3).lerp(bank,clamp(f*1.8)).lerp(fertile,f*f)
        color.setXYZ(k,col.r,col.g,col.b)
      }
    }
  }
  function levelTowns(){
    const occupied=new Map()
    const meadow=C('#a2b969'),scree=C('#90857c')
    for(const site of world.villages){
      if(!site[6]?.valley)continue
      const patch=valley(site)
      if(!patch)continue
      for(const [k,{h,weight}] of patch.changes){
        if(weight<=(occupied.get(k)??0))continue
        occupied.set(k,weight)
        pos.setY(k,h)
        col.fromArray(dryColors,k*3).lerp(weight>.91?(arid[k]>.4?sand:meadow):scree,weight*.86)
        col.multiplyScalar(.92+.15*rand(k,0,world.seed))
        color.setXYZ(k,col.r,col.g,col.b)
      }
    }
  }
  function gradeRoads(){
    const crossings=planBridges(network,channels,elevation)
    bridges=crossings.bridges
    clipped=crossings.network
    paintRoutes()
    mask=routeMask(ctx,atlas.width,scale,clipped,channels,water?.lakes,fieldWater)
    lavaCells.clear()
    surface=roadSurface(scene,geometry,mat,crossings.network,elevation,onRiver,world.villages,N)
    tiles=paving(scene,clipped,world,elevation,onRiver,bridges,tileScale)
    flows=[]
  }
  function routeLava(){
    // Route after channels and road cuts. Keep the water mask separate so
    // the planner never mistakes lava for a river or a bridge crossing.
    flows=drawLava(ctx,vents,elevation,nearPath,riverEdge,hydrology().ocean)
    if(flows.length){
      delta=deposits(flows,pos,color,N,hydrology().ocean,nearPath)
      // Dry slopes also have animated lava.
      if(!advance(Date.now()))heat=volcanicEffects(effects,flows,delta.outlets,elevation)
    }
    for(const path of flows)for(const p of path){
      const k=lavaKey(p.x,p.z)
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)lavaCells.add(k+i+j*1024)
    }
  }
  function paintRoutes(){
    ctx.setTransform(scale,0,0,scale,atlas.width/2,atlas.width/2)
    ctx.clearRect(-32,-32,64,64)
    ctx.lineCap=ctx.lineJoin='round'
    drawRoads(ctx,clipped)
    drawRivers(ctx,channels)
    if(water?.lakes.size)drawLakes(ctx,fieldWater,water.lakes)
  }
  function finishLayout(result){
    layout(result)
    scenery()
  }
  function layout(result){
    lastTown=undefined
    plan=result??planPlaces(world,network,elevation,nearPath,onRiver,{
      channels,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12)
    })
    drawStreets(ctx,plan)
    tex.needsUpdate=true
  }
  const objects=new T.Group()
  scene.add(objects)
  let mask,plan,motion
  // Farms and landmark moves cannot alter road grading, drainage, or
  // bridges. Repaint streets without another readback or mesh rebuild.
  function refreshPlaces(){
    if(vents.length||!clipped||client.pending)paths(world.paths)
    else {
      if(client.places(world,result=>{
        paintRoutes()
        finishLayout(result)
      }))return
      paintRoutes()
      layout()
    }
    scenery()
  }
  const nearPath=(x,z)=>water?.wet(x,z)||mask.near(x,z)||lavaCells.has(lavaKey(x,z))||onBridge(bridges,x,z,.08)
  const onRiver=(x,z)=>water?.wet(x,z)||mask.river(x,z)
  // Include the narrow green bank bordering the blue river mask.
  const riverEdge=(x,z)=>onRiver(x,z)||nearPath(x,z)&&(
    onRiver(x+.055,z)||onRiver(x-.055,z)||onRiver(x,z+.055)||onRiver(x,z-.055))
  function sampleField(data){
    const field={getY:i=>data[i]}
    return (x,z)=>elevation(x,z,field)
  }
  const cover={trees:sampleField(treeCover),rain:sampleField(rainCover),dry:sampleField(arid)}
  const wetAt=sampleField(wet)
  function scenery(){
    if(client.pending||!plan)return
    objects.children.forEach(m=>m.dispose?.());objects.clear()
    const mills=populate(objects,world,elevation,nearPath,bridges,channels.filter(c=>c.delta),network,channels,plan,models,coast,surface?.clearance,wetAt,cover)
    const plume=smoke(objects,vents,elevation)
    motion={
      visible:camera=>mills?.visible(camera)||plume?.visible(camera)||heat?.visible(camera)||current?.visible(camera),
      update(seconds){mills?.rotate(seconds);plume?.update(seconds);heat?.update(seconds);current?.update(seconds)}
    }
  }
  // Moving the pointer within a painted region previews the same update.
  // Reuse it until a map redraw, a different site or a new tool option.
  let lastTown
  function previewSite(site,old,joined,carve){
    if(joined?.length)return previewLayout(site,old,joined,carve)
    if(!old?.[5])return previewLayout(site,old,joined,carve)
    const key=site.slice(2,5).join('/')+'/'+carve
    if(lastTown?.plan!==plan||lastTown.old!==old||lastTown.key!==key){
      lastTown={plan,old,key,sample:previewLayout(site,old,joined,carve),site}
    }
    if(lastTown.site[6]?.valley)setValley(site,lastTown.site[6].valley)
    return lastTown.sample
  }
  function previewLayout(site,old,joined,carve){
    let height=elevation
    if(carve||site[6]?.valley){
      const patch=valley(site)
      if(patch){
        setValley(site,patch.floor)
        const preview={getY:k=>patch.changes.get(k)?.h??pos.getY(k)}
        height=(x,z)=>elevation(x,z,preview)
      }
    }
    const villages=world.villages.filter(v=>v!==old&&!joined?.includes(v)&&(v[5]||Math.hypot(v[0]-site[0],v[1]-site[1])<3))
    const index=old?world.villages.indexOf(old):world.villages.length
    const context=plan.districts.filter(d=>villages.includes(world.villages[d.index])).map(d=>({
      ...d,before:d.index<index
    }))
    const rural=plan.rural.filter(f=>!f.reason&&Math.hypot(f.p[0]-site[0],f.p[1]-site[1])<3)
    const stops=plan.landmarks.filter(l=>Math.hypot(l.p[0]-site[0],l.p[1]-site[1])<2.5)
    villages.push(site)
    const sample=planPlaces({...world,villages},network,height,nearPath,onRiver,{
      channels,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12),noStops:true,focus:site,context,stops,rural
    })
    if(height!==elevation)sample.previewHeight=height
    return enoughLots(sample,site)?sample:null
  }
  function canBuild(site){
    if(onRiver(site[0],site[1]))return false
    const sample=planPlaces({...world,villages:[site]},network,elevation,nearPath,onRiver,{
      channels,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12),noStops:true,noFarms:true
    })
    return enoughLots(sample,site)
  }
  function rebuild(w){ground(w);paths(w.paths);scenery()}
  function replay(w,{layer,cells}){
    world=w
    if(layer==='metadata')return
    if(layer==='places')return refreshPlaces()
    if(layer==='ground'||layer==='world')ground(w,cells)
    paths(w.paths)
    scenery()
  }
  const suggestSites=walls=>chooseSites(world,network,elevation,onRiver,canBuild,walls)
  function setPavingScale(scale){
    if(tileScale===scale)return
    tileScale=scale
    if(!clipped)return
    tiles?.dispose()
    tiles=paving(scene,clipped,world,elevation,onRiver,bridges,tileScale)
  }
  function setModels(data){
    models=kit.gate?{...data,gate:castleGate(kit.gate)}:data
    scenery()
  }
  function hasIslet(q,r){
    return coast.islets.some(p=>{
      const [a,b]=hex(p.x,p.z)
      return a===q&&b===r
    })
  }
  const previewRural=(item,extra=[])=>ruralProposal(item,plan,world,network,elevation,nearPath,onRiver,[...plan.rural,...extra])
  const movable=(p,id)=>canMove(plan,world,elevation,nearPath,p,id)
  const previewRegion=item=>regionProposal(item,plan,world,network,elevation,nearPath,onRiver)
  return {
    refreshPlaces,advance,finishPending:client.finish,get pending(){return client.pending},
    get growing(){return !!delta?.growing},
    setPavingScale,detail:(cam,h)=>tiles?.update(cam,h),previewRegion,previewRural,
    get motion(){return motion},get flows(){return flows},
    previewSite,onRiver,movable,get plan(){return plan},hasIslet,setModels,roads,canBuild,suggestSites,
    get bridges(){return bridges},get network(){return network},
    trace,previewSpring,follow,seedRivers,
    get lakes(){return [...(water?.lakes??[])]},get channels(){return channels},
    snapshot:()=>Object.assign(pos.clone(),{surface}),
    mesh,grid,elevation,ground,paths,scenery,rebuild,replay
  }
}
