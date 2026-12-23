import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from './dist/lib/three.module.min.js'
import {generate,validate,gridExtent,grids} from './dist/world.js'
import {historyChange} from './dist/history-change.js'
import {defaultSun,direction,solarClock,sunPosition} from './dist/sun.js'
import {sunlight,skyDirection,skyTint} from './dist/sunlight.js'
import {skyClock} from './dist/sky-clock.js'
import {sweepShadow,terrainShade} from './dist/terrain-shade.js'
import {bindSun,sunPanel} from './dist/sun-panel.js'
const fixed=minute=>({mode:'time',minute})
const position=(bearing,height)=>({mode:'manual',bearing,height})
const cycle=(minute,duration)=>({mode:'cycle',minute,duration})
const near=(a,b,epsilon=1e-7)=>assert(Math.abs(a-b)<epsilon,a+' vs '+b)

test('The sun crosses from east to west, reaches a midday peak and yields to moonlight',()=>{
  const at=m=>sunPosition(fixed(m))
  near(at(360).bearing,90)
  near(at(1079.999).bearing,270,.001)
  near(at(720).bearing,180)
  assert(at(720).height>at(600).height)
  assert(at(1080).night&&at(0).night&&at(359).night&&!at(360).night)
  for(let m=360;m<1079;m++)assert(at(m).bearing<at(m+1).bearing)
  for(let m=0;m<1440;m++)near(Math.hypot(...direction(at(m))),1)
  const original=new T.Vector3(-18,28,11).normalize()
  assert(original.angleTo(new T.Vector3(...direction(sunPosition())))<.02)
  near(direction(position(0,0))[2],-1)
  near(direction(position(90,0))[0],1)
  near(direction(position(180,90))[1],1)
})

test('The clock wraps, pauses and resumes without persisting animation frames',()=>{
  const settings=Object.freeze(cycle(1080,2))
  const c=solarClock(settings)
  near(c.sample(1000),1080)
  near(c.sample(31000),0)
  near(c.sample(61000,true),360)
  near(c.sample(1000000),360)
  near(c.sample(1030000),720)
  assert.equal(settings.minute,1080)
  const still=solarClock()
  still.sample(5)
  assert.equal(still.sample(90000),defaultSun.minute)
})

test('Editable map and undo snapshots validate sun settings as metadata only',()=>{
  const base=generate(25,'blank')
  assert.equal(validate(base).sun,undefined)
  for(const sun of [fixed(0),fixed(1439),position(359,90),cycle(360,5)]){
    const copy=validate(JSON.parse(JSON.stringify({...base,sun})))
    assert.deepEqual(copy.sun,sun)
    assert.deepEqual(historyChange(base,copy),{layer:'metadata',sun:true})
    assert.deepEqual(historyChange(copy,base),{layer:'metadata',sun:true})
  }
  for(const sun of [null,{},[],fixed(-1),fixed(1440),fixed(.5),cycle(0,0),cycle(0,'5'),position(360,0),position(13,91),{mode:'other'}])
    assert.throws(()=>validate({...base,sun}),/sun settings/)
})

test('Shadow frustum covers the whole map from horizon to zenith on every grid',()=>{
  const scene=new T.Scene(),sky=sunlight(scene)
  for(const gridSize of Object.keys(grids)){
    const ext=gridExtent({gridSize})
    for(let bearing=0;bearing<360;bearing+=15)for(const height of [0,6,45,89,90]){
      sky.update(position(bearing,height),null,ext)
      scene.updateMatrixWorld()
      sky.sun.shadow.updateMatrices(sky.sun)
      const camera=sky.sun.shadow.camera
      for(const x of [-ext[0],ext[0]])for(const z of [-ext[1],ext[1]])for(const y of [-1,6]){
        const p=new T.Vector3(x,y,z).project(camera)
        assert(p.toArray().every(v=>Math.abs(v)<=1))
      }
    }
  }
  sky.update(fixed(720),720,[31,31])
  const sunlightLevel=sky.sun.intensity
  assert.equal(skyTint.value.getHex(),0xffffff)
  sky.update(fixed(0),0,[31,31])
  assert(sky.sun.intensity<sunlightLevel/4&&sky.fill.intensity>0)
  assert(skyTint.value.b>skyTint.value.r)
})

