import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera} from './dist/lib/three.module.min.js'
import {currentLines,currents} from './dist/currents.js'
import {rivers} from './dist/rivers.js'

const river=(...points)=>({type:'River',linear:true,width:.42,points})
const profile=(x,z)=>Math.max(0,.35+Math.max(0,3-z)*.75-Math.max(0,z-8))
const ocean=(x,z)=>z>=8.35
const reverse=river([0,8],[0,4],[0,0])

test('Highlights follow the downstream order and slow as the channel levels out',()=>{
  const paths=[reverse]
  const reaches=rivers(paths,profile,()=>false)
  const saved=JSON.stringify(reaches)
  const lines=currentLines(reaches,profile)
  assert.equal(lines.length,1)
  const line=lines[0]
  assert.equal(line[0].z,0)
  assert.equal(line.at(-1).z,8)
  const speeds=[]
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i]
    assert(b.z>a.z&&b.time>a.time)
    speeds.push((b.z-a.z)/(b.time-a.time))
  }
  assert(speeds.at(0)>2.5*speeds.at(-1))
  assert(Math.min(...speeds)>.08&&Math.max(...speeds)<.33)
  assert(speeds.some(v=>v>.13&&v<.23))
  assert.equal(JSON.stringify(reaches),saved)
})

test('Currents enter a confluence from both sources and run out to each delta mouth',()=>{
  const paths=[river([0,9],[0,0]),river([0,4],[-4,1])]
  const channels=rivers(paths,profile,ocean)
  const lines=currentLines(channels,profile)
  assert.equal(lines.filter(line=>line.at(-1).h===0).length,3)
  assert.equal(lines.filter(line=>Math.hypot(line.at(-1).x,line.at(-1).z-4)<.17).length,2)
  for(const line of lines){
    assert(line.at(-1).z>line[0].z)
    assert(line.every((p,i)=>!i||p.time>line[i-1].time))
  }
})

test('One overlay animates all reaches without rebuilding geometry or changing the terrain',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(45,1,.1,100)
  camera.position.set(0,7,10)
  camera.lookAt(0,0,4)
  camera.updateMatrixWorld()
  assert.equal(currents(scene,[],profile,null),undefined)
  const layer=currents(scene,rivers([reverse],profile,()=>false),profile,null)
  assert(layer.visible(camera))
  const mesh=scene.getObjectByName('River currents')
  assert(!mesh.material.depthWrite&&mesh.material.depthTest)
  assert(mesh.layers.isEnabled(1)&&!mesh.layers.isEnabled(0))
  const positions=mesh.geometry.attributes.position.array.slice()
  assert(positions.every(Number.isFinite))
  assert(mesh.geometry.attributes.current.array.every(Number.isFinite))
  layer.update(4.25)
  assert.equal(mesh.material.uniforms.seconds.value,4.25)
  assert.deepEqual(mesh.geometry.attributes.position.array,positions)
  layer.dispose()
  assert(!scene.getObjectByName('River currents'))
})
