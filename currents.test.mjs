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
  const arms=channels.filter(c=>c.delta)
  assert(arms.length>0)
  assert.equal(lines.filter(line=>line.at(-1).h===0).length,arms.length+1)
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

test('Steep grades produce rapids that fade back to calm without mist or falls',()=>{
  const channels=rivers([reverse],profile,()=>false)
  const [line]=currentLines(channels,profile)
  assert(line.some(p=>p.z<2&&p.rapid>.9))
  assert(line.filter(p=>p.z>4).every(p=>p.rapid===0))
  assert(line.every(p=>!p.fall&&!p.foam))
  const scene=new Scene(),layer=currents(scene,channels,profile,null)
  assert(!scene.getObjectByName('Waterfall mist'))
  layer.dispose()
})

test('A sharp drop creates one animated sheet, a foamy landing and mist at the downstream base',()=>{
  const bed=(x,z)=>.37+Math.min(1,Math.max(0,(3-z)*2.5))
  const channels=rivers([reverse],bed,()=>false)
  const [line]=currentLines(channels,bed)
  const falls=new Set(line.map(p=>p.fall).filter(Boolean))
  assert.equal(falls.size,1)
  const [fall]=falls
  assert(fall.drop>.8&&Math.abs(fall.base.z-3)<.15)
  assert(line.find(p=>p.run===fall.base.run).foam===1)
  assert(line.filter(p=>p.z>3.6||p.z<2).every(p=>!p.foam&&!p.fall))
  const scene=new Scene(),layer=currents(scene,channels,bed,null)
  const mist=scene.getObjectByName('Waterfall mist')
  assert(mist.isInstancedMesh&&mist.layers.isEnabled(1))
  assert(Math.abs(mist.instanceMatrix.array[14]-fall.base.z)<.001)
  const mesh=scene.getObjectByName('River currents')
  const {position,whitewater}=mesh.geometry.attributes
  assert(whitewater.array.every(Number.isFinite))
  assert(whitewater.count===position.count)
  assert(Array.from({length:position.count},(_,i)=>i).some(i=>
    whitewater.getY(i)>.9&&position.getY(i)>bed(position.getX(i),position.getZ(i))+.09))
  layer.update(7)
  assert.equal(mist.material.uniforms.seconds.value,7)
  layer.dispose()
  assert.equal(scene.children.length,0)
})

test('A single small step cannot trigger a waterfall, and separated drops have distinct landings',()=>{
  const step=(z,edge,size)=>Math.min(size,Math.max(0,(edge-z)*3))
  for(const size of [.17,.8]){
    const h=(x,z)=>.32+step(z,2,size)+step(z,5,size)
    const [line]=currentLines(rivers([reverse],h,()=>false),h)
    const bases=line.filter(p=>p.foam===1)
    assert.equal(bases.length,size<.3?0:2)
  }
})

test('A narrow side channel descends the same cliff as the main river even without a sea outlet',()=>{
  const h=(x,z)=>Math.max(0,.46+Math.min(1.4,Math.max(0,(3-z)*3))-Math.max(0,z-4))
  const main=river([0,0],[0,5])
  for(const end of [[.85,3.8],[0,3.8]]){
    const side={...river([0,1],[1.2,1.4],[.85,3.5],end),width:.16}
    for(const paths of [[main,side],[{...side,points:side.points.toReversed()},main]]){
      const before=structuredClone(paths)
      const reaches=rivers(paths,h,(x,z)=>z>=4.46)
      const branch=reaches.filter(c=>c.path!==main)
      assert(branch.length>10)
      for(const {samples:[a,b]} of branch){
        assert(a.h>=b.h&&a.flow>0&&b.flow>0)
      }
      const lines=currentLines(reaches,h)
      const bypass=lines.filter(line=>line.some(p=>p.x>.6))
      assert.equal(bypass.length,1)
      assert(bypass[0][0].z<1.15&&bypass[0].at(-1).z>3.65)
      const falls=lines.flat().filter(p=>p.foam===1&&Math.abs(p.z-3)<.15)
      assert(falls.some(p=>p.x>.7)&&falls.some(p=>p.x===0))
      assert.deepEqual(paths,before)
    }
  }
})

test('A ridge in the final mesh drains both slopes without reversing on small facets',()=>{
  const flat=()=>.5
  const reaches=rivers([river([0,0],[0,6])],flat,()=>false)
  const bed=(x,z)=>.5+Math.max(0,1.5-2.5*Math.abs(z-3))+.008*Math.sin(8*z)
  const lines=currentLines(reaches,bed)
  assert.equal(lines.length,2)
  for(const line of lines){
    assert(Math.abs(line[0].z-3)<.1)
    assert.equal(line[0].run,0)
    assert(line.every((p,i)=>!i||p.h<line[i-1].h+.02&&p.time>line[i-1].time))
    assert.equal(line.filter(p=>p.foam===1).length,1)
  }
  assert.deepEqual(lines.map(line=>line.at(-1).z).sort(),[0,6])
})