test('Terrain shadow sweep reverses, lengthens at low angles, and clears at zenith',()=>{
  const n=21,xyz=new Float32Array(3*n*n),h=new Float32Array(n*n),shade=h.slice()
  const i=(x,z)=>n*(z+10)+x+10
  xyz[i(0,0)*3+1]=3
  function shadow(bearing,height){
    sweepShadow(xyz,n,1,direction(position(bearing,height)),h,shade)
    return (x,z)=>shade[i(x,z)]>.5
  }
  let dark=shadow(90,25)
  assert(dark(-5,0)&&!dark(5,0))
  dark=shadow(270,25)
  assert(!dark(-5,0)&&dark(5,0))
  dark=shadow(270,45)
  assert(!dark(5,0)&&dark(2,0))
  dark=shadow(0,25)
  assert(dark(0,5)&&!dark(0,-5))
  shadow(90,90)
  assert(!shade.some(Boolean))
  const mesh=new T.Mesh(new T.PlaneGeometry(64,64,320,320).rotateX(-Math.PI/2),new T.MeshPhongMaterial())
  mesh.material.defaultAttributeValues={}
  terrainShade(mesh)(direction(position(130,25)))
  assert(mesh.geometry.attributes.hillShade.array.every(Number.isFinite))
  const shader={...T.ShaderLib.phong}
  mesh.material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader,/directDiffuse\*=1.-occlusionHill/)
})

test('Live previews cancel cleanly, cycle throttles shadow passes and export freezes lighting',t=>{
  globalThis.document={hidden:false}
  t.after(()=>delete globalThis.document)
  const renderer={shadowMap:{enabled:true}},session={map:{}}
  const sky=skyClock(new T.Scene(),renderer,session,{},()=>{})
  const now=performance.now()
  assert(sky.apply(now))
  const original=skyDirection.value.clone()
  assert(!sky.apply(now+10))
  sky.show(fixed(430))
  assert(sky.apply(now+20)&&skyDirection.value.x>0)
  sky.show(null)
  assert(sky.apply(now+30)&&original.equals(skyDirection.value))
  session.map.sun=cycle(360,1)
  assert(sky.apply(now+40)&&sky.cycling)
  assert(!sky.apply(now+60))
  assert(sky.apply(now+1040))
  near(sky.minute,384)
  const before=skyDirection.value.clone()
  sky.hold(true)
  assert(!sky.apply(now+30000)&&!sky.cycling)
  assert(before.equals(skyDirection.value))
  sky.hold(false)
  assert(sky.cycling)
  sky.invalidate()
  assert(sky.apply(now+1050))
})

test('Sun controls preview without editing the map and pause at the displayed minute',t=>{
  const controls=Object.fromEntries([...sunPanel.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,{
    style:{setProperty(){}},setAttribute(){},lastElementChild:{}
  }]))
  controls.sunMode.children=['time','cycle','manual'].map(mode=>({dataset:{mode},setAttribute(){}}))
  controls.sunPresets.children=[{dataset:{minute:'480'}}]
  controls.sunPanel=controls.dialog={addEventListener(){}}
  globalThis.document={getElementById:id=>controls[id]}
  t.after(()=>delete globalThis.document)
  let live,listener
  const map={}
  const save=bindSun(map,{watch(){},show(s,fn){live=s;listener=fn}})
  controls.sunPresets.children[0].onclick()
  assert.deepEqual(live,fixed(480))
  controls.sunMode.children[1].onclick()
  assert.deepEqual(live,cycle(480,5))
  listener(943.6)
  controls.sunPause.onclick()
  assert.deepEqual(live,fixed(943))
  assert.deepEqual(map,{})
  save(map)
  assert.deepEqual(map.sun,fixed(943))
  controls.sunMode.children[2].onclick()
  controls.sunDial.setPointerCapture=()=>{}
  controls.sunDial.getBoundingClientRect=()=>({width:128,height:128,left:0,top:0})
  controls.sunDial.onpointerdown({clientX:88,clientY:64})
  assert.deepEqual(live,position(90,45))
})

import {setup} from './worker-fixture.mjs'
test('The real terrain material retains its seafloor code and moves shadows without worker requests',async t=>{
  const {land,run,sent}=setup(t)
  const map=generate()
  await run(()=>land.rebuild(map))
  const count=sent.length
  const sky=skyClock(new T.Scene(),{shadowMap:{enabled:false}},{map},land,()=>{})
  map.sun=fixed(410)
  sky.apply(0)
  const attr=land.mesh.geometry.attributes.hillShade
  const morning=attr.array.slice()
  assert(morning.some(x=>x>.6))
  map.sun=fixed(1030)
  sky.apply(1)
  assert(attr.array.some((x,i)=>x>.6&&morning[i]<.2))
  const shader={...T.ShaderLib.phong,uniforms:{}}
  land.mesh.material.onBeforeCompile(shader)
  assert(shader.uniforms.sediment)
  assert.match(shader.vertexShader,/occlusionHill=hillShade/)
  assert.match(shader.fragmentShader,/directDiffuse\*=1.-occlusionHill/)
  assert.equal(sent.length,count)
})
