import {loadModels} from './models.js'
import {groups,settlementSizes,radiusOf,defaultRiver} from './biomes.js'
import * as T from './lib/three.module.min.js'
import {biomes,generate,key,hex,brush,center,clamp,validate} from './world.js'
import {terrain} from './terrain.js'
import {styles,connectVillages,drawRoads,drawnRoad} from './roads.js'
import {editHistory} from './history.js'
import {mergePaths,clearPaths} from './strokes.js'
import {tile,placeTile} from './tiles.js'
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
function render(){
  queued=false
  renderer.render(scene,cam)
}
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
function changeZoom(k){zoom=clamp(zoom*k,.43,5);camera()}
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
function clear(){pen.clearRect(0,0,W,H)}
function project(x,z){
  const v=new T.Vector3(x,land.elevation(x,z)+.025,z).project(cam)
  return [(1+v.x)*W/2,(1-v.y)*H/2]
}
function cursor(p){
  clear()
  pen.shadowBlur=0
  let snapped
  if(tool==='Road'&&p){
    snapped=land.network.snap(p)
    if(snapped)p=snapped
  }
  if(drag?.path?.points.length>1){
    const [x,z]=drag.last
    const a=project(x,z),b=project(x+widths[tool],z)
    pen.lineWidth=distance(a,b)*(tool==='River' ? .48 : 1)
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
  if(snapped){
    const [x,y]=project(...p)
    pen.beginPath();pen.arc(x,y,8,0,2*Math.PI)
    pen.lineWidth=4;pen.strokeStyle='#182633';pen.stroke()
    pen.lineWidth=2;pen.strokeStyle='#ffcd78';pen.stroke()
    return
  }
  if(!p||tool==='Move')return
  pen.strokeStyle=tool==='Erase'?'#ff8463':'#fff5ce'
  pen.fillStyle=tool==='Erase'?'#fe674950':'#fff4b941'
  pen.lineWidth=2;pen.shadowColor='#123a5599';pen.shadowBlur=3
  const isHex=tool==='Terrain'||tool==='Erase'&&erasing==='Terrain'
  const tiles=isHex?brush(...hex(...p),radius):[p]
  for(let t of tiles){
    pen.beginPath()
    const [x,z]=isHex?center(...t):t
    for(let j=0;j<36;j++){
      let a=Math.PI*(j/18-1/6)
      let r=isHex?Math.cos(Math.PI/6)/Math.cos((j%6-3)*Math.PI/18):
        tool==='Places'?settlementSizes[settlement]:tool==='Erase'?.55:widths[tool]/2
      pen.lineTo(...project(x+r*Math.cos(a),z+r*Math.sin(a)))
    }
    pen.closePath();pen.fill();pen.stroke()
  }
}
function state(){
  $('undo').disabled=!edits.canUndo;$('redo').disabled=!edits.canRedo
  $('name').textContent=map.name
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
  if(tool==='Road'&&!drag)select(tool)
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
let category='Land',settlement='Village',walls=false
let roadKind='dirt',routing=false
const roadWidths=Object.fromEntries(Object.entries(styles).map(([k,v])=>[k,v.width]))
let spring=false,tool='Terrain',biome=1,radius=0,erasing='Paths',widths={Road:styles.dirt.width,River:defaultRiver}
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
  $('action').textContent=t==='River'&&spring?'Place a spring':t==='Road'&&routing?'Drag to guide the route':actions[tools.indexOf(t)]
  canvas.style.cursor=t==='Move'?'grab':'crosshair'
  let content=''
  if(t==='Terrain'){
    content='<div class="river-mode categories">'+Object.keys(groups).map(g=>
      '<button data-group="'+g+'" aria-pressed="'+(g===category)+'">'+g+'</button>').join('')+'</div>'+
      '<div id="tiles">'+groups[category].map(i=>'<button data-biome="'+i+'">'+tile(i)+biomes[i]+icon('check')+'</button>').join('')+'</div>'
  }
  if(t==='Terrain'&&category==='Coast')content+='<p>Hills and mountains form rocky shores and cliffs. Headlands can create island chains.</p>'
  if(t==='Erase')content=['Paths','Places','Terrain'].map(name=>'<button class="choice" aria-pressed="'+(erasing===name)+'">'+name+'</button>').join('')+'<p>'+(erasing==='Terrain'?'Replace painted terrain with water.':erasing==='Paths'?'Touch a road or river to remove the whole stroke.':'Touch a settlement to remove it.')+'</p>'
  if(t==='Places'){
    const subtitles={Village:'Cottages and a green',Town:'Market and town hall',City:'Districts and a keep'}
    content='<div class="places">'+Object.keys(settlementSizes).map(type=>
      '<button data-place="'+type+'" aria-pressed="'+(type===settlement)+'">'+placeTile(type)+'<span>'+type+'<small>'+subtitles[type]+'</small></span></button>').join('')+'</div>'+
      '<button id="walls" aria-pressed="'+walls+'">City walls<span></span></button>'+
      '<p>Click dry land to build. Click an existing settlement to apply this size and wall setting.</p>'+
      '<button id="populate">'+icon('house')+'Generate places</button><p class="road-note">Add up to 7 settlements on open land. The wall setting applies to generated cities.</p>'
  }
  const route=t==='River'||t==='Road'
  if(t==='Road'){
    content='<div class="river-mode road-mode"><button data-mode="draw" aria-pressed="'+!routing+'">Draw</button><button data-mode="route" aria-pressed="'+routing+'">Route</button></div>'+
      (routing?'<p>Drag to guide the road. It follows the terrain between bends.</p>':'<p>Draw freehand. Trace a road to merge.</p>')+
      '<div class="road-types">'+Object.entries(styles).map(([k,s])=>
        '<button data-kind="'+k+'" aria-pressed="'+(k===roadKind)+'"><canvas width="180" height="56"></canvas>'+s.name+'</button>').join('')+'</div>'
  }
  if(t==='River'){
    content='<div class="river-mode"><button aria-pressed="'+!spring+'">Draw</button><button aria-pressed="'+spring+'">Spring</button></div>'+
      (spring?'<p>Tap high ground to trace a stream to a river, lake or coast.</p>':'<p>Draw in either direction. Trace a river to merge.</p>')+
      '<p>Tributaries widen the river. Flat coasts can form deltas.</p>'
  }
  const slider=route||t==='Terrain'||t==='Erase'&&erasing==='Terrain'
  if(slider)content+='<div class="brush"><div class="row"><label for="size">'+(t==='River'?'Flow':route?'Width':'Brush size')+'</label><output id="sizeText"></output></div><input type="range" id="size" min="'+(t==='Road'?8:route?12:0)+'" max="'+(route?100:4)+'" value="'+(route?Math.round(widths[t]*100):radius)+'"></div>'
  if(t==='Road')content+='<button id="connect" class="choice">'+icon('route')+'Connect places</button>'+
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
    $('connect').disabled=map.villages.length<2
  }
  if(slider){
    const el=$('size')
    el.oninput=()=>{
      if(route)widths[t]=Number(el.value)/100;else radius=Number(el.value)
      if(t==='Road')roadWidths[roadKind]=widths.Road
      $('sizeText').textContent=t==='River'?Math.round((widths.River/.48)**2*100)+'%':route?widths[t].toFixed(2)+' units':radius===0?'1 hex':(3*radius*(radius+1)+1)+' hexes'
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
  if(b.dataset.group){
    category=b.dataset.group
    if(!groups[category].includes(biome))biome=groups[category][0]
    select('Terrain');return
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
  if(b.id==='walls'){walls=!walls;pressed(b,walls);return}
  if(b.dataset.clear){clearLayer(b.dataset.clear);return}
  if(b.dataset.mode){routing=b.dataset.mode==='route';select('Road');return}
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
  if(b.closest('.river-mode')){spring=b.textContent==='Spring';select('River');return}
  if(b.dataset.biome){biome=Number(b.dataset.biome);reflect()}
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
function stroke(p){
  if(!p)return
  const prev=drag.last||p
  const spacing=tool==='Road' ? (routing ? .065 : .012) : .09
  if(drag.last&&distance(p,prev)<spacing)return
  drag.last=p
  if(tool==='Terrain'||tool==='Erase'&&erasing==='Terrain'){
    const changes=[],id=tool==='Erase'?7:biome,n=Math.max(1,Math.ceil(distance(prev,p)*2.5))
    for(let i=1;i<=n;i++){
      const [q,r]=hex(prev[0]+(p[0]-prev[0])*i/n,prev[1]+(p[1]-prev[1])*i/n)
      for(const [a,b] of brush(q,r,radius)){
        let k=key(a,b)
        // Explicit water over a derived island keeps it submerged on reload.
        const submerge=id===7&&land.hasIslet(a,b)
        if((map.cells[k]??7)===id&&!submerge)continue
        if(id===7&&!submerge)delete map.cells[k];else map.cells[k]=id
        changes.push([a,b])
      }
    }
    if(!changes.length)return
    land.ground(map,changes)
    map.villages=map.villages.filter(([x,z])=>!changes.some(c=>distance(center(...c),[x,z])<2.7)||land.elevation(x,z)>.18)
    if(performance.now()-drag.lastUpdate>180){land.scenery();drag.lastUpdate=performance.now()}
  }else if(tool==='Road'){
    planRoad(p)
    return
  }else if(tool==='River'){
    if(spring){
      if(drag.placed)return
      drag.placed=true
      const points=land.trace(p)
      if(!points){toast('Choose a spring on higher ground away from water.');return}
      drag.path={type:tool,width:widths.River,points}
      return
    }
    if(!drag.path)drag.path={type:tool,width:widths[tool],points:[]}
    drag.path.points.push(p)
    return // Preview on the overlay until release.
  }else if(tool==='Places'){
    if(drag.placed)return
    drag.placed=true
    const old=map.villages.find(v=>distance(v,p)<radiusOf(v))
    const center=old?old.slice(0,2):p
    const r=settlementSizes[settlement]
    if(!old&&map.villages.length>=800){toast('Settlement limit reached.');return}
    if(Math.max(...center.map(Math.abs))>Math.min(30,31.65-r)||land.elevation(...center)<.2||
      map.villages.some(v=>v!==old&&distance(v,center)<radiusOf(v)+r+.08)){
      toast('Choose open, dry land with room for this '+settlement.toLowerCase()+'.');return
    }
    const site=[...center,settlement,walls]
    if(!land.canBuild(site)){
      toast('Too little level ground. Try a smaller settlement or a flatter site.');return
    }
    if(old)map.villages[map.villages.indexOf(old)]=site
    else map.villages.push(site)
    if(old)toast(settlement+' updated'+(walls?' with walls.':'.'))
  }else if(tool==='Erase'){
    if(erasing==='Paths'){
      const count=map.paths.length
      const hits=new Set()
      for(const c of land.channels)if(c.samples.some((v,i)=>i&&segmentDistance(p,[c.samples[i-1].x,c.samples[i-1].z],[v.x,v.z])<.22+v.width/2))hits.add(c.path)
      const road=land.network.nearest(p,.95)
      if(road&&road.d<.23+road.road.width*.67)hits.add(road.road.path)
      map.paths=map.paths.filter(s=>!hits.has(s))
      if(count===map.paths.length)return
      land.paths(map.paths)
    }else{
      const count=map.villages.length
      map.villages=map.villages.filter(v=>segmentDistance(v,prev,p)>radiusOf(v))
      if(count!==map.villages.length){land.paths(map.paths);land.scenery()}
    }
  }
  redraw(tool==='Terrain'||tool==='Places'||tool==='Erase')
}
function finish(cancel=false){
  if(!drag)return
  if(drag.before){
    if(cancel)restore(JSON.parse(drag.before))
    else{
      if(drag.path){
        if(drag.start)planRoad(drag.last,true)
        if(drag.reused)toast('Already part of this road.')
        else if(drag.path.points.length<2)toast(drag.start&&routing?'Drag between two points on connected land.':'Drag to draw a '+tool.toLowerCase()+'.')
        else appendPaths([drag.path])
      }
      if(snapshot()!==drag.before){
        if(drag.path||drag.surface||tool==='Places'||(tool==='Erase'&&erasing==='Places'))land.paths(map.paths)
        land.scenery()
        redraw(true)
        commit(drag.before)
      }
    }
  }
  drag=null;clear();canvas.style.cursor=tool==='Move'?'grab':'crosshair'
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
  drag={x,y,id:e.pointerId,mode,lastUpdate:-200}
  if(mode==='edit'){
    drag.before=snapshot()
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
  if(!drag){if(e.pointerType!=='touch')cursor(hit(x,y));return}
  if(drag.id!==e.pointerId)return
  if(drag.mode==='edit'){
    // Browsers may batch several pen or touch samples into one move.
    if(tool==='Road'&&!routing&&e.getCoalescedEvents){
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
  if(drag.path?.type==='River'&&!spring){
    const p=hit(...xy(e))
    if(p&&distance(p,drag.last)>.01)drag.path.points.push(p)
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
canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)finish()}
window.onblur=()=>{space=false;touches.clear();finish()}
window.onkeyup=e=>{if(e.code==='Space')space=false}
window.onkeydown=e=>{
  if($('dialog').open)return
  if(e.key==='Escape'){finish(true);menus();return}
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
window.onresize=resize
resize();land.rebuild(map);redraw(true);select(tool);state()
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
const replaceHint='<p>This replaces the current map in this browser. Export a map file first to keep a separate copy.</p>'
$('new').onclick=()=>{
  modal('New map',nameField+'<label>Starting terrain<select id="kind"><option value="blank">Open water</option><option value="island">Random island</option><option value="archipelago">Archipelago</option></select></label>'+replaceHint,'Create map',()=>{
    const next=generate(Math.floor(Math.random()*1000000),$('kind').value)
    if($('kind').value!=='blank')land.seedRivers(next)
    next.name=$('mapName').value.trim();replace(next);select('Terrain')
  })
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
<p>Drag to paint. Regions includes mixed forests, tundra and desert oases. Rivers green the low banks of deserts. Hills and mountains form rocky shores and cliffs where they meet water. Headlands can form chains of small islands. Use Coast → Tiny island to place one by hand, or paint Water over a chain to clear it.</p>
<p>Use Places to build or resize a settlement. Choose its size and wall setting, then click the settlement to apply. Generate places looks for gentle slopes near roads and water. Roads leave gates in walls. Inns and trading posts appear automatically along long routes.</p>
<p>In Road, choose a surface and drag from start to finish. Draw follows your stroke. Route uses your bends as waypoints and follows the terrain between them.</p>
<p>A gold ring marks where a road will join another. Cross a road to make a junction or a river to add a bridge. Connect places adds links on the same landmass. Undo removes the batch.</p>
<p>Use River → Spring to trace from high ground. Flow sets the new stream’s contribution. Draw tributaries into existing rivers to widen them downstream.</p>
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
