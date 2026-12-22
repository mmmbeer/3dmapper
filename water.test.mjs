import {shoreline,waveCache} from './dist/shoreline.js'
import {groundField} from './dist/mesh-generation.js'
import {generate} from './dist/world.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from './dist/lib/three.module.min.js'
import {waterSurface} from './dist/water-surface.js'
import {ripples} from './dist/water-texture.js'
import {drainage} from './dist/drainage.js'

function setup(){
  const n=64,scene=new T.Scene(),grid=new T.PlaneGeometry(64,64,n,n).rotateX(-Math.PI/2)
  grid.computeBoundingSphere()
  const depth=new Float32Array(grid.attributes.position.count).fill(-.2)
  const layer=waterSurface(scene,grid,depth,null,n)
  const mesh=scene.getObjectByName('Ocean and lake surfaces')
  const sea=()=>drainage(k=>Math.max(0,-depth[k]),n).sea
  const camera=new T.PerspectiveCamera(36,1,.1,80)
  camera.position.set(0,7,1)
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  return {grid,layer,mesh,sea,depth,camera}
}

test('Only sea-connected cells get swell, including after opening and reclosing an inlet',()=>{
  const {layer,mesh,sea,depth,camera}=setup()
  const k=32*65+32
  depth[k]=.3
  const {connected,depthBelow}=mesh.geometry.attributes
  layer.refresh(sea())
  assert(layer.visible(camera))
  assert.equal(connected.getX(k),0)
  assert(depthBelow.getX(k)>.29)
  depth.fill(.42,k-32,k)
  layer.refresh(sea())
  assert.equal(connected.getX(k),1)
  depth[k-1]=-.2
  layer.refresh(sea())
  assert.equal(connected.getX(k),0)
  layer.hide()
  assert(!layer.visible(camera))
})

test('Elevated lakes refresh without a ground edit, dry and distant views skip animation',()=>{
  const {layer,mesh,sea,camera,depth}=setup()
  depth[0]=.2
  const connected=sea()
  layer.refresh(connected)
  assert(!layer.visible(camera))
  const k=32*65+32
  mesh.geometry.attributes.position.setY(k,.45)
  const version=mesh.geometry.attributes.depthBelow.version
  layer.refresh(connected,new Set([{cells:[k]}]))
  assert(layer.visible(camera))
  assert.equal(mesh.geometry.attributes.pool.getX(k),1)
  layer.refresh(connected,new Set())
  assert(!layer.visible(camera))
  assert.equal(mesh.geometry.attributes.pool.getX(k),0)
  assert.equal(mesh.geometry.attributes.depthBelow.version,version)
})

test('Water animation shares the texture, preserves picking and leaves the static depth buffer alone',()=>{
  const {grid,layer,mesh,sea,depth}=setup()
  depth.fill(.4)
  layer.refresh(sea())
  assert.equal(mesh.geometry.attributes.position,grid.attributes.position)
  assert(mesh.layers.isEnabled(1)&&!mesh.layers.isEnabled(0))
  assert(!mesh.material.depthWrite&&mesh.material.depthTest)
  assert.equal(mesh.material.uniforms.ripples.value,ripples())
  assert(ripples().generateMipmaps)
  const attrs=Object.values(mesh.geometry.attributes)
  const before=attrs.map(a=>[a.version,a.array.slice()])
  layer.update(55)
  assert.equal(mesh.material.uniforms.seconds.value,55)
  assert.deepEqual(attrs.map(a=>[a.version,a.array]),before)
})

