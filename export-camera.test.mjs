import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from './dist/lib/three.module.min.js'
import {exportCamera,previewMatrix} from './dist/export-camera.js'
import {exportView} from './dist/export-view.js'
import {bindPreview} from './dist/export-controls.js'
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

test('temporary drag projection matches the new ground positions for both print formats',()=>{
  const {camera}=fixture()
  for(const [w,h] of [[420,640],[730,440]]){
    const from=camera.frame(w,h)
    camera.move({x:.51,y:.47},{x:.41,y:.59},1.34)
    camera.tiltBy(.27)
    const to=camera.current
    const m=previewMatrix(from.cam,to.cam,w,h)
    for(const [u,v] of [[.1,.2],[.5,.5],[.85,.97]]){
      const x=u*w,y=v*h,d=m[3]*x+m[7]*y+m[15]
      const expected=screen(to,at(from,u,v))
      close((m[0]*x+m[4]*y+m[12])/d,expected.x*w)
      close((m[1]*x+m[5]*y+m[13])/d,expected.y*h)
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
  const show=bindPreview(camera,()=>{},()=>true)
  const sheet=ids.printSheet
  ids.proof.width=1600;ids.proof.height=1000
  show()
  const event=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,preventDefault(){}})
  sheet.onpointerdown(event(1,350,270))
  sheet.onpointerdown(event(2,550,270))
  sheet.onpointermove(event(2,650,270))
  assert.ok(ids.proof.style.transform.startsWith('matrix3d('))
  close(screen(camera.current,at(first,.5,.5)).x,.5625)
  sheet.onpointercancel(event(2))
  sheet.onlostpointercapture(event(1))
  const pinched=camera.current
  sheet.onpointermove(event(1,400,280))
  assert.equal(camera.current,pinched)
  ids.printTilt.onclick()
  const angle=camera.tilt
  sheet.onpointerdown(event(3,350,270))
  sheet.onpointermove(event(3,350,220))
  sheet.onpointerup(event(3))
  assert.ok(camera.tilt<angle)
  const prior=camera.current
  sheet.onwheel({...event(4,200,230),deltaY:-100})
  assert.notEqual(camera.current,prior)
  ids.proof.onkeydown({key:'Home',preventDefault(){}})
  assert.deepEqual(camera.current.cam.matrixWorld,first.cam.matrixWorld)
  assert.deepEqual(view.cam.toJSON(),original)
})
