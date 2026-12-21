import {segments,segmentAt} from './segments.js'
import {editCell,paintCell} from './layers.js'
import {climatePanel,bindClimate,readClimate} from './climate-panel.js'
import {kit} from './optional-kit.js'
import {defaultScale} from './paving.js?v=20'
import {windLayer} from './windmills.js'
import {placement} from './placement.js'
import {sketch} from './preview.js'
import {surfaces,brushNames} from './biomes.js'
import {roadWeight,riverWeight,hexMiles} from './scale.js'
import {loadModels} from './models.js'
import {groups,settlementSizes,radiusOf,defaultRiver} from './biomes.js'
import * as T from './lib/three.module.min.js'
import {generate,key,hex,brush,center,clamp,validate,reroll} from './world.js'
import {terrain} from './terrain.js?v=33'
import {styles,resurface,connectVillages,drawRoads,drawnRoad} from './roads.js?v=20'
import {editHistory} from './history.js'
import {mergePaths,clearPaths} from './strokes.js'
import {regionGesture} from './gesture.js'
import {applyTown} from './expansion.js'
import {proposeTown} from './town-region.js'
import {inSite,intersectsSite} from './outlines.js'
import {spacing as farmSpacing} from './rural.js'
import {inside} from './farms.js'
import {ruralKinds,ruralLimit} from './world.js'
import {tile,placeTile,ruralTile} from './tiles.js'
const $=id=>document.getElementById(id)
const canvas=$('view'), overlay=$('overlay'), pen=overlay.getContext('2d')
const storeKey='hexgrove.map.v1'
let map=generate()
try{const saved=localStorage.getItem(storeKey);if(saved)map=validate(JSON.parse(saved))}catch{}
const historyKey=storeKey+'.history'
const edits=editHistory()
const snapshot=()=>JSON.stringify(map)
try{edits.load(sessionStorage.getItem(historyKey),snapshot())}catch{}
// Repair older overlapping strokes once, while retaining the original
// as an undo step. History playback itself always restores exact snapshots.
function repaired(w){
  if(w.pathVersion===2)return w
  const paths=mergePaths([],w.paths)
  if(!fits(paths))return w
  return {...w,paths,pathVersion:2}
}
function fits(paths){
  return paths.length<=2500&&paths.reduce((n,p)=>n+p.points.length,0)<=80000&&
    paths.every(p=>!p.linear||p.points.every(([x,z])=>Math.max(Math.abs(x),Math.abs(z))<=32))
}
const original=map
map=repaired(map)
if(JSON.stringify(original.paths)!==JSON.stringify(map.paths)){
  // An explicit undo of the repair also survives a refresh.
  edits.commit(JSON.stringify({...original,pathVersion:2}),snapshot())
}
let timeout
function toast(str){
  $('notice').textContent=str;$('notice').hidden=false
  clearTimeout(timeout);timeout=setTimeout(()=>$('notice').hidden=true,2600)
}
if(!canvas.getContext('webgl2',{antialias:true,preserveDrawingBuffer:true})){
  $('notice').hidden=false
  $('notice').textContent='This editor requires WebGL 2. Enable hardware acceleration or use another browser.'
  throw new Error('WebGL 2 unavailable')
}
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
renderer.shadowMap.autoUpdate=false
const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.2,350)
scene.background=new T.Color('#237baa')
const sun=new T.DirectionalLight(0xfff5e0,2.32)
sun.position.set(-18,28,11)
sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-23,right:23,top:23,bottom:-23,near:.1,far:90})
sun.shadow.mapSize.set(2048,2048)
sun.shadow.bias=-.00018;sun.shadow.normalBias=.037
scene.add(sun,new T.HemisphereLight(0xe3f2ff,0xa9b7d4,1.52))
const land=terrain(scene)
let W,H,zoom=1,yaw=0,pitch=53*Math.PI/180,dist=40,target=new T.Vector3(),queued=false
const mobile=matchMedia('(max-width:770px),(max-height:555px)')
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
const wind=windLayer(renderer,scene,cam)
let windTimer,shoreTimer
function growShore(){
  if(document.hidden||!land.growing)return
  if(!drag&&land.advance(Date.now()))redraw(true)
  else shoreTimer=setTimeout(growShore,1200)
}
function render(){
  queued=false
  clearTimeout(windTimer)
  clearTimeout(shoreTimer)
  if(land.growing&&!document.hidden)shoreTimer=setTimeout(growShore,1200)
  land.detail(cam,H)
  renderer.render(scene,cam)
  const motion=land.motion
  if(motion?.visible(cam)){
    const animate=!reducedMotion.matches&&!document.hidden
    if(animate)wind.capture()
    wind.draw(motion,animate?performance.now()/1000:0,false)
    function tick(){
      if(queued||motion!==land.motion||document.hidden||reducedMotion.matches)return
      wind.draw(motion,performance.now()/1000,true)
      windTimer=setTimeout(tick,42)
    }
    if(animate)windTimer=setTimeout(tick,42)
  }
  if(moving()&&!drag)markers()
}
document.addEventListener('visibilitychange',()=>document.hidden?clearTimeout(windTimer):redraw())
reducedMotion.addEventListener('change',()=>redraw())
function redraw(shadows=false){
  if(shadows)renderer.shadowMap.needsUpdate=true
  if(!queued){queued=true;requestAnimationFrame(render)}
}
function camera(){
  let narrow=mobile.matches
  const side=narrow?0:W>1140?200:165
  const availableH=Math.max(H-(narrow?155:110),H*.64)
  const size=Math.max((W<600?30.8:34.3)*H/(W-side),18.7*H/availableH)
  dist=size/(2*Math.tan(cam.fov*Math.PI/360))/zoom
  cam.aspect=W/H
  cam.setViewOffset(W,H,-side/2,narrow?Math.min(55,H*.1):-14,W,H)
  cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(dist).add(target)
  cam.lookAt(target)
  cam.updateMatrixWorld()
  $('dial').style.transform='rotate('+yaw+'rad)'
  clear()
  redraw()
}
function reset(){
  zoom=1;yaw=0;pitch=53*Math.PI/180;target.set(0,0,0);camera()
}
function resize(){
  W=canvas.clientWidth;H=canvas.clientHeight
  renderer.setSize(W,H,false)
  overlay.width=W*renderer.getPixelRatio();overlay.height=H*renderer.getPixelRatio()
  pen.setTransform(renderer.getPixelRatio(),0,0,renderer.getPixelRatio(),0,0)
  camera()
}
function changeZoom(k){zoom=clamp(zoom*k,.43,10);camera()}
function pan(dx,dy){
  const u=2*dist*Math.tan(cam.fov*Math.PI/360)/H,c=Math.cos(yaw),s=Math.sin(yaw)
  dy/=Math.sin(pitch)
  target.x=clamp(target.x-u*(dx*c+dy*s),-28,28)
  target.z=clamp(target.z-u*(-dx*s+dy*c),-28,28)
  camera()
}
function rotate(dx,dy){
  yaw-=dx*.008;pitch=clamp(pitch+dy*.007,.35,1.565);camera()
}
const ray=new T.Raycaster()
function hit(x,y){
  ray.setFromCamera(new T.Vector2(2*x/W-1,1-2*y/H),cam)
  const {origin:o,direction:d}=ray.ray
  if(d.y>=-.02)return
  const at=h=>[o.x+(h-o.y)*d.x/d.y,o.z+(h-o.y)*d.z/d.y]
  const sample=h=>{
    const [a,b]=at(h)
    return Math.max(Math.abs(a),Math.abs(b))<31.9?land.elevation(a,b,drag?.surface):0
  }
  let lo=Math.min(5,o.y),hi=lo,step=Math.max(.012,-d.y*.115)
  while(lo>0&&sample(lo)<lo){hi=lo;lo=Math.max(0,lo-step)}
  for(let i=0;i<9;i++){const mid=(lo+hi)/2;if(sample(mid)<mid)hi=mid;else lo=mid}
  const p=at(lo)
  if(p.every(n=>Math.abs(n)<=30.45))return p
}
const hint=$('paintHint')
let pendingHover
function clear(){
  if(pendingHover){cancelAnimationFrame(pendingHover);pendingHover=null}
  hint.hidden=true
  pen.clearRect(0,0,W,H)
  if(moving()&&!drag&&land.plan)markers()
  if(tool==='Erase'&&erasing==='Farmland'&&land.plan){
    for(const f of land.plan.rural){
      if(!f.reason){outline(f.poly,'#ffdf99');continue}
      const [x,y]=project(...f.p)
      pen.save()
      pen.fillStyle='#90302b'
      pen.beginPath();pen.arc(x,y,8,0,Math.PI*2);pen.fill()
      pen.fillStyle='#fff';pen.font='bold 14px Inter';pen.fillText('×',x-5,y+5)
      pen.restore()
    }
  }
}
function moving(){return tool==='Places'&&placeMode==='move'}
function farming(){return tool==='Places'&&placeMode==='farms'}
function towns(){return tool==='Places'&&placeMode==='build'}
function regionMode(){
  return towns()?townPaint||!!drag?.autoRegion:farming()&&regionPaint&&['Field','Orchard'].includes(ruralKind)
}
function ruralHit(p){
  return land.plan.rural.find(f=>f.reason?distance(f.p,p)<.13:inside(p,f.poly,.025))
}
function proposeFarm(p){
  if((map.rural?.length??0)+(drag?.plots?.length??0)>=ruralLimit)return {reason:'Farm brush limit reached'}
  return land.previewRural([...p,ruralKind],drag?.plots)
}
function outline(points,color){
  pen.save()
  pen.lineWidth=2
  pen.beginPath()
  for(const q of points)pen.lineTo(...project(...q))
  pen.closePath()
  pen.strokeStyle=color;pen.stroke()
  pen.restore()
}
const labels={camp:'Camp',mill:'Windmill',inn:'Inn',post:'Trading post',stall:'Market',hut:'Fishing hut'}
function pickMarker(mouse){
  let best,limit=22
  for(const l of land.plan.landmarks){
    const d=distance(mouse,project(...l.p))
    if(d<limit){limit=d;best=l}
  }
  return best
}
function markers(mouse,p){
  pen.clearRect(0,0,W,H)
  const active=drag?.marker||mouse&&pickMarker(mouse)
  pen.save()
  pen.shadowBlur=0
  function mark([x,y],color,r){
    pen.beginPath();pen.arc(x,y,r,0,Math.PI*2)
    pen.fillStyle='#172331';pen.fill()
    pen.lineWidth=2;pen.strokeStyle=color;pen.stroke()
    pen.beginPath();pen.arc(x,y,r*.4,0,Math.PI*2);pen.fillStyle=color;pen.fill()
  }
  for(const l of land.plan.landmarks){
    if(l!==active)mark(project(...l.p),l.p!==l.home?'#7cf0c1':'#ffc276',7)
  }
  if(active){
    const destination=drag?.marker&&p&&drag.moved
    const pt=project(...(destination?p:active.p))
    const valid=!destination||land.movable(p,active.id)
    if(destination){
      pen.lineWidth=2;pen.setLineDash([5,4]);pen.strokeStyle='#fff'
      pen.beginPath();pen.moveTo(...project(...active.p));pen.lineTo(...pt);pen.stroke();pen.setLineDash([])
    }
    const color=valid?'#ffd48e':'#ff8067'
    mark(pt,color,10)
    const label=valid?labels[active.role]:'Choose open land'
    pen.font='600 14px Inter, sans-serif'
    const width=pen.measureText(label).width+22,left=clamp(pt[0]-width/2,5,W-width-5),top=pt[1]<51?pt[1]+16:pt[1]-47
    pen.fillStyle='#172331';pen.beginPath();pen.roundRect(left,top,width,28,7);pen.fill()
    pen.fillStyle=color;pen.fillText(label,left+11,top+19)
  }
  pen.restore()
}
function projector(plan){
  return plan?.previewHeight?(x,z)=>project(x,z,plan.previewHeight):project
}
function project(x,z,height){
  if(typeof height!=='function')height=land.elevation
  const v=new T.Vector3(x,height(x,z)+.025,z).project(cam)
  return [(1+v.x)*W/2,(1-v.y)*H/2]
}
function strokeWeight(){
  return tool==='Road'?roadWeight(widths.Road):riverWeight(widths.River)
}
function badge([x,y],label,reason,art='',pad=24){
  const text=reason||label
  if(hint.lastElementChild.textContent!==text||hint.art!==art){
    hint.lastElementChild.textContent=text
    hint.firstElementChild.innerHTML=art
    hint.art=art
  }
  hint.hidden=false
  hint.classList.toggle('blocked',!!reason)
  const w=hint.offsetWidth,h=hint.offsetHeight
  const palette=$('palette')
  const edge=palette.hidden||mobile.matches?5:palette.getBoundingClientRect().right+6
  const left=clamp(x-w/2,edge,W-w-5)
  let top=y-pad-h
  if(top<84)top=y+pad
  hint.style.left=left+'px'
  hint.style.top=clamp(top,4,H-h-5)+'px'
}
function pathHits(p){
  const hits=new Set()
  for(const c of land.channels)if(c.samples.some((v,i)=>i&&segmentDistance(p,[c.samples[i-1].x,c.samples[i-1].z],[v.x,v.z])<.22+v.width/2))hits.add(c.path)
  const road=land.network.nearest(p,.95)
  if(road&&road.d<.23+road.road.width*.67)hits.add(road.road.path)
  return hits
}
function hover(x,y){
  const p=hit(x,y)
  if(tool==='Move'){clear();return}
  if(!p){clear();badge([x,y],'','Outside the map');return}
  cursor(p,[x,y])
}
function regionItem(){
  const hits=drag.hits??=new WeakMap()
  return regionGesture(drag.samples,towns()?settlement:ruralKind,point=>{
    if(!hits.has(point))hits.set(point,hit(...point))
    return hits.get(point)
  },towns())
}
function tracePointer(x,y){
  const samples=drag.samples
  if(samples.length&&distance(samples.at(-1),[x,y])<1.5)return
  samples.push([x,y])
  drag.preview=null
}
function drawRegion(){
  const item=regionItem(),path=item?.[3]
  const outlinePoints=path?path.map(q=>project(...q)):drag.samples
  pen.save()
  pen.beginPath()
  for(const q of outlinePoints)pen.lineTo(...q)
  pen.fillStyle=towns()?'#ff9c6244':ruralKind==='Field'?'#ffb94844':'#7ace5a50'
  pen.fill('evenodd')
  pen.lineWidth=2.5;pen.strokeStyle='#fff6d6';pen.lineJoin='round'
  pen.stroke()
  pen.setLineDash([6,5]);pen.beginPath();pen.moveTo(...outlinePoints.at(-1));pen.lineTo(...outlinePoints[0]);pen.stroke()
  pen.beginPath();pen.arc(...outlinePoints[0],5,0,2*Math.PI);pen.fillStyle='#ffb059';pen.fill()
  pen.restore()
  const end=drag.samples.at(-1)
  clearTimeout(drag.previewTimer)
  if(!item){badge(end,'Trace around the area');return}
  badge(end,towns()?'Release to build a '+settlement.toLowerCase():'Release to plant '+(ruralKind==='Field'?'fields':'orchards'))
  const current=drag
  drag.previewTimer=setTimeout(()=>{
    if(current!==drag)return
    const sample=regionSample(item)
    current.preview=sample
    if(sample.reason){badge(end,'',sample.reason);return}
    const [x,z]=path[0]
    sketch(pen,sample.plan??sample,projector(sample.plan),distance(project(x,z),project(x+1,z)))
    outline(sample.site?.[5]??path,'#b0ffd4')
    badge(end,regionLabel(sample))
  },180)
}
function regionLabel({fields,farms,plan,site,joined}){
  if(plan)return (joined.length?'Expanded ':'')+site[2]+' · '+plan.lots.length+' buildings'+(site[6]?.valley?' · Valley':'')+(site[3]?' · Walled':'')
  const noun=ruralKind.toLowerCase()
  return fields.length+' '+noun+(fields.length===1?'':'s')+(farms.length?' · '+farms.length+' farmhouse'+(farms.length===1?'':'s'):'')
}
function regionSample(item){
  if(towns())return proposeTown(map,land,item[3],settlement,walls,carveValley)
  if((map.rural?.length??0)>=ruralLimit)return {reason:'Farm brush limit reached'}
  return land.previewRegion(item)
}
function roadAt(p){
  const hit=land.network.nearest(p,.19)
  return hit&&hit.d<.07+hit.road.width*.6?hit.road:null
}
function segmentIndex(p,q,r){
  const [x,z]=center(q,r)
  return segmentAt(p[0]-x,p[1]-z)
}
function segmentCursor(p,mouse){
  const [q,r]=hex(...p),[x,z]=center(q,r)
  const index=segmentIndex(p,q,r)
  const edit=brush(q,r,0).length?editCell(map,key(q,r),biome,removeFeature,category,index):{reason:'Outside the map'}
  const color=edit.reason||removeFeature?'#ff947c':edit.same?'#ffce8e':'#afffc7'
  if(mouse){
    const verb=drag?.mode==='edit'&&!removeFeature?'Painted':edit.same?'Already painted':(removeFeature?'Remove ':'Add ')+terrainName(biome).toLowerCase()
    badge(mouse,verb+' · 1/7 hex',edit.reason,'',drag?.positioning?78:34)
  }
  pen.save()
  pen.lineJoin='round'
  // Follow the terrain between corners, including steep slopes.
  function trace(poly){
    pen.beginPath()
    let a=poly.at(-1)
    for(const b of poly){
      for(let i=1;i<=6;i++){
        const t=i/6
        pen.lineTo(...project(x+a[0]*(1-t)+b[0]*t,z+a[1]*(1-t)+b[1]*t))
      }
      a=b
    }
    pen.closePath()
  }
  pen.shadowColor='#132538';pen.shadowBlur=2
  pen.lineWidth=1;pen.strokeStyle='#f1fcff88'
  for(const poly of segments){trace(poly);pen.stroke()}
  trace(segments[index])
  pen.fillStyle=color+'66';pen.fill()
  pen.lineWidth=3.5;pen.strokeStyle='#14243899';pen.stroke()
  pen.lineWidth=2;pen.strokeStyle=color;pen.stroke()
  pen.restore()
}
function cursor(p,mouse){
  clear()
  pen.shadowBlur=0
  if(p&&segmentMode()){segmentCursor(p,mouse);return}
  if(regionMode()){
    if(drag?.samples)drawRegion()
    else if(mouse)badge(mouse,'Drag to outline '+(towns()?settlement.toLowerCase():ruralKind==='Field'?'fields':'orchards'))
    return
  }
  let snapped
  if(tool==='Road'&&resurfacing){
    const road=drag?.targetRoad??(p&&roadAt(p))
    if(road&&p){
      pen.lineWidth=Math.max(3,distance(project(p[0],p[1]),project(p[0]+road.width,p[1])))
      pen.strokeStyle=styles[roadKind].colors[2]
      pen.lineCap=pen.lineJoin='round'
      pen.globalAlpha=.8
      pen.beginPath()
      for(const v of road.samples)pen.lineTo(...project(v.x,v.z))
      pen.stroke()
      pen.globalAlpha=1
    }
    if(mouse)badge(mouse,road?'Apply '+styles[roadKind].name:'Select a road')
    return
  }
  if(tool==='Road'&&p){
    snapped=land.network.snap(p)
    if(snapped)p=snapped
  }
  if(drag?.path?.points.length>1){
    const [x,z]=drag.last
    const a=project(x,z),b=project(x+strokeWeight(),z)
    pen.lineWidth=Math.max(1,distance(a,b))
    pen.lineCap=pen.lineJoin='round'
    pen.strokeStyle=tool==='Road'?styles[roadKind].colors[2]:'#42bce0'
    pen.beginPath()
    for(const v of drag.path.points)pen.lineTo(...project(...v))
    if(tool==='Road'){
      const w=pen.lineWidth,ink=pen.strokeStyle
      pen.lineWidth=w+3;pen.strokeStyle='#59341fab';pen.stroke()
      pen.lineWidth=w;pen.strokeStyle=ink
    }
    pen.stroke()
  }
  if(tool==='Road'&&drag?.start){
    const [x,y]=project(...drag.start)
    pen.fillStyle='#ffb059';pen.strokeStyle='#352416';pen.lineWidth=2
    pen.beginPath();pen.arc(x,y,5,0,2*Math.PI);pen.fill();pen.stroke()
  }
  if(mouse){
    let reason,label,art='',pad=drag?.positioning?78:26,proposal,trace
    const [u,v]=p
    const scale=Math.max(distance(project(u-.5,v),project(u+.5,v)),distance(project(u,v-.5),project(u,v+.5)))
    if(farming()){
      const plot=proposeFarm(p)
      if(!plot.reason){
        sketch(pen,plot,project,scale)
        outline(plot.poly,'#94ffbf')
        const link=plot.to==='town'?'Town path':plot.to?'Road access':'Standalone'
        badge(mouse,ruralKind+' · '+link,null,scale<175?ruralTile(ruralKind):'',pad+Math.min(120,scale*plot.r*.78))
        return
      }
      reason=plot.reason
    }else if(tool==='Places'){
      proposal=placement(map,land,p,settlement,walls,carveValley)
      p=proposal.center
      reason=proposal.reason
      if(!reason){
        const port=proposal.plan.ports[0]
        const verb=proposal.repeat?'Regenerate':proposal.old?'Update':'Place'
        label=verb+' '+(walls?'walled ':'')+settlement.toLowerCase()+(proposal.site[6]?.valley?' · Valley':'')+(port?port.kind==='river'?' · Pier':' · Harbor':'')
        if(scale*settlementSizes[settlement]<36)art=placeTile(settlement)
        pad+=Math.min(142,scale*settlementSizes[settlement]*.82)
      }
    }else if(tool==='Terrain'||tool==='Erase'&&erasing==='Terrain'){
      const cells=brush(...hex(...p),radius)
      const id=tool==='Erase'?7:biome
      const edits=cells.map(c=>editCell(map,key(...c),id,removeFeature,tool==='Terrain'?category:'Coast'))
      const valid=edits.filter(e=>!e.reason)
      const same=edits.every((e,i)=>e.reason||e.same&&!(id===7&&land.hasIslet(...cells[i])))
      if(!cells.length)reason='Outside the map'
      else if(!valid.length)reason=edits[0].reason
      else if(same&&(tool==='Erase'||radius>0))reason=tool==='Erase'?'No terrain here':'Already '+brushNames[id].toLowerCase()
      const verb=same?'Regenerate ':category==='Features'?(removeFeature?'Remove ':'Add '):'Paint '
      label=tool==='Erase'?'Erase terrain':verb+terrainName(id).toLowerCase()
      if(!reason&&tool==='Terrain')art=tile(id,category==='Features')
      pad+=Math.min(115,scale*.72)
    }else if(tool==='River'&&spring){
      trace=land.previewSpring(p,widths.River)
      if(!trace)reason='Choose higher ground away from water'
      label='Place spring'
    }else if(tool==='Road'||tool==='River'){
      if(tool==='Road'&&routing&&!land.roads().accessible(p))reason='Start on connected land'
      label=tool==='Road'?(snapped?'Join road':styles[roadKind].name):'Draw river'
      const ink=tool==='Road'?styles[roadKind].colors[2]:'#42bce0'
      art='<svg viewBox="0 0 42 32"><path d="M3 24 C12 -2 29 35 39 7" fill="none" stroke="'+ink+'" stroke-width="'+clamp(strokeWeight()*47,2,11)+'" stroke-linecap="round"/></svg>'
    }else if(tool==='Erase'){
      if(erasing==='Farmland'){
        const f=ruralHit(p)
        if(f){
          if(f.item[3]){
            for(const plot of land.plan.rural)if(plot.item===f.item&&!plot.reason)outline(plot.poly,'#ff9973')
          }else if(!f.reason)outline(f.poly,'#ff9973')
          badge(mouse,'Erase '+f.item[2].toLowerCase()+(f.item[3]?' region':''))
          return
        }
        reason='No painted farmland here'
      }else if(erasing==='Places'){
        const town=map.villages.find(v=>inSite(v,p))
        if(town?.[5]){outline(town[5],'#ff9973');badge(mouse,'Erase '+town[2].toLowerCase()+' region');return}
        if(town){label='Erase '+(town[2]??'Village').toLowerCase();p=town.slice(0,2)}
        else reason='No settlement here'
      }else{
        const hits=pathHits(p)
        if(!hits.size)reason='No road or river here'
        else label=hits.size===1?'Erase '+[...hits][0].type.toLowerCase():'Erase '+hits.size+' paths'
      }
    }
    badge(mouse,label,reason,art,pad)
    pen.save()
    if(trace){
      pen.lineCap=pen.lineJoin='round'
      pen.beginPath()
      for(const part of trace){
        pen.moveTo(...project(...part[0]))
        for(let i=1;i<part.length;i++)pen.lineTo(...project(...part[i]))
      }
      pen.lineWidth=Math.max(4,scale*strokeWeight()*.65)
      pen.strokeStyle='#184971';pen.stroke()
      pen.lineWidth-=2;pen.strokeStyle='#73e4ff';pen.stroke()
    }
    if(proposal?.plan)sketch(pen,proposal.plan,projector(proposal.plan),scale)
    pen.restore()
    if(reason||proposal||trace){
      const [a,b]=project(...p)
      pen.save()
      pen.beginPath()
      if(proposal?.old?.[5]){
        for(const q of proposal.old[5])pen.lineTo(...project(...q))
        pen.closePath()
      }else if(proposal){
        const r=settlementSizes[settlement]
        for(let i=0;i<48;i++){
          const t=i*Math.PI/24
          pen.lineTo(...project(p[0]+r*Math.cos(t),p[1]+r*Math.sin(t)))
        }
        pen.closePath()
      }else pen.arc(a,b,9,0,Math.PI*2)
      pen.lineWidth=3.5;pen.strokeStyle='#162939bb';pen.stroke()
      pen.lineWidth=2;pen.strokeStyle=reason?'#ff947c':'#93ffbf';pen.stroke()
      if(reason){
        pen.fillStyle='#ef524842';pen.fill()
        pen.beginPath()
        for(const sign of [-1,1]){pen.moveTo(a-5,b-sign*5);pen.lineTo(a+5,b+sign*5)}
        pen.strokeStyle='#fff';pen.stroke()
      }
      pen.restore()
      return
    }
  }
  if(snapped){
    const [x,y]=project(...p)
    pen.beginPath();pen.arc(x,y,8,0,2*Math.PI)
    pen.lineWidth=4;pen.strokeStyle='#182633';pen.stroke()
    pen.lineWidth=2;pen.strokeStyle='#ffcd78';pen.stroke()
    return
  }
  if(tool==='Erase'&&erasing==='Farmland'&&!mouse)return
  if(farming()&&drag?.plots){
    for(const f of drag.plots)sketch(pen,f,project,distance(project(...f.p),project(f.p[0]+1,f.p[1])))
    return
  }
  if(!p||tool==='Move')return
  pen.strokeStyle=tool==='Erase'?'#ff8463':mouse?'#afffc7':'#fff5ce'
  pen.fillStyle=tool==='Erase'?'#fe674950':tool==='Terrain'?(category==='Features'&&removeFeature?'#ff8463':surfaces[biome]?.tint??'#ff662a')+'99':'#fff4b941'
  pen.lineWidth=2;pen.shadowColor='#123a5599';pen.shadowBlur=3
  const isHex=tool==='Terrain'||tool==='Erase'&&erasing==='Terrain'
  const tiles=isHex?brush(...hex(...p),radius):[p]
  for(let t of tiles){
    if(tool==='Terrain'&&category==='Features'&&editCell(map,key(...t),biome,removeFeature).reason)continue
    pen.beginPath()
    const [x,z]=isHex?center(...t):t
    for(let j=0;j<36;j++){
      let a=Math.PI*(j/18-1/6)
      let r=isHex?Math.cos(Math.PI/6)/Math.cos((j%6-3)*Math.PI/18):
        tool==='Places'?settlementSizes[settlement]:tool==='Erase'?.55:strokeWeight()/2
      pen.lineTo(...project(x+r*Math.cos(a),z+r*Math.sin(a)))
    }
    pen.closePath();pen.fill();pen.stroke()
  }
}
function state(){
  $('undo').disabled=!edits.canUndo;$('redo').disabled=!edits.canRedo
  $('name').textContent=map.name
  if($('climateOpen'))$('climateOpen').title=map.climate?'Edit climate zones':'Set up optional climate zones'
  for(const button of document.querySelectorAll('[data-clear]')){
    button.disabled=!map.paths.some(p=>button.dataset.clear==='Both'||button.dataset.clear===p.type)
  }
}
function save(){
  state()
  const current=snapshot()
  try{
    localStorage.setItem(storeKey,current)
    $('saved').lastElementChild.textContent='Saved locally'
    try{sessionStorage.setItem(historyKey,edits.pack(current))}catch{}
  }catch{$('saved').lastElementChild.textContent='Unsaved';toast('Storage unavailable. Export a map file to save.')}
}
function commit(before){
  if(edits.commit(before,snapshot()))save()
}
function restore(w){
  map=w;land.rebuild(map);redraw(true);clear()
  if((tool==='Road'||moving())&&!drag)select(tool)
}
function historyStep(redo){
  if(drag||$('dialog').open)return
  const w=edits.step(redo,snapshot())
  if(!w)return
  restore(w);save();toast(redo?'Change redone.':'Change undone.')
}
function replace(w){const before=snapshot();restore(repaired(w));commit(before);reset()}
function appendPaths(paths){
  const next=mergePaths(map.paths,paths)
  if(!fits(next)){toast('Map path limit reached.');return false}
  if(next.length===map.paths.length&&next.every((p,i)=>p===map.paths[i])){
    toast(paths[0].type==='Road'?'Already part of this road.':'Already part of this river.')
    return false
  }
  map.paths=next
  return true
}
function clearLayer(kind){
  const label={Road:'roads',River:'rivers',Both:'roads and rivers'}[kind]
  const remaining=clearPaths(map.paths,kind)
  if(remaining.length===map.paths.length)return
  modal('Clear all '+label+'?', '<p>Terrain and settlements will stay in place. You can undo this in one step.</p><button type="button" id="cancelClear">Cancel</button>', 'Clear '+label,()=>{
    const before=snapshot()
    map.paths=remaining
    land.paths(map.paths);land.scenery();clear();redraw(true);commit(before)
    toast('Cleared '+label+'.')
  })
  $('cancelClear').onclick=()=>$('dialog').close()
}
let regionPaint=false,townPaint=false
let carveValley=true
let category='Land',settlement='Village',walls=false,placeMode='build',ruralKind='Farm'
let roadKind='dirt',routing=true,resurfacing=false
const scaleKey='hexgrove.paving.scale'
function readScale(){
  try{
    const n=Number(localStorage.getItem(scaleKey))
    if(n>=1&&n<=4)return n
  }catch{}
  return defaultScale
}
let pavingScale=readScale()
const roadWidths=Object.fromEntries(Object.entries(styles).map(([k,v])=>[k,v.width]))
const terrainName=id=>category==='Features'?({2:'Hill',3:'Mountain'})[id]??brushNames[id]:brushNames[id]
let spring=false,valley=true,tool='Terrain',removeFeature=false,biome=0,radius=0,erasing='Paths',widths={Road:styles.dirt.width,River:defaultRiver}
let segmentBrush=false
const segmentMode=()=>tool==='Terrain'&&category==='Features'&&segmentBrush&&biome!==22
function scopeButton(small){
  const hex='M12 1 21.5 6.5V17.5L12 23 2.5 17.5V6.5Z'
  const lines='M12 8V1M15.5 10 21.5 6.5M15.5 14 21.5 17.5M12 16V23M8.5 14 2.5 17.5M8.5 10 2.5 6.5'
  const core='M12 8 15.5 10V14L12 16 8.5 14V10Z'
  return '<button data-scope="'+(small?'segment':'hex')+'" aria-pressed="'+(small===segmentMode())+'"'+(small&&biome===22?' disabled':'')+'>'+
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">'+
    '<path d="'+hex+'" fill="currentColor" fill-opacity="'+(small?0:.4)+'"/>'+
    (small?'<path d="'+lines+'"/><path d="'+core+'" fill="currentColor"/>':'')+'</svg>'+
    (small?'Segment':'Whole hex')+'</button>'
}
const tools=['Terrain','Road','River','Places','Erase','Move']
const icons=['paintbrush','route','waves','house','eraser','hand']
const actions=['Drag to paint','Drag to draw a road','Drag to draw a river','Click to place or update','Drag to erase','Drag to pan']
const icon=s=>'<i data-lucide="'+s+'"></i>'
$('tools').innerHTML=tools.map((t,i)=>'<button title="'+t+' ('+(i+1)+')" aria-label="'+t+'" data-tool="'+t+'">'+icon(icons[i])+'<span>'+t+'</span></button>').join('')
const pressed=(b,yes)=>b.setAttribute('aria-pressed',yes)
function reflect(){
  for(const b of document.querySelectorAll('[data-biome]'))pressed(b,Number(b.dataset.biome)===biome)
}
function select(t){
  if(drag)return
  tool=t;clear()
  for(const b of $('tools').children)pressed(b,t===b.dataset.tool)
  $('palette').hidden=t==='Move';$('show').hidden=true
  if(t==='Move'&&mobile.matches)toast('Drag to rotate. Pan or pinch with two fingers.')
  $('heading').textContent=t==='Terrain'?'Biomes':t
  $('action').textContent=t==='River'&&spring?'Place a spring':t==='River'&&valley?'Drag to guide the river':t==='Road'&&routing?'Drag to guide the route':actions[tools.indexOf(t)]
  canvas.style.cursor=t==='Move'||moving()?'grab':'crosshair'
  if(t==='Road'&&resurfacing)$('action').textContent='Click an existing road to change its surface'
  if(moving())$('action').textContent='Drag a marked landmark'
  let content=''
  if(t==='Terrain'){
    content='<div class="river-mode categories">'+Object.keys(groups).map(g=>
      '<button data-group="'+g+'" aria-pressed="'+(g===category)+'">'+g+'</button>').join('')+'</div>'+
      (category==='Features'?'<div class="river-mode feature-mode">'+['Add','Remove'].map((verb,i)=>
        '<button data-feature="'+verb+'" aria-pressed="'+(!!i===removeFeature)+'">'+verb+'</button>').join('')+'</div>'+
        '<div role="group" aria-label="Feature brush" class="river-mode scope">'+scopeButton(false)+scopeButton(true)+'</div>':'')+
      '<div id="tiles">'+groups[category].map(i=>'<button data-biome="'+i+'">'+tile(i,category==='Features')+terrainName(i)+icon('check')+'</button>').join('')+
      '<button id="climateOpen"><svg class="tile" viewBox="0 0 100 76" aria-hidden="true"><defs><clipPath id="globe"><circle cx="50" cy="38" r="32"/></clipPath></defs><g clip-path="url(#globe)"><path fill="#4288bc" d="M15 4h70v70H15z"/><path fill="#93c46d" d="M22 19l20-8 13 17-12 7-13-3-6 10-8-5zm35 9 27-8 2 28-18 4-5 13-13-8-4-17z"/><path fill="#c2edff" d="M16 8h68v9Q51 24 16 17zM16 70h68V58Q51 51 16 58z"/><path fill="#15bc84" opacity=".7" d="M16 32Q51 39 84 32v10Q51 49 16 42z"/><path fill="none" stroke="#fff6cf" stroke-width="2.8" d="M15 36Q50 44 85 36"/></g></svg>Climate</button></div>'
    content+='<p class="reroll">'+({Coast:'Paint water to clear land or an island.',Land:'Paint whole hexes. Use Features for a single hill or peak.',Features:biome===22?'Volcanoes use whole hexes and form islands on water.':segmentMode()?'Click one of seven segments or drag across several.':'Choose Segment to paint part of a hex.'})[category]+'</p>'
    if(category==='Features')$('action').textContent=removeFeature?'Drag to remove features':'Drag to add features'
  }
  if(t==='Erase')content=['Paths','Places','Farmland','Terrain'].map(name=>'<button class="choice" aria-pressed="'+(erasing===name)+'">'+name+'</button>').join('')+'<p>'+(erasing==='Terrain'?'Replace painted terrain with water.':erasing==='Farmland'?'Erase one plot or a whole painted region. A red × marks a plot blocked by a later edit.':erasing==='Paths'?'Touch a road or river to remove the whole stroke.':'Touch a settlement to remove it.')+'</p>'
  if(t==='Places'){
    content='<div class="river-mode place-mode">'+Object.entries({build:'Towns',farms:'Farms',move:'Landmarks'}).map(([mode,label])=>
      '<button data-places="'+mode+'" aria-pressed="'+(placeMode===mode)+'">'+label+'</button>').join('')+'</div>'
    if(farming()){
      $('action').textContent=regionMode()?'Trace a region and release':'Click or drag to paint'
      content+='<div class="places farm-tools">'+ruralKinds.map(kind=>
        '<button data-rural="'+kind+'" aria-pressed="'+(kind===ruralKind)+'">'+ruralTile(kind)+'<span>'+kind+'</span></button>').join('')+'</div>'+
        (['Field','Orchard'].includes(ruralKind)?'<div class="river-mode farm-mode"><button data-fill="brush" aria-pressed="'+!regionPaint+'">Brush</button><button data-fill="region" aria-pressed="'+regionPaint+'">Region</button></div>':'')+
        (regionMode()?'<p>Trace an outline, drag diagonally for a rectangle or drag straight for a strip. Pause to preview. Release to plant.</p>':
        '<p>Click to place one or drag to paint several. Paths join nearby roads and towns.</p>')+
        (ruralKind==='Field'?'<p class="road-note">Farmhouses appear on level ground with room for a yard.</p>':'')
    }else if(moving()){
      const total=land.plan.landmarks.length
      content+='<p>'+(total?'Drag a gold marker to move a landmark onto open land. Moved landmarks appear in green.':'Draw a longer road or river across open land to generate landmarks.')+'</p>'+
        '<button class="choice" id="resetMoves" '+(Object.keys(map.moves??{}).length?'':'disabled')+'>Reset positions</button>'
    }else{
      $('action').textContent=townPaint?'Trace a settlement and release':'Click to place or drag a region'
      const subtitles={Village:'Cottages and a green',Town:'Market and town hall',City:'Districts and a keep'}
      content+='<div class="places">'+Object.keys(settlementSizes).map(type=>
      '<button data-place="'+type+'" aria-pressed="'+(type===settlement)+'">'+placeTile(type)+'<span>'+type+'<small>'+subtitles[type]+'</small></span></button>').join('')+'</div>'+
      '<div class="river-mode farm-mode"><button data-town-fill="single" aria-pressed="'+!townPaint+'">Single</button><button data-town-fill="region" aria-pressed="'+townPaint+'">Region</button></div>'+
      '<button id="valley" aria-pressed="'+carveValley+'" title="Level rugged ground for new settlements and expansions">Carve valley<span></span></button>'+
      '<button id="walls" aria-pressed="'+walls+'">City walls<span></span></button>'+
      (townPaint?'<p>Trace a boundary or drag a rectangle. Touch or overlap a settlement to expand it. Pause to preview.</p>':'<p>Click to place or update. Drag to build or expand a settlement. Click again for a new layout.</p>')+
      '<button id="populate">'+icon('house')+'Generate places</button><p class="road-note">Add up to 7 settlements on open land. The wall setting applies to generated cities.</p>'
    }
  }
  const route=t==='River'||t==='Road'
  if(t==='Road'){
    content='<div class="river-mode road-mode"><button data-mode="draw" aria-pressed="'+(!routing&&!resurfacing)+'">Draw</button><button data-mode="route" aria-pressed="'+routing+'">Route</button><button data-mode="replace" aria-pressed="'+resurfacing+'">Resurface</button></div>'+
      (resurfacing?'<p>Choose a surface and click an existing road. Its route and width stay the same.</p>':routing?'<p>Drag to guide the road. Routes seek low passes and use switchbacks on steep climbs.</p>':'<p>Draw a path to cut into slopes. Use Route for gentler climbs.</p>')+
      '<div class="road-types">'+['dirt','gravel','stone','snow','cart','trail'].map(k=>[k,styles[k]]).map(([k,s])=>
        '<button data-kind="'+k+'" aria-pressed="'+(k===roadKind)+'"><canvas width="180" height="56"></canvas>'+s.name+'</button>').join('')+'</div>'
  }
  if(t==='River'){
    content='<div class="river-mode"><button aria-pressed="'+(!spring&&!valley)+'">Draw</button><button aria-pressed="'+valley+'">Valley</button><button aria-pressed="'+spring+'">Spring</button></div>'+
      (spring?'<p>Tap high ground to start a river. Low basins fill and drain through their lowest bank.</p>':valley?'<p>Drag in either direction. Water follows low ground near your stroke.</p>':'<p>Draw in either direction. Trace a river to merge.</p>')+
      '<p>Tributaries widen the river. Flat coasts can form deltas.</p>'
  }
  const slider=route&&!(t==='Road'&&resurfacing)||t==='Terrain'&&!segmentMode()||t==='Erase'&&erasing==='Terrain'
  if(slider)content+='<div class="brush"><div class="row"><label for="size">'+(t==='River'?'Flow':route?'Width':'Brush size')+'</label><output id="sizeText"></output></div><input type="range" id="size" min="'+(t==='Road'?8:route?12:0)+'" max="'+(route?100:4)+'" value="'+(route?Math.round(widths[t]*100):radius)+'"></div>'
  if(t==='Road')content+='<div class="brush pavingScale"><div class="row"><label for="pavingScale">Paving size</label><output id="scaleValue"></output></div><input id="pavingScale" type="range" min="1" max="4" step=".1" title="Adjust surface detail on all roads in this browser"></div>'
  if(t==='Road'&&!resurfacing)content+='<button id="connect" class="choice">'+icon('route')+'Connect places</button>'+
    '<p class="road-note">'+(map.villages.length<2?'Place at least two places to connect them.':'New links use the selected road type and width.')+'</p><p class="road-note stops">Long routes attract inns and trading posts on open ground.</p>'
  if(route||t==='Erase'&&erasing==='Paths'){
    const kinds=route?[t]:['Road','River','Both']
    content+='<div class="clear-actions">'+kinds.map(k=>'<button data-clear="'+k+'">'+icon('eraser')+'Clear '+(k==='Both'?'both':k.toLowerCase()+'s')+'</button>').join('')+'</div>'
  }
  $('options').innerHTML=content
  state()
  if(t==='Road'){
    for(const el of document.querySelectorAll('[data-kind] canvas')){
      const ctx=el.getContext('2d'),kind=el.parentElement.dataset.kind
      ctx.setTransform(55,0,0,55,0,28)
      const samples=Array.from({length:36},(_,i)=>({x:i/10-.1,z:.21*Math.cos(i*.19-.25)}))
      drawRoads(ctx,{strokes:[{kind,width:styles[kind].width,samples}],junctions:[]})
    }
    if($('connect'))$('connect').disabled=map.villages.length<2
    const control=$('pavingScale')
    if(!kit.stone)control.closest('.brush').hidden=true
    control.value=pavingScale
    control.oninput=()=>{
      $('scaleValue').textContent=Number(control.value).toFixed(1)+'×'
      control.style.setProperty('--value',(Number(control.value)-1)*100/3+'%')
    }
    control.oninput()
    control.onchange=()=>{
      pavingScale=Number(control.value)
      land.setPavingScale(pavingScale)
      redraw(true)
      try{localStorage.setItem(scaleKey,String(pavingScale))}catch{}
    }
  }
  if(slider){
    const el=$('size')
    el.oninput=()=>{
      if(route)widths[t]=Number(el.value)/100;else radius=Number(el.value)
      if(t==='Road')roadWidths[roadKind]=widths.Road
      $('sizeText').textContent=t==='River'?Math.round((widths.River/.48)**2*100)+'%':route?Math.round(widths[t]/styles[roadKind].width*100)+'%':radius===0?'1 hex':(3*radius*(radius+1)+1)+' hexes'
      el.style.setProperty('--value',100*(el.value-el.min)/(el.max-el.min)+'%')
    }
    el.oninput()
  }
  reflect();decorate()
}
$('tools').onclick=e=>{const b=e.target.closest('button');if(b)select(b.dataset.tool)}
$('options').onclick=e=>{
  const b=e.target.closest('button')
  if(!b||drag)return
  if(b.id==='climateOpen'){openClimate();return}
  if(b.dataset.scope){segmentBrush=b.dataset.scope==='segment';select(tool);return}
  if(b.dataset.feature){removeFeature=b.dataset.feature==='Remove';select(tool);return}
  if(b.dataset.group){
    category=b.dataset.group
    if(!groups[category].includes(biome))biome=groups[category][0]
    select('Terrain');return
  }
  if(b.dataset.townFill){townPaint=b.dataset.townFill==='region';select('Places');return}
  if(b.dataset.fill){regionPaint=b.dataset.fill==='region';select('Places');return}
  if(b.dataset.rural){ruralKind=b.dataset.rural;select('Places');return}
  if(b.dataset.places){placeMode=b.dataset.places;select('Places');return}
  if(b.id==='resetMoves'){
    const before=snapshot()
    delete map.moves
    land.paths(map.paths);land.scenery();redraw(true);commit(before);select('Places')
    return
  }
  if(b.dataset.place){settlement=b.dataset.place;select('Places');return}
  if(b.id==='populate'){
    const sites=land.suggestSites(walls)
    if(!sites.length){toast('No open sites found. Paint more level land.');return}
    const before=snapshot()
    map.villages.push(...sites)
    land.paths(map.paths);land.scenery();redraw(true);commit(before)
    toast(sites.length+(sites.length===1?' settlement added.':' settlements added.'))
    return
  }
  if(b.id==='valley'){carveValley=!carveValley;pressed(b,carveValley);return}
  if(b.id==='walls'){walls=!walls;pressed(b,walls);return}
  if(b.dataset.clear){clearLayer(b.dataset.clear);return}
  if(b.dataset.mode){routing=b.dataset.mode==='route';resurfacing=b.dataset.mode==='replace';select('Road');return}
  if(b.dataset.kind){roadKind=b.dataset.kind;widths.Road=roadWidths[roadKind];select('Road');return}
  if(b.id==='connect'){
    const before=snapshot()
    const {added,complete,full}=connectVillages(map,land.roads(),roadKind,widths.Road)
    if(added.length){
      if(!appendPaths(added))return
      land.paths(map.paths);land.scenery();redraw(true);commit(before)
    }
    toast(full?'Map path limit reached.':!complete?'Some places have no land route.':added.length?
      added.length+(added.length===1?' road added.':' roads added.'):'Places are already connected.')
    return
  }
  if(b.closest('.river-mode')){spring=b.textContent==='Spring';valley=b.textContent==='Valley';select('River');return}
  if(b.dataset.biome){
    const old=biome
    biome=Number(b.dataset.biome)
    if(category==='Features'&&(old===22||biome===22))select(tool)
    else reflect()
  }
  if(b.classList.contains('choice')){erasing=b.textContent;select(tool)}
}
$('hide').onclick=()=>{$('palette').hidden=true;$('show').hidden=false}
$('show').onclick=()=>{$('palette').hidden=false;$('show').hidden=true}
$('focus').onclick=reset
$('compass').onclick=()=>{yaw=0;camera()}
$('grid').onclick=()=>{land.grid.value=1-land.grid.value;pressed($('grid'),!!land.grid.value);redraw()}
$('plus').onclick=()=>changeZoom(1.25)
$('minus').onclick=()=>changeZoom(.8)
$('undo').onclick=()=>historyStep(false)
$('redo').onclick=()=>historyStep(true)

