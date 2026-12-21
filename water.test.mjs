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
