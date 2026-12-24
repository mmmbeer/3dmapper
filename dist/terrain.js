import {cutCaves} from './cave-cut.js'
import {rockShadows} from './floating-rocks.js'
import {reefLayer} from './reef-layer.js'
import {seabed,floorColor} from './seabed.js'
import {restorePatch} from './ground-patch.js'
import {renderInputs} from './render-inputs.js'
import {routeAtlas} from './route-atlas.js'
import {useScale,symbolScale} from './scale.js'
import {groundDetail,soilMap,landColor,landNormal} from './ground-material.js'
import {drawOutlets} from './river-mouth.js'
import {coverSamplers} from './climate.js'
import {hexShader,printOcean} from './print-ocean.js'
import {waterSurface} from './water-surface.js'
import {routeMask} from './route-mask.js'
import {kit} from './optional-kit.js'
import {castleGate} from './models.js'
import {setGrade} from './valleys.js'
import {siteLayout,restoreHeight,springLines} from './preview-plans.js'
import {shapeMesh,groundField} from './mesh-generation.js'
import {routeLava,markLava,lavaKey} from './volcanic-terrain.js'
import {paving,defaultScale} from './paving.js'
import {gradeRoads,attachRoads} from './roadbed.js'
import {regionProposal} from './regions.js'
import {ruralProposal} from './rural.js'
import {canMove} from './landmarks.js'
import {generationClient} from './generation-client.js'
import {solveRoutes,restoreRoutes,roadHeight,pondMask,sampleGrid,pondSampler} from './generation-core.js'
import * as T from './lib/three.module.min.js'
import {center,hex,span,gridExtent,root} from './world.js'
import {watershed,drawLakes} from './lakes.js'
import {currents} from './currents.js'
import {drainage,drawRivers,rivers} from './rivers.js'
import {roadNetwork,roadPlanner,drawRoads} from './roads.js'
import {onBridge} from './bridges.js'
import {deposits,volcanicEffects} from './basalt.js'
import {paintLava,smoke} from './volcanoes.js'
import {buildScenery,displayScenery} from './scenery.js'
import {defaultRiver} from './biomes.js'
import {planPlaces,drawStreets,chooseSites,enoughLots} from './settlements.js'
import {heightfield,resolution as N} from './heightfield.js'
const deep=new T.Color('#17588a')
export function terrain(scene,events){
  const client=generationClient(events,stage=>{
    if(awaitingGround)ground(world)
    if(stage==='routes'||stage==='layout')synchronous(world.paths)
    else if(stage==='places'){paint.begin(true);layout()}
    scenery()
  })
  const geometry=new T.PlaneGeometry(span,span,N,N).rotateX(-Math.PI/2)
  const pos=geometry.attributes.position
  let basin,fieldWater,water,channels=[]
  const color=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  geometry.setAttribute('color',color)

  const {update,adopt,fields,base,depthBelow}=heightfield(pos,color)
  const field={getY:i=>base[i]}
  let world,coast,awaitingGround=false
  // Fixed 64 by 64 map. Allow an additional half-span for peaks. Picking
  // samples the height field directly, so no per-stamp sphere scan is needed.
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),span)
  const atlas=document.createElement('canvas')
  atlas.width=atlas.height=3072
  const ctx=atlas.getContext('2d',{willReadFrequently:true})
  const tex=new T.CanvasTexture(atlas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  const paint=routeAtlas(tex,ctx)
  const mat=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0x000000})
  const soils=soilMap(fields,N,geometry.attributes.normal),detailScale={value:1}
  const gridLimit={value:new T.Vector2(30,30)},grid={value:1}, routes={value:tex}
  mat.onBeforeCompile=s=>{
    s.uniforms.detailScale=detailScale
    s.uniforms.soils={value:soils.map}
    s.uniforms.lavaSoil={value:soils.crust}
    s.uniforms.soilSize={value:N}
    s.uniforms.surfaceDetail={value:groundDetail()}
    s.uniforms.gridLimit=gridLimit;s.uniforms.grid=grid;s.uniforms.routes=routes
    s.vertexShader='varying vec3 land,duneNormal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nland=transformed; duneNormal=normalMatrix*normal;')
    s.fragmentShader='varying vec3 land,duneNormal; uniform sampler2D routes,soils,lavaSoil,surfaceDetail;uniform float soilSize,detailScale;uniform vec2 gridLimit;uniform float grid;\n'+s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 p=land.xz;
    // Keep grid lines and river mouths aligned with the editor's sea plane.
    if(land.y<0.)p-=land.y*(cameraPosition.xz-land.xz)/max(.01,cameraPosition.y-land.y);
    vec4 trail=texture2D(routes,vec2(p.x,-p.y)/64.+.5);
    ${landColor}
    ${floorColor}
    diffuseColor.rgb=mix(diffuseColor.rgb,trail.rgb,trail.a);
    totalEmissiveRadiance+=trail.rgb*heat*.64;
    ${hexShader}
    `).replace('#include <normal_fragment_maps>',landNormal)
      .replace('#include <lights_phong_fragment>',`#include <lights_phong_fragment>
        material.specularColor+=vec3(.13,.18,.22)*iceAlpha;
        material.specularShininess=mix(material.specularShininess,39.,glacier);`)
    bed.shade(s)
  }
  const mesh=new T.Mesh(geometry,mat)
  const bed=seabed(mesh,fields,N)
  const reefs=reefLayer(scene,bed.depth,(x,z)=>waves.distance(x,z),N)
  mesh.receiveShadow=mesh.castShadow=true
  scene.add(mesh)
  const waves=waterSurface(scene,geometry,depthBelow,tex,N,fields.shoreRock,fields.shoreDepth,fields.pond)
  const ocean=new T.Mesh(new T.PlaneGeometry(600,600).rotateX(-Math.PI/2),new T.MeshLambertMaterial({color:deep}))
  ocean.position.y=-1;scene.add(ocean)
  let current,surface,tiles,tileScale=defaultScale,clipped
  let natural,protectedBank
  function elevation(x,z,field=pos){
    const fine=field===pos?surface:field.surface
    if(fine){
      const y=fine.sample(x,z)
      if(y!==undefined)return y
    }
    return sampleGrid(x,z,field,N)
  }
  let pavingReads,currentReads
  function refreshPaving(){
    tiles?.dispose()
    pavingReads=renderInputs(pos,N,elevation,world)
    tiles=paving(scene,clipped,pavingReads.world,pavingReads.sample,onRiver,bridges,tileScale)
  }
  function refreshCurrents(){
    current?.dispose()
    currentReads=renderInputs(pos,N,elevation)
    current=currents(scene,channels,currentReads.sample,tex)
  }
  let restoreCaves
  function clearSurface(){
    restoreCaves?.()
    restoreCaves=undefined
    waves.hide()
    current?.dispose()
    current=undefined
    tiles?.dispose()
    tiles=undefined
    surface?.dispose()
    surface=undefined
  }
  function ground(w,changes){
    useScale(w.hexMiles)
    const [gx,gz]=gridExtent(w)
    gridLimit.value.set(gx-root/2+.01,gz-.99)
    detailScale.value=1/symbolScale
    client.invalidate()
    clipped=undefined
    clearLava()
    clearSurface()
    basin=fieldWater=water=null

    world=w
    planner=null
    const land=update(w,awaitingGround?undefined:changes)
    awaitingGround=false
    soils.refresh()
    vents=land.vents
    coast=land.coast
  }
  function paintDepth(w,changes){
    if(!clipped||client.pending||awaitingGround)return false
    if(changes&&(flows.length||changes.length>32||!update(w,changes,null,true)))return false
    world=w
    bed.refresh(world)
    if(changes){waves.refreshDepth();client.changedDepth()}
    else waves.ice.refresh()
    reefs.refresh(world,nearPath,plan?.ports)
    return true
  }
  let probeField
  function settlementGround(w){
    const field=(probeField??=groundField()).probe(w)
    return (x,z)=>sampleGrid(x,z,field,N)
  }
  let showPatch=false
  function brushGround(w,redraw){
    if(!client.available)return false
    awaitingGround=true
    world=w
    basin=fieldWater=null
    showPatch=true
    client.brush(w,redraw&&(patch=>applyPatch(patch,redraw)))
    return true
  }
  function applyPatch({indices,values,coast:next},redraw){
    showPatch=false
    // Keep the committed roadbed, atlas and water visible during painting.
    // The final route pass replaces them only if their inputs changed.
    coast=next
    for(let i=0;i<indices.length;i++){
      pos.setY(indices[i],values[4*i])
      color.setXYZ(indices[i],values[4*i+1],values[4*i+2],values[4*i+3])
    }
    pos.needsUpdate=color.needsUpdate=true
    redraw()
  }
  const scale=atlas.width/span
  let bridges=[],network,planner,models
  const inPond=pondSampler(fields,N)
  const lake=(x,z)=>water?.wet(x,z)||inPond(x,z)
  function roads(){return planner??=roadPlanner(world,roadHeight(world,water,inPond,elevation),channels,network)}
  function hydrology(){return basin??=drainage(field.getY,N,world.seed)}
  function follow(guide){return hydrology().follow(guide)}
  function ponds(roads=network??roadNetwork(world.paths)){
    fieldWater??=watershed(base,N,hydrology().ocean)
    return pondMask(fieldWater,roads,world,vents)
  }
  function trace(point,width=defaultRiver){
    water??=ponds()
    return lake(...point)?null:hydrology().trace(point,channels,water,width)
  }
  function previewSpring(point,width){
    const points=trace(point,width)
    return springLines(points,width,water,(x,z)=>elevation(x,z,field),hydrology().ocean,world,ponds)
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
      draws=rivers(w.paths,(x,z)=>elevation(x,z,field),hydrology().ocean,w.seed,w.villages,drainageWater,w)
    }
  }
  let wet=new Float32Array(base.length)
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
    if(!vents.length)return false
    const changed=delta?.update(now)
    if(heat&&!changed)return false
    heat=volcanicEffects(effects,flows,delta?.outlets??[],elevation,vents)
    planner=null
    return true
  }
  const lavaCells=new Set()
  function paths(list){
    const progress=awaitingGround&&showPatch&&events?.preview?patch=>applyPatch(patch,events.preview):undefined
    showPatch=false
    const state={progress,world,ground:{...fields,coast,vents},full:awaitingGround,n:N,basin,field:fieldWater}
    if(list===world.paths&&client.routes(state,data=>{
      events?.terrainReady?.()
      if(data.ground){
        if(data.ground.indices)restorePatch(data.ground,fields,pos,color,natural,wet,protectedBank)
        adopt(world,data.ground,true)
        soils.refresh(data.ground.indices)
        vents=data.ground.vents
        coast=data.ground.coast
        awaitingGround=false
      }
      const result=restoreRoutes(data,world,vents,base,N,basin,fieldWater)
      basin=result.basin
      if(data.sea)basin.waves={exposure:data.exposure,shore:data.shore,keep:data.keepWaves}
      applyRoutes(result,data.mesh,data.reused||data.surface?.keepGrade,data.replanned,data.ground?.indices)
      if(data.reused||data.surface?.keepGrade){
        if(data.surface?.rgb)surface.recolor(data.surface.rgb)
        if(vents.length)attachLava(flows)
        waves.refresh(basin.sea,water?.lakes,basin.waves)
        if(!currentReads?.matches())refreshCurrents()
        if(!pavingReads?.matches(world))refreshPaving()
      }
      if(!data.reused&&!data.replanned)return client.places(world,finishLayout,mask)
      lastTown=undefined
      ;(data.plan??plan).rural.forEach((f,i)=>{f.item=world.rural[data.items[i]]})
      if(data.replanned)paint.begin(true)
      finishLayout(data)
    }))return
    client.invalidate()
    if(awaitingGround)ground(world)
    synchronous(list)
  }
  function synchronous(list){
    const result=solveRoutes(world,vents,base,N,hydrology(),fieldWater,list)
    applyRoutes(result,shapeMesh(world,fields,result,N))
    const patch=gradeRoads(color.array,clipped,elevation,onRiver,world.villages,N)
    attachSurface({patch})
    layout()
  }
  function applyRoutes(result,data,reused=false,replanned=false,indices){
    clearLava()
    if(!reused)clearSurface()
    network=result.network
    water=result.water
    channels=result.channels
    fieldWater=result.field
    if(data.heights){
      wet=data.wet
      protectedBank=data.protectedBank
      natural=data.natural
      for(let k=0;k<pos.count;k++)pos.setY(k,data.heights[k])
      color.array.set(data.colors)
    }
    color.needsUpdate=pos.needsUpdate=true
    bed.refresh(world,indices)
    planner=null
    bridges=data.bridges
    clipped={...network,strokes:data.strokes}
    if(world.terrainLines?.some(l=>l.kind==='fjord')){
      clipped.junctions=network.junctions.filter(({p})=>elevation(...p)>.025)
    }
    if(reused||replanned)return
    paintRoutes()
    mask=routeMask(ctx,atlas.width,scale,clipped,channels,water?.lakes,fieldWater)
    paint.capture(mask)
    lavaCells.clear()
    flows=[]
  }
  function attachSurface({patch,flows:planned,now=Date.now()}){
    surface=attachRoads(scene,geometry,mat,patch)
    refreshPaving()
    if(vents.length){
      flows=planned??routeLava(vents,elevation,nearPath,onRiver,hydrology().ocean,world.villages)
      paintLava(ctx,flows)
      attachLava(flows,now)
    }
    waves.refresh(basin.sea,water?.lakes,basin.waves)
    refreshCurrents()
  }
  function attachLava(flows,now=Date.now()){
    lavaCells.clear()
    if(flows.length){
      delta=deposits(flows,pos,color,N,hydrology().ocean,nearPath)
      markLava(lavaCells,flows)
    }
    advance(now)
  }
  function paintRoutes(){
    paint.begin()
    drawRoads(ctx,clipped)
    drawRivers(ctx,channels)
    if(water?.lakes.size)drawLakes(ctx,fieldWater,water.lakes)
  }
  function finishLayout(result){
    if(result.surface&&!result.surface.keepGrade)attachSurface(result.surface)
    if(result.plan)layout(result.plan)
    scenery(result.scenery,result.keepWaves&&!vents.length&&(result.reused||result.replanned)?result.ground?.indices:undefined)
  }
  function layout(result){
    lastTown=undefined
    plan=result??planPlaces(world,network,elevation,nearPath,onRiver,{
      channels,lake,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12)
    })
    drawOutlets(ctx,channels)
    drawStreets(ctx,plan)
    paint.commit(plan,channels,flows)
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
        paint.begin(true)
        finishLayout(result)
      }))return
      paint.begin(true)
      layout()
    }
    scenery()
  }
  const nearPath=(x,z)=>lake(x,z)||mask.near(x,z)||lavaCells.has(lavaKey(x,z))||onBridge(bridges,x,z,.08)
  const onRiver=(x,z)=>lake(x,z)||mask.river(x,z)
  function sampleField(data){
    const field={getY:i=>data[i]}
    return (x,z)=>elevation(x,z,field)
  }
  const cover=coverSamplers(fields,sampleField)
  function scenery(data,indices){
    if(client.pending||!plan)return
    restoreCaves?.()
    objects.children.forEach(m=>m.dispose?.());objects.clear()
    data??=buildScenery(world,elevation,nearPath,bridges,channels.filter(c=>c.delta),network,channels,plan,models,coast,surface?.clearance,sampleField(wet),cover)
    reefs.refresh(world,nearPath,plan.ports,indices)
    const mills=displayScenery(objects,models,data,waves.ice)
    restoreCaves=cutCaves(objects,mesh,surface,N)
    rockShadows(objects,data.parts.get('floating'),elevation)
    const plume=smoke(objects,vents,elevation)
    motion={
      visible:camera=>waves.visible(camera)||mills?.visible(camera)||plume?.visible(camera)||heat?.visible(camera)||current?.visible(camera),
      update(seconds){waves.update(seconds);reefs.update(seconds);mills?.rotate(seconds);plume?.update(seconds);heat?.update(seconds);current?.update(seconds)}
    }
  }
  // Moving the pointer within a painted region previews the same update.
  // Reuse it until a map redraw, a different site or a new tool option.
  let lastTown
  function previewSite(site,old,joined,carve,level){
    if(joined?.length)return previewLayout(site,old,joined,carve,level)
    if(!old?.[5])return previewLayout(site,old,joined,carve,level)
    const key=site.slice(2,5).join('/')+'/'+carve+'/'+level
    if(lastTown?.plan!==plan||lastTown.old!==old||lastTown.key!==key){
      lastTown={plan,old,key,sample:previewLayout(site,old,joined,carve,level),site}
    }
    const grade=lastTown.site[6]
    if(grade?.valley)setGrade(site,'valley',grade.valley)
    if(grade?.level)setGrade(site,'level',grade.level)
    return lastTown.sample
  }
  function previewLayout(...args){
    const context={world,plan,elevation,pos,network,nearPath,onRiver,channels,bridges,lake,
      ocean:hydrology().ocean,natural,protectedBank,n:N}
    return restoreHeight(siteLayout(context,...args),pos,N)
  }
  function preview(request,accept){
    return client.preview(request,result=>{
      if(result?.joined)result.joined=result.joined.map(i=>world.villages[i])
      if(result?.old!=null)result.old=world.villages[result.old]
      restoreHeight(result?.plan,pos,N)
      accept(result)
    })
  }
  function canBuild(site){
    if(onRiver(site[0],site[1]))return false
    const sample=planPlaces({...world,villages:[site]},network,elevation,nearPath,onRiver,{
      channels,lake,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12),noStops:true,noFarms:true
    })
    return enoughLots(sample,site)
  }
  function rebuild(w){
    useScale(w.hexMiles)
    const [gx,gz]=gridExtent(w)
    gridLimit.value.set(gx-root/2+.01,gz-.99)
    detailScale.value=1/symbolScale
    if(client.available){
      client.invalidate()
      world=w
      awaitingGround=true
      basin=fieldWater=null
    }else ground(w)
    paths(w.paths)
    scenery()
  }
  function replay(w,{layer,cells}){
    world=w
    if(layer==='metadata')return
    if(layer==='places')return refreshPlaces()
    if(layer==='world'||awaitingGround)return rebuild(w)
    if(layer==='ground'&&!brushGround(w))ground(w,cells)
    paths(w.paths)
    scenery()
  }
  function suggestSites(walls,level=false){
    const check=level?site=>previewLayout(site,null,null,false,true,true):canBuild
    return chooseSites(world,network,elevation,onRiver,check,walls)
  }
  function setPavingScale(scale){
    if(tileScale===scale)return
    tileScale=scale
    if(!clipped)return
    refreshPaving()
  }
  function setModels(data){
    models=kit.gate?{...data,gate:castleGate(kit.gate)}:data
    if(!client.setModels(models,data=>scenery(data.scenery)))scenery()
  }
  function hasIslet(q,r){
    return !!coast?.islets.some(p=>{
      const [a,b]=hex(p.x,p.z)
      return a===q&&b===r
    })
  }
  const previewRural=(item,extra=[])=>ruralProposal(item,plan,world,network,elevation,nearPath,onRiver,[...plan.rural,...extra])
  const movable=(p,id)=>canMove(plan,world,elevation,nearPath,p,id)
  const previewRegion=item=>regionProposal(item,plan,world,network,elevation,nearPath,onRiver)
  return {
    paintBedLine:(w,line)=>bed.submerged(line)&&paintDepth(w),
    uploadRoutes:paint.upload,paintBed:w=>paintDepth(w),paintDepth,settlementGround,brushGround,preview,get background(){return client.available},refreshPlaces,advance,finishPending:client.finish,get pending(){return client.pending},
    get growing(){return !!delta?.growing},
    setPavingScale,detail:(cam,h)=>tiles?.update(cam,h),previewRegion,previewRural,
    get reefHabitat(){return reefs.habitat},
    get atmosphereSites(){return {nearPath,models,lake,ocean:hydrology().ocean,cover,objects:objects.children}},
    get motion(){return motion},get flows(){return flows},
    previewSite,onRiver,movable,get plan(){return plan},hasIslet,setModels,roads,canBuild,suggestSites,
    get bridges(){return bridges},get network(){return network},
    trace,previewSpring,follow,seedRivers,
    get lakes(){return [...(water?.lakes??[])]},get channels(){return channels},
    // Read the committed terrain once for the illustrated export. Keep the
    // full-resolution grids here and retain only projected marks in the dialog.
    cartography:()=>({fields,vents,n:N,roads:clipped.strokes,islets:coast?.islets,
      outcrops:objects.children.filter(m=>['cave','crystals','floating'].includes(m.name))}),
    snapshot:()=>Object.assign(pos.clone(),{surface}),
    mesh,grid,printOcean:printOcean(ocean,grid,gridLimit),elevation,ground,paths,scenery,rebuild,replay
  }
}
