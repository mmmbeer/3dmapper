import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from './dist/lib/three.module.min.js'
import {exportCamera} from './dist/export-camera.js'
import {exportView} from './dist/export-view.js'
import {bindPreview} from './dist/export-controls.js'
import {handles} from './dist/export-gizmo.js'
import {draftQueue,prepareDraft,drawDraft} from './dist/export-draft.js'
import {ruler} from './dist/print-scale.js'

function fixture(){
  const cam=new PerspectiveCamera(32,1.6,.2,350)
  cam.setViewOffset(1600,1000,-90,-14,1600,1000)
  cam.position.set(16,27,24);cam.lookAt(-2,0,1);cam.updateMatrixWorld()
  const land={cartography:()=>({fields:{base:[0,0,0,0,1,0,0,0,0]},n:2})}
  const view={cam,land},map={hexMiles:60}
  const camera=exportCamera(view,map)
  return {camera,view,map}
}
const close=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b)
function screen(shot,world){
  const p=world.clone().project(shot.cam)
  return {x:(1+p.x)/2,y:(1-p.y)/2}
}
function at(shot,x,y){
  const cam=shot.cam,ray=new Vector3(2*x-1,1-2*y,0).unproject(cam).sub(cam.position)
  return cam.position.clone().addScaledVector(ray,-cam.position.y/ray.y)
}

test('off-axis pan and zoom keep a point under the mouse or pinch midpoint',()=>{
  const {camera,view,map}=fixture(),original=view.cam.toJSON()
  const first=camera.frame(1600,1000)
  assert.equal(camera.frame(1600,1000),first)
  for(const [top,north] of [[false,false],[true,false],[true,true],[false,true]]){
    camera.reset()
    if(top)camera.toggleTop()
    if(north)camera.toggleNorth()
    const anchor=at(camera.current,.61,.37)
    camera.move({x:.61,y:.37},{x:.42,y:.53},1.8)
    const result=screen(camera.current,anchor)
    close(result.x,.42);close(result.y,.53)
    // Compare scale along the optical axis. The toolbar shifts it off-center.
    const row=.5-view.cam.view.offsetY/view.cam.view.fullHeight
    const x=at(camera.current,.38,row).distanceTo(at(camera.current,.62,row))
    camera.move(undefined,undefined,2.4)
    const moved=camera.current
    const y=at(moved,.38,row).distanceTo(at(moved,.62,row))
    close(x/y,2.4)
    assert.ok(ruler(moved,map,1600,1000).miles>0)
    assert.equal(camera.northUp,north)
    assert.equal(camera.topDown,top)
    assert.ok(moved.corners.every(p=>p.depth<moved.cam.far))
  }
  assert.deepEqual(view.cam.toJSON(),original)
  assert.equal(first.cam.zoom,1)
})

test('tilt holds center, presets compose, fit can be adjusted, reset respects chosen dimensions',()=>{
  const {camera,view,map}=fixture(),original=view.cam.toJSON()
  camera.frame(1600,1000)
  camera.move(undefined,undefined,5)
  const a=at(camera.current,.5,.5)
  camera.tiltBy(-.2)
  const tilted=camera.tilt
  camera.toggleNorth()
  camera.toggleTop()
  assert.equal(camera.tilt,90)
  close(at(camera.current,.5,.5).distanceTo(a),0)
  camera.toggleTop()
  assert.equal(camera.tilt,tilted)
  const before=camera.current.cam.clone()
  camera.toggleFit()
  assert.ok(camera.fitted)
  camera.toggleFit()
  close(camera.current.cam.position.distanceTo(before.position),0)
  close(camera.current.cam.zoom,before.zoom)
  camera.toggleFit()
  const fitted=camera.frame(800,1900)
  assert.equal(fitted.cam.aspect,800/1900)
  camera.move({x:.5,y:.5},{x:.48,y:.5})
  assert.ok(!camera.fitted)
  close(at(camera.current,.48,.5).distanceTo(at(fitted,.5,.5)),0)
  camera.tiltBy(-10)
  assert.equal(camera.tilt,20)
  camera.tiltBy(10)
  assert.equal(camera.tilt,90)
  camera.reset()
  const expected=exportView(view,map,{width:800,height:1900})
  assert.deepEqual(camera.current.cam.projectionMatrix,expected.cam.projectionMatrix)
  assert.deepEqual(camera.current.cam.matrixWorld,expected.cam.matrixWorld)
  assert.deepEqual(view.cam.toJSON(),original)
})