test('An island shelters its lee at equal depth and swell returns across open water',()=>{
  const n=320,stride=n+1,scene=new T.Scene()
  const grid=new T.PlaneGeometry(64,64,n,n)
  const depth=new Float32Array(stride*stride).fill(.48)
  const layer=waterSurface(scene,grid,depth,null,n)
  const {exposure}=scene.getObjectByName('Ocean and lake surfaces').geometry.attributes
  const at=(x,z)=>stride*z+x
  const refresh=()=>layer.refresh(drainage(i=>Math.max(0,-depth[i]),n).sea)
  const lee=at(160,164),outside=at(160,150)
  refresh()
  assert.equal(exposure.getX(lee),1)
  for(let z=152;z<=160;z++)depth.fill(-.3,at(147,z),at(174,z))
  refresh()
  assert.equal(exposure.getX(outside),1)
  assert.equal(exposure.getX(at(160,156)),0)
  assert(exposure.getX(lee)<.15)
  assert(exposure.getZ(lee)>exposure.getX(lee)*2)
  // Swell arriving from the left is blocked on the right side of the island.
  const edge=at(174,168)
  assert(exposure.getX(edge)<.4&&exposure.getY(edge)>.95)
  assert(exposure.getX(at(210,280))>.95)
  depth.fill(.48)
  refresh()
  assert.equal(exposure.getX(lee),1)
})

test('Shore normals turn around a cape and stop offshore or inside an isolated pool',()=>{
  const n=320,w=n+1,k=(x,z)=>z*w+x
  const depth=new Float32Array(w*w).fill(.3)
  const rock=new Uint8Array(w*w)
  for(let z=130;z<=200;z++)for(let x=140;x<=180;x++){
    depth[k(x,z)]=-.1
    if(x<160)rock[k(x,z)]=255
  }
  depth[k(160,160)]=.3
  const sea=drainage(i=>Math.max(0,-depth[i]),n).sea
  const shore=new T.BufferAttribute(shoreline(sea,depth,rock,n),4,true)
  assert(shore.getX(k(137,145))>.99)
  assert(shore.getX(k(183,145))<-.99)
  assert(shore.getY(k(160,128))>.99)
  assert(shore.getX(k(138,128))>.35&&shore.getY(k(138,128))>.35)
  assert.equal(shore.getW(k(137,145)),1)
  assert.equal(shore.getW(k(183,145)),0)
  // The interpolated waterline crosses three quarters of a cell from sea to land.
  assert(Math.abs(shore.getZ(k(139,145))*2.4-.15)<.001)
  assert(Math.abs(shore.getZ(k(140,145))*2.4+.05)<.001)
  assert.equal(shore.getZ(k(160,160)),-1)
  assert.equal(shore.getZ(k(80,80)),1)
  assert.equal(shore.getX(k(80,80)),0)
})

test('Repainting rocky land as a beach clears the same stone mask used by the terrain',()=>{
  const map=generate(12,'blank'),ground=groundField()
  map.cells={'0,0':16}
  ground.update(map)
  assert(ground.shoreRock.some(v=>v>200))
  map.cells['0,0']=0
  ground.update(map,[[0,0]])
  assert(!ground.shoreRock.some(Boolean))
})

test('Inland edits keep swell and shoreline data, including accurate diagonal coast changes',()=>{
  const n=64,size=(n+1)**2,k=30*(n+1)+30
  const sea=new Uint8Array(size).fill(1)
  const ground={shoreDepth:new Float32Array(size).fill(.3),shoreRock:new Uint8Array(size)}
  const waves=waveCache(()=>new Uint8Array(3*size))
  const empty=waves(sea,n,ground)
  assert.deepEqual([...empty.shore.slice(0,4)],[0,0,32767,0])
  const island=sea.slice()
  island[k]=0
  const start=waves(island,n,ground)
  assert.notEqual(start.exposure,empty.exposure)
  ground.shoreDepth[k+10]=.1
  assert.equal(waves(island,n,ground).shore,start.shore)
  ground.shoreDepth[k+n+2]=.02
  const changed=waves(island,n,ground)
  assert.equal(changed.exposure,start.exposure)
  assert.notEqual(changed.shore,start.shore)
  assert.deepEqual(changed.shore,shoreline(island,ground.shoreDepth,ground.shoreRock,n))
})