let drag=null,space=false,touches=new Map(),gesture
const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
function segmentDistance(p,a,b){
  const x=b[0]-a[0],y=b[1]-a[1]
  const f=clamp(((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1))
  return distance(p,[a[0]+f*x,a[1]+f*y])
}
function planRoad(p,final=false){
  if(!drag.start){
    drag.start=land.network.snap(p)||p
    drag.samples=[drag.start]
    drag.path={type:'Road',kind:roadKind,width:widths.Road,points:drag.samples}
    if(routing)drag.path.routed=true
    else drag.path.linear=true
    return
  }
  if(!final)drag.samples.push(p)
  if(!routing){
    if(final)drag.path.points=drawnRoad(drag.samples,p,land.network.snap(p)||p)
    return
  }
  if(!final&&performance.now()-drag.previewAt<65)return
  const target=land.network.snap(p)||p
  // Snapped endpoints on the same road normally mean a retrace. Allow
  // a deliberately drawn detour that leaves and rejoins that same road.
  drag.reused=land.network.sameRoad(drag.start,target)&&
    drag.samples.every(v=>land.network.nearest(v,.45))
  const guide=drag.samples.slice()
  if(guide.length>1&&distance(guide.at(-1),p)<.065)guide.pop()
  guide.push(target)
  drag.path.points=drag.reused?[]:land.roads().guidedRoute(guide,roadKind)||[]
  drag.previewAt=performance.now()
}
function planValley(final=false){
  if(!final&&performance.now()-drag.previewAt<65)return
  drag.path.points=land.follow(drag.riverGuide)??[]
  drag.previewAt=performance.now()
}
function stroke(p){
  if(!p)return
  if(regionMode())return
  const prev=drag.last||p
  const spacing=segmentMode()?0:tool==='Road' ? (routing ? .065 : .012) : .09
  if(drag.last&&distance(p,prev)<spacing)return
  drag.last=p
  if(tool==='Terrain'||tool==='Erase'&&erasing==='Terrain'){
    const small=segmentMode(),seen=drag.stamps??=new Set()
    const changes=[],id=tool==='Erase'?7:biome,n=Math.max(1,Math.ceil(distance(prev,p)*(small?28:2.5)))
    for(let i=1;i<=n;i++){
      const point=[prev[0]+(p[0]-prev[0])*i/n,prev[1]+(p[1]-prev[1])*i/n]
      const [q,r]=hex(...point)
      for(const [a,b] of brush(q,r,small?0:radius)){
        const k=key(a,b),index=small?segmentIndex(point,q,r):undefined
        const stamp=small?k+':'+index:k
        if(seen.has(stamp))continue
        seen.add(stamp)
        // Explicit water over a derived island keeps it submerged on reload.
        const submerge=id===7&&land.hasIslet(a,b)
        const edit=editCell(map,k,id,removeFeature,tool==='Terrain'?category:'Coast',index)
        if(edit.reason)continue
        if(id===22&&!removeFeature&&!edit.same)edit.f.erupted=Date.now()
        if(!paintCell(map,k,edit,submerge)){
          if(!small&&tool==='Terrain'&&radius===0&&!drag.firstCell)drag.repeat=[a,b]
          drag.firstCell=true
          continue
        }
        drag.firstCell=true
        changes.push([a,b])
      }
    }
    if(!changes.length)return
    land.ground(map,changes)
    if(!small)map.villages=map.villages.filter(v=>v[5]||!changes.some(c=>distance(center(...c),v)<2.7)||land.elevation(v[0],v[1])>.18)
    if((!small||drag.moved)&&performance.now()-drag.lastUpdate>180){land.scenery();drag.lastUpdate=performance.now()}
  }else if(tool==='Road'){
    if(resurfacing){
      if(!('targetRoad' in drag))drag.targetRoad=roadAt(p)
      return
    }
    planRoad(p)
    return
  }else if(tool==='River'){
    if(spring){
      if(drag.placed)return
      drag.placed=true
      const points=land.trace(p)
      if(!points){toast('Choose a spring on higher ground away from water.');return}
      drag.path={type:tool,width:widths.River,linear:true,points}
      return
    }
    if(valley){
      drag.path??={type:tool,width:widths.River,linear:true,points:[]}
      drag.riverGuide??=[]
      drag.riverGuide.push(p)
      planValley()
      return
    }
    if(!drag.path)drag.path={type:tool,width:widths[tool],points:[]}
    drag.path.points.push(p)
    return // Preview on the overlay until release.
  }else if(farming()){
    const step=farmSpacing[ruralKind]
    const start=drag.stamp??p
    const len=distance(start,p)
    if(drag.stamp&&len<step)return
    const n=drag.stamp?Math.floor(len/step):1
    for(let i=1;i<=n;i++){
      const t=len?i*step/len:1
      const q=[start[0]+(p[0]-start[0])*t,start[1]+(p[1]-start[1])*t]
      drag.stamp=q
      const plot=proposeFarm(q)
      if(plot.reason){
        if(!drag.moved)toast(plot.reason+'.')
        continue
      }
      ;(drag.plots??=[]).push(plot)
    }
    return
  }else if(tool==='Places'){
    if(drag.placed)return
    drag.placed=true
    const {old,site,repeat,reason}=placement(map,land,p,settlement,walls,carveValley)
    if(reason){toast(reason+'.');return}
    if(old)map.villages[map.villages.indexOf(old)]=site
    else map.villages.push(site)
    if(old)toast(repeat?settlement+' regenerated.':settlement+' updated'+(walls?' with walls.':'.'))
  }else if(tool==='Erase'){
    if(erasing==='Farmland'){
      const f=ruralHit(p)
      if(!f)return
      map.rural=map.rural.filter(item=>item!==f.item)
      if(!map.rural.length)delete map.rural
      land.paths(map.paths);land.scenery()
    }else if(erasing==='Paths'){
      const count=map.paths.length
      const hits=pathHits(p)
      map.paths=map.paths.filter(s=>!hits.has(s))
      if(count===map.paths.length)return
      land.paths(map.paths)
    }else{
      const count=map.villages.length
      map.villages=map.villages.filter(v=>v[5]?!intersectsSite([prev,p],v,.04):segmentDistance(v,prev,p)>radiusOf(v))
      if(count!==map.villages.length){land.paths(map.paths);land.scenery()}
    }
  }
  redraw(tool==='Terrain'||tool==='Places'||tool==='Erase')
}
function finish(cancel=false){
  if(!drag)return
  clearTimeout(drag.previewTimer)
  if(drag.before){
    if(cancel){
      if(snapshot()!==drag.before)restore(JSON.parse(drag.before))
    }else{
      if(drag.plots?.length)(map.rural??=[]).push(...drag.plots.map(plot=>plot.item))
      if(regionMode()&&drag.samples){
        const item=regionItem()
        const sample=drag.preview??(item?regionSample(item):{reason:'Drag around a larger area'})
        if(sample.reason)toast(sample.reason+'.')
        else if(sample.site){
          applyTown(map,sample)
          toast(regionLabel(sample))
        }else{
          ;(map.rural??=[]).push(sample.item)
          toast('Planted '+regionLabel(sample)+'.')
        }
      }
      if(drag.repeat&&!drag.moved&&snapshot()===drag.before){
        reroll(map,key(...drag.repeat))
        const f=map.features?.[key(...drag.repeat)]
        if(f?.volcano)f.erupted=Date.now()
        land.ground(map,[drag.repeat])
      }
      if(drag.marker&&drag.moved){
        const p=drag.destination,id=drag.marker.id
        if(land.movable(p,id)){
          if(distance(p,drag.marker.home)<.05){if(map.moves)delete map.moves[id]}
          else (map.moves??={})[id]=p
        }else toast('Choose open land away from routes and buildings.')
      }
      if('targetRoad' in drag){
        if(!drag.targetRoad)toast('Click a road to change its surface.')
        else if(resurface(map.paths,drag.targetRoad,roadKind))toast('Applied '+styles[roadKind].name+'.')
        else toast('Road already uses this surface.')
      }
      if(drag.path){
        if(drag.start)planRoad(drag.last,true)
        if(drag.riverGuide)planValley(true)
        if(drag.reused)toast('Already part of this road.')
        else if(drag.riverGuide?.length>1&&drag.path.points.length<2)toast('No valley connects these points. Try another outlet or use Draw.')
        else if(drag.path.points.length<2)toast(drag.start&&routing?'Drag between two points on connected land.':'Drag to draw a '+tool.toLowerCase()+'.')
        else appendPaths([drag.path])
      }
      if(snapshot()!==drag.before){
        if(drag.path||drag.targetRoad||drag.surface||tool==='Places'||(tool==='Erase'&&erasing==='Places'))land.paths(map.paths)
        land.scenery()
        redraw(true)
        commit(drag.before)
      }
    }
  }
  const refresh=moving()&&drag.marker
  drag=null;clear();canvas.style.cursor=tool==='Move'||moving()?'grab':'crosshair'
  if(refresh)select('Places')
}
const xy=e=>[e.clientX,e.clientY-canvas.getBoundingClientRect().top]
function pinch(){
  const [a,b]=touches.values()
  return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,d:distance(a,b),a:Math.atan2(b[1]-a[1],b[0]-a[0])}
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onpointerdown=e=>{
  if(!$('files').hidden||!$('exports').hidden)return
  document.activeElement.blur()
  canvas.setPointerCapture(e.pointerId)
  let [x,y]=xy(e)
  if(e.pointerType==='touch'){
    touches.set(e.pointerId,[x,y])
    if(touches.size>1){finish(true);gesture=pinch();return}
  }
  if(drag)return
  let mode=e.button===2||e.altKey?'orbit':space||e.button===1||e.shiftKey?'pan':tool==='Move'?(e.pointerType==='touch'?'orbit':'pan'):'edit'
  drag={x,y,down:[x,y],id:e.pointerId,mode,lastUpdate:-200}
  if(mode==='edit'){
    clear()
    drag.before=snapshot()
    if(moving()){
      drag.marker=pickMarker([x,y])
      if(!drag.marker){drag.mode='pan';delete drag.before}
      canvas.style.cursor='grabbing';markers([x,y]);return
    }
    // Keep the pointer-down sample even when the hit is a valid plot.
    // A drag can take over until release without undoing a first stamp.
    if(regionMode()||towns()){
      drag.samples=[[x,y]]
      if(regionMode())drawRegion()
      else hover(x,y)
      return
    }
    if(e.pointerType==='touch'&&(tool==='Places'||tool==='River'&&spring||tool==='Terrain')){
      drag.positioning=true
      hover(x,y)
      return
    }
    // Sample against a stable surface for the whole stroke. A raised mountain
    // must not intercept the next pick while the pointer crosses its ridge.
    if(tool==='Terrain'||tool==='Erase'&&erasing==='Terrain')drag.surface=land.snapshot()
    const point=hit(x,y)
    if(!point)toast('Outside the map. Pan or reset the view.')
    else{stroke(point);cursor(point)}
  }else{canvas.style.cursor='grabbing';clear()}
}
canvas.onpointermove=e=>{
  const [x,y]=xy(e)
  if(touches.has(e.pointerId))touches.set(e.pointerId,[x,y])
  if(touches.size>1){
    const now=pinch()
    yaw+=now.a-gesture.a
    changeZoom(now.d/Math.max(gesture.d,1));pan(now.x-gesture.x,now.y-gesture.y)
    gesture=now;return
  }
  if(!drag){
    if(moving()){markers([x,y]);canvas.style.cursor=pickMarker([x,y])?'grab':'default'}
    else if(e.pointerType!=='touch'){
      if(pendingHover)cancelAnimationFrame(pendingHover)
      pendingHover=requestAnimationFrame(()=>{pendingHover=null;hover(x,y)})
    }
    return
  }
  if(drag.id!==e.pointerId)return
  if(distance(drag.down,[x,y])>5)drag.moved=true
  if(drag.mode==='edit'&&tool==='Places'&&drag.samples){
    if(drag.moved)drag.autoRegion=true
    for(const sample of e.getCoalescedEvents?.()??[])tracePointer(...xy(sample))
    tracePointer(x,y)
    if(regionMode()){clear();drawRegion()}
    return
  }
  if(drag.positioning){
    if((tool!=='Terrain'&&!farming())||!drag.moved){hover(x,y);return}
    drag.positioning=false
    if(tool==='Terrain')drag.surface=land.snapshot()
    stroke(hit(...drag.down))
  }
  if(drag.marker){markers([x,y],hit(x,y));return}
  if(drag.mode==='edit'){
    // Browsers may batch several pen or touch samples into one move.
    if((tool==='Road'&&!routing||farming())&&e.getCoalescedEvents){
      for(const event of e.getCoalescedEvents())stroke(hit(...xy(event)))
    }
    const point=hit(x,y)
    stroke(point);cursor(point)
  }
  else if(drag.mode==='orbit')rotate(x-drag.x,y-drag.y)
  else pan(x-drag.x,y-drag.y)
  drag.x=x;drag.y=y
}
canvas.onpointerup=e=>{
  touches.delete(e.pointerId)
  if(drag?.id!==e.pointerId)return
  if(drag.mode==='edit'&&tool==='Places'&&drag.samples){
    const end=xy(e)
    if(distance(drag.down,end)>5)drag.autoRegion=true
    tracePointer(...end)
    if(!regionMode())stroke(hit(...drag.down))
    finish()
    return
  }
  if(farming()&&drag.mode==='edit'&&distance(drag.down,xy(e))>5){
    drag.moved=true
    if(drag.positioning){drag.positioning=false;stroke(hit(...drag.down))}
  }
  if(drag.positioning){
    const p=hit(...xy(e))
    if(!p){finish(true);return}
    if(tool==='Terrain')drag.surface=land.snapshot()
    stroke(p)
  }
  if((farming()||segmentMode())&&drag.mode==='edit'&&drag.moved&&!drag.positioning)stroke(hit(...xy(e)))
  if(drag.marker)drag.destination=hit(...xy(e))
  if(drag.path?.type==='River'&&!spring){
    const p=hit(...xy(e))
    if(p&&distance(p,drag.last)>.01)(drag.riverGuide??drag.path.points).push(p)
  }
  if(drag.start){
    const p=hit(...xy(e))
    if(!p){finish(true);return}
    drag.last=p
  }
  finish()
}
canvas.onpointercancel=e=>{touches.delete(e.pointerId);if(drag?.id===e.pointerId)finish(true)}
canvas.onpointerleave=clear
canvas.onwheel=e=>{e.preventDefault();if(drag)return;const [x,y]=xy(e),p=hit(x,y);changeZoom(Math.exp(-clamp(e.deltaY,-220,220)*.0016));const after=hit(x,y);if(p&&after){target.x=clamp(target.x+p[0]-after[0],-28,28);target.z=clamp(target.z+p[1]-after[1],-28,28);camera()}}
canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)finish(!!drag.positioning||!!drag.samples&&tool==='Places')}
window.onblur=()=>{space=false;touches.clear();finish(!!drag?.marker||!!drag?.positioning||!!drag?.samples&&tool==='Places');clear()}
window.onkeyup=e=>{if(e.code==='Space')space=false}
window.onkeydown=e=>{
  if($('dialog').open)return
  if(e.key==='Escape'){finish(true);clear();menus();return}
  if(drag)return
  if(e.ctrlKey||e.metaKey){
    if(e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
    if(e.key.toLowerCase()==='y'){e.preventDefault();$('redo').click()}
    return
  }
  if(e.code==='Space'&&!e.target.matches('button:focus-visible')){space=true;e.preventDefault()}
  if(e.key==='g')$('grid').click()
  if(e.key==='f')reset()
  if(/^[1-6]$/.test(e.key))select(tools[e.key-1])
  if(e.target.type==='range')return
  if(e.key==='ArrowLeft')rotate(12,0)
  if(e.key==='ArrowRight')rotate(-12,0)
  if(e.key==='ArrowDown')rotate(0,-10)
  if(e.key==='ArrowUp')rotate(0,10)
}
$('scale').textContent=hexMiles+' mi / hex'
window.onresize=resize
resize();land.setPavingScale(pavingScale);land.rebuild(map);redraw(true);select(tool);state()
window.addEventListener('storage',e=>{
  if(e.key!==scaleKey)return
  pavingScale=readScale()
  land.setPavingScale(pavingScale)
  redraw(true)
  if(tool==='Road'||tool==='Places')select(tool)
})
// Map editing and local recovery still work while the model pack loads.
if(new URLSearchParams(location.search).get('models')==='1')loadModels().then(data=>{land.setModels(data);redraw(true)}).catch(error=>{
  console.warn(error)
  toast('Detailed scenery unavailable. Reload to try again.')
})

function menus(id){
  for(const name of ['files','exports']){
    const m=$(name)
    m.hidden=name!==id||!m.hidden
    m.previousElementSibling.setAttribute('aria-expanded',!m.hidden)
  }
}
document.addEventListener('click',e=>{
  const toggle=e.target.closest('#file,#export')
  menus(toggle?.id==='file'?'files':toggle?'exports':null)
})
$('close').onclick=()=>$('dialog').close()
function modal(title,html,action,ok){
  $('dialog').querySelector('h2').textContent=title
  $('content').innerHTML=html;$('accept').textContent=action
  $('form').onsubmit=e=>{e.preventDefault();if(ok?.()!==false)$('dialog').close()}
  $('dialog').showModal()
}
const nameField='<label>Map name<input id="mapName" required maxlength="50" pattern=".*\\S.*" autofocus></label>'
$('rename').onclick=()=>{
  modal('Rename map',nameField,'Save',()=>{const prev=snapshot();map.name=$('mapName').value.trim();commit(prev)})
  $('mapName').value=map.name;$('mapName').select()
}
function openClimate(){
  modal('Map settings',climatePanel(map.climate),'Apply climate',()=>{
    const before=snapshot(),climate=readClimate()
    if(climate)map.climate=climate
    else delete map.climate
    if(before!==snapshot()){restore(map);commit(before)}
  })
  bindClimate(()=>map)
}
$('mapSettings').onclick=openClimate
const replaceHint='<p>This replaces the current map in this browser. Export a map file first to keep a separate copy.</p>'
$('new').onclick=()=>{
  const seed=Math.floor(Math.random()*1000000)
  let next=generate(seed,'blank')
  modal('New map',nameField+'<label>Starting terrain<select id="kind"><option value="blank">Open water</option><option value="island">Random island</option><option value="archipelago">Archipelago</option></select></label><details><summary>Climate zones (optional)</summary>'+climatePanel()+'</details>'+replaceHint,'Create map',()=>{
    const c=readClimate()
    if(c)next.climate=c
    if($('kind').value!=='blank')land.seedRivers(next)
    next.name=$('mapName').value.trim();replace(next);select('Terrain')
  })
  const update=bindClimate(()=>next)
  $('kind').onchange=()=>{next=generate(seed,$('kind').value);update()}
  $('mapName').value='Untitled map';$('mapName').select()
}
$('restore').onclick=()=>modal('Load Emerald Reach?',replaceHint,'Load example',()=>replace(generate()))
$('import').onclick=()=>$('upload').click()
$('upload').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
    if(file.size>6000000)throw Error()
    const data=validate(JSON.parse(await file.text()))
    modal('Open map?',replaceHint,'Open map',()=>replace(data))
    $('dialog').querySelector('h2').textContent='Open “'+data.name+'”?'
  }catch{toast('Choose a valid Hexgrove map file.')}
}
function download(blob,ext){
  if(!blob){toast('Could not export map.');return}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=(map.name.replace(/[^a-z0-9 _-]/gi,'').trim()||'Hexgrove')+ext
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
$('json').onclick=()=>download(new Blob([snapshot()],{type:'application/json'}),'.json')
$('png').onclick=()=>{
  const old=land.grid.value
  land.grid.value=0;render()
  canvas.toBlob(blob=>download(blob,'.png'))
  land.grid.value=old;redraw()
}
$('help').onclick=()=>modal('Editor controls',`
<p>Neighboring hex centers are 60 miles apart. Towns, routes and trees use enlarged map symbols. Zoom in for streets, arched gates, piers and boats.</p>
<p>Hover to preview a brush. A check marks a valid spot. A cross explains why a feature won’t fit. On touchscreens, tap to place a settlement or drag to paint its region. Hold and slide to position a spring.</p>
<p>In Features, choose Segment to divide each hex into seven equal parts. Click or drag to paint forests, hills, mountains or desert oases. Choose Remove and the same feature to clear a segment. Use Whole hex to cover a larger area or place a volcano.</p>
<p>Drag to paint. With the one-hex brush, click the same biome again to regenerate just that hex. Use Land → Hills or Mountains for whole hexes. Features → Hill or Mountain adds a smaller rise over the existing terrain. Forests follow slopes. Hills and mountains replace each other. Paint neighboring mountains to form a ridge. Foothills and valleys adjust automatically as you paint or erase. Paint a volcano on water to form an island. Volcanoes grow taller on hills and mountains. Lava follows slopes downhill. It steams and cools into basalt at rivers and builds a narrow shelf along the shoreline over 18 seconds. Remove a volcano to reveal the original terrain. Desert rivers green low banks and spread at bends. Open Climate or Map settings to position the equator and either arctic zone. Disable a zone to restore the underlying terrain. Hills and mountains form rocky shores and cliffs where they meet water. Small islands sometimes form near the shore. Use Coast → Tiny island to add one or paint Water over an island to clear it.</p>
<p>In Places → Towns, click to place a settlement or use Region to trace its boundary. Pause to preview and release to build. Drag a straight line for a strip or a diagonal for a rectangle. Touch or overlap a settlement to expand it. Joined settlements keep the largest type and any existing walls around the new perimeter. Undo restores the original layouts. Carve valley levels rugged ground for clicks and painted regions. Switch it off to build only on natural ground. Existing valleys stay level during expansion. Erasing a settlement restores the slope. The streets follow usable ground and join existing roads. Click inside a region in Single mode to update its buildings or walls without changing its outline. Choose its size and wall setting, then click the settlement to apply. Repeat with the same settings to regenerate only its layout. Generate places looks for gentle slopes near roads and water. Streets join nearby roads. Walls follow the outer blocks and gate arches span the entrances. Only settlements beside the water add docks and boats. Farm tracks branch from streets and nearby roads. Fields, orchards, barns and windmills grow on gentle slopes outside the walls. Choose Landmarks and drag a marker to move a generated inn, market, camp or other stop. Reset positions returns them to their original sites.</p>
<p>Choose Places → Farms to paint a farmstead, a crop field, an orchard or a windmill. Use Brush to paint a row. For fields and orchards, choose Region and drag around the land to fill. Pause to preview or press Esc to cancel. Release to close the outline. Neighboring plots share boundaries. Level fields can get a farmhouse and yard. Nearby roads and town streets attract connecting paths. Painting a road later can add a connection. Fields follow bends in roads, riverbanks and forest edges. Paths enter through gates in hedgerows, fences and low stone walls. Erase → Farmland removes the entire painted region or a single brush plot.</p>
<p>In Road, choose a surface and drag from start to finish. Draw follows your stroke. Route keeps your bends and looks for passes through ridges. On steep slopes, it uses switchbacks. Footpaths tolerate steeper climbs than paved roads. Both modes cut roadbeds into slopes. Resurface changes an existing road without moving it. Paving size changes surface detail on all roads in this browser. Cobblestone picks up snow on snowfields and high peaks. Choose Snow cobble for a snowy path at any elevation.</p>
<p>A gold ring marks where a road will join another. Cross a road to make a junction or a river to add a bridge. Connect places adds links on the same landmass. Undo removes the batch.</p>
<p>In River, drag with Valley to guide water along low ground between mountains. Use Spring to trace downhill from a single point. Rivers fill low basins and flow over the lowest bank toward the sea. Erase the last feeder to drain a generated pond or lake. Use Draw to set your own course across a divide. Flow sets the new stream’s contribution. Draw tributaries into existing rivers to widen them downstream.</p>
<p>Retrace a road or river to reuse it. Erase lets you clear roads, rivers or both. Use Undo and Redo in the header to reverse or restore a change.</p>
<dl>
<dt>Rotate and tilt</dt><dd>Right drag or arrow keys</dd>
<dt>Pan</dt><dd>Space + drag</dd>
<dt>Zoom</dt><dd>Scroll</dd>
<dt>Select tool</dt><dd>1 through 6</dd>
<dt>Toggle grid</dt><dd>G</dd>
<dt>Reset view</dt><dd>F</dd>
<dt>Cancel stroke</dt><dd>Esc</dd>
<dt>Undo / redo</dt><dd>Ctrl or ⌘ + Z / Shift Z</dd>
</dl>
<p>On touchscreens, use two fingers to pan, pinch and twist. Select Move and drag with one finger to rotate and tilt.</p>
<p>Your latest map saves in this browser. Open the map name menu to start a new map or load a file. Export JSON to keep editable copies or PNG for a grid-free image.</p>
`,'Done')