test('orbit and axis views preserve the center and avoid the horizontal singularity',()=>{
  const {camera,view}=fixture(),original=view.cam.toJSON()
  for(const [w,h] of [[420,640],[730,440]]){
    camera.frame(w,h)
    const focus=at(camera.current,.5,.5)
    const initial=camera.bearing
    camera.orbitBy(.6,-.11)
    close(camera.bearing,initial+.6)
    for(const [axis,angle,bearing] of [['X',30,Math.PI/2],['Y',90,Math.PI/2],['Z',30,0]]){
      camera.snap(axis)
      assert.equal(camera.tilt,angle)
      close(camera.bearing,bearing)
      close(at(camera.current,.5,.5).distanceTo(focus),0)
    }
    camera.orbitBy(1.1)
    camera.toggleNorth()
    close(camera.bearing,0)
    camera.toggleNorth()
    close(camera.bearing,1.1)
    camera.reset()
  }
  assert.deepEqual(view.cam.toJSON(),original)
})

test('the three axis tips stay separate at all bearings from low tilt to overhead',()=>{
  for(let degree=0;degree<360;degree++)for(const tilt of [20,40,60,80,90]){
    const tips=Object.values(handles(degree*Math.PI/180,tilt*Math.PI/180))
    for(const [i,[x,y]] of tips.entries()){
      assert.ok(Math.hypot(x,y)>31)
      for(const [u,v] of tips.slice(i+1))assert.ok(Math.hypot(x-u,y-v)>31)
    }
  }
})

test('pointer capture, pinch, cancellation, alternate tilt, wheel and Home affect only the export',t=>{
  const {camera,view}=fixture(),original=view.cam.toJSON()
  const first=camera.frame(1600,1000)
  const ids={}
  globalThis.document={getElementById:id=>ids[id]??={
    style:{setProperty(){}},setAttribute(){},classList:{toggle(){},add(){},remove(){}},
    focus(){},setPointerCapture(){},getBoundingClientRect:()=>({width:800,height:500,left:50,top:20})
  }}
  t.after(()=>{delete globalThis.document})
  let drafts=0,finishes=0
  const preview=bindPreview(camera,()=>{},()=>true,{change:()=>drafts++,settle:()=>finishes++})
  const sheet=ids.printSheet
  ids.proof.width=1600;ids.proof.height=1000
  preview.show()
  const event=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,type:'pointerup',button:0,stopPropagation(){},preventDefault(){}})
  sheet.onpointerdown(event(1,350,270))
  sheet.onpointerdown(event(2,550,270))
  sheet.onpointermove(event(2,650,270))
  assert.equal(ids.proof.style.transform,undefined)
  assert.equal(drafts,1);assert.equal(finishes,0)
  close(screen(camera.current,at(first,.5,.5)).x,.5625)
  sheet.onpointercancel(event(2))
  sheet.onlostpointercapture(event(1))
  const pinched=camera.current
  sheet.onpointermove(event(1,400,280))
  assert.equal(camera.current,pinched)
  assert.equal(finishes,1)
  const bearing=camera.bearing
  ids.axisRing.onpointerdown(event(5,820,270))
  ids.axisRing.onpointermove(event(5,450,640))
  ids.axisRing.onpointerup(event(5))
  close(camera.bearing,bearing+Math.PI/2)
  const origin=at(camera.current,.5,.5)
  ids.axisPan.onpointerdown(event(6,450,270))
  ids.axisPan.onpointermove(event(6,490,270))
  ids.axisPan.onpointerup(event(6))
  close(screen(camera.current,origin).x,.55)
  ids.axisY.onpointerdown(event(7,420,250))
  ids.axisY.onpointerup(event(7))
  assert.ok(camera.topDown)
  ids.axisY.onpointerdown(event(8,420,250))
  ids.axisY.onpointermove(event(8,420,290))
  ids.axisY.onpointerup(event(8))
  assert.ok(!camera.topDown)
  const angle=camera.tilt
  sheet.onpointerdown({...event(3,350,270),shiftKey:true})
  sheet.onpointermove({...event(3,350,220),shiftKey:true})
  sheet.onpointerup(event(3))
  assert.ok(camera.tilt<angle)
  const prior=camera.current
  sheet.onwheel({...event(4,200,230),deltaY:-100})
  assert.notEqual(camera.current,prior)
  ids.proof.onkeydown({key:'Home',preventDefault(){}})
  assert.deepEqual(camera.current.cam.matrixWorld,first.cam.matrixWorld)
  assert.deepEqual(view.cam.toJSON(),original)
})

test('a burst of moves schedules one sketch per frame and one detailed render on release',()=>{
  let next=0,frames=0,renders=0
  const raf=new Map(),timers=new Map()
  const clock={
    requestAnimationFrame(fn){raf.set(++next,fn);return next},
    cancelAnimationFrame(id){raf.delete(id)},
    setTimeout(fn){timers.set(++next,fn);return next},
    clearTimeout(id){timers.delete(id)}
  }
  function tick(now){
    const callbacks=[...raf.values()];raf.clear()
    for(const fn of callbacks)fn(now)
  }
  const queue=draftQueue(()=>frames++,()=>renders++,clock)
  for(let i=0;i<400;i++)queue.change(true)
  assert.equal(raf.size,1);assert.equal(timers.size,0)
  tick(0)
  for(let i=0;i<400;i++)queue.change(true)
  tick(16);tick(32)
  assert.equal(frames,1)
  tick(48)
  assert.equal(frames,2)
  assert.equal(renders,0)
  queue.settle();queue.settle()
  assert.equal(renders,1)
  for(let i=0;i<100;i++)queue.change(false)
  assert.equal(timers.size,1)
  tick(112)
  assert.equal(frames,3)
  ;[...timers.values()][0]()
  assert.equal(renders,2)
  queue.change(false)
  queue.clear()
  assert.equal(raf.size+timers.size,0)
})

test('the draft uses cached terrain, projects new views and draws labels and borders upright',()=>{
  const {camera,view,map}=fixture()
  Object.assign(map,{villages:[[0,0,'Town']],labels:[{x:1,z:0,text:'Port'}]})
  const base=Float32Array.from([0,0,0,0,1,0,0,0,0])
  let reads=0
  Object.assign(view.land,{lakes:[],channels:[],elevation:()=>1,cartography(){
    reads++
    return {n:2,roads:[],fields:{base,depthBelow:base.map(x=>.1-x),treeCover:base,arid:base,snowfield:base}}
  }})
  const cache=prepareDraft(map,view.land),words=[],boxes=[]
  const ctx=new Proxy({
    setTransform(a,b,c,d){assert.equal(b,0);assert.equal(c,0);assert.ok(a>0&&d>0)},
    rotate(){assert.fail('Text and framing must stay upright')},
    fillText:(...args)=>words.push(args),
    strokeRect:(...args)=>boxes.push(args)
  },{get:(obj,key)=>obj[key]??(()=>{})})
  const canvas={getContext:()=>ctx}
  camera.frame(3200,2000)
  for(let i=0;i<4;i++){
    camera.orbitBy(.8,-.05)
    drawDraft(canvas,cache,camera.current,map,{labels:true,frame:true})
    const pos=screen(camera.current,new Vector3(1,1,0))
    close(words.at(-1)[1],1600*pos.x)
    close(words.at(-1)[2],1000*pos.y)
    assert.deepEqual(boxes.at(-1),[10,10,1580,980])
  }
  assert.equal(reads,1)
  assert.ok(canvas.width<=880)
  assert.equal(words.length,4)
})
