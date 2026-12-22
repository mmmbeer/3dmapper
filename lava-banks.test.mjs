import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BufferAttribute} from './dist/lib/three.module.min.js'
import {groundField,lattice} from './dist/mesh-generation.js'
import {resolution} from './dist/heightfield.js'
import {sampleGrid} from './dist/generation-core.js'
import {drainage} from './dist/drainage.js'
import {brush,key,generate} from './dist/world.js'
import {deposits} from './dist/basalt.js'
import {lavaFlows,planLava} from './dist/volcanoes.js'

const clear=()=>false
const n=resolution,stride=n+1,at=(x,z)=>Math.round((32+z)*n/64)*stride+Math.round((32+x)*n/64)

test('A long lava channel keeps descending to an enclosed painted water surface',()=>{
  const height=(x,z)=>Math.max(0,5.6-x)+.5*Math.abs(z)*Math.max(0,Math.min(1,5.6-x))
  const [path]=lavaFlows({x:0,z:0,seed:123},height,clear,clear,clear)
  const c=path.at(-1).contact
  assert(c&&!c.sea&&c.x>5.55&&c.x<5.63)
  assert(path.every((p,i)=>p.h>0&&(!i||p.h<path[i-1].h)))
})

test('The near side of a narrow stream catches lava even when the far bank rises',()=>{
  const height=(x,z)=>x>=1.05?3:2-x+Math.abs(z)*.7
  const stream=x=>x>=1&&x<1.05
  const [path]=lavaFlows({x:0,z:0,seed:123},height,stream,stream,clear)
  assert(path.at(-1).contact&&!path.at(-1).contact.sea)
  assert(stream(path.at(-1).contact.x))
  assert(path.every(p=>p.x<1))
})

test('Freshwater basalt darkens only the incoming bank and leaves the channel open',()=>{
  const heights=new Float32Array(stride**2).fill(.35)
  const positions=lattice(heights,n)
  const colors=new BufferAttribute(new Float32Array(heights.length*3).fill(.55),3)
  const original=colors.array.slice(),terrain=heights.slice()
  const stream=x=>x>=1.09&&x<1.24
  const path=Array.from({length:13},(_,i)=>({x:i/10-.12,z:0,width:.18,heat:.8}))
  path.at(-1).contact={x:1.1,z:0,dx:1,dz:0,sea:false,seed:341}
  const effect=deposits([path],positions,colors,n,clear,stream)
  assert(effect.update(2000))
  assert(!effect.growing)
  assert.equal(effect.outlets[0].length,0)
  assert(colors.getY(at(1,0))<.06)
  for(const x of [1.2,1.4])assert.equal(colors.getY(at(x,0)),original[at(x,0)*3+1])
  assert.deepEqual(heights,terrain)
  effect.reset()
  assert.deepEqual(colors.array,original)
})

test('Dry flows scorch a narrow strip on both sides without stacking or changing elevation',()=>{
  const heights=new Float32Array(stride**2).fill(.36)
  const positions=lattice(heights,n)
  const colors=new BufferAttribute(new Float32Array(heights.length*3).fill(.5),3)
  const path=Array.from({length:15},(_,i)=>({x:i*.1,z:0,width:.2,heat:.85}))
  const effect=deposits([path],positions,colors,n,clear,clear)
  assert(effect.update(0))
  assert(!effect.update(1))
  const once=colors.array.slice()
  for(const side of [-1,1]){
    const near=colors.getY(at(.8,.2*side))
    assert(near<.5&&near>.20)
    assert.equal(colors.getY(at(.8,.4*side)),.5)
  }
  effect.reset()
  assert(colors.array.every(c=>c===.5))
  const pair=deposits([path,path],positions,colors,n,clear,clear)
  pair.update(0)
  assert.deepEqual(colors.array,once)
  assert(heights.every(h=>h===Math.fround(.36)))
})

test('Converging vents share a wider downstream bed and a single contact per outlet',()=>{
  const w=generate(931,'blank')
  for(const c of brush(0,0,6))w.cells[key(...c)]=0
  w.features={'0,0':{volcano:true},'1,-1':{volcano:true}}
  w.cells['0,1']=w.cells['1,1']=19
  w.cells['1,-1']=2
  const f=groundField(),{vents}=f.update(w)
  const sample={getY:i=>f.base[i]}
  const h=(x,z)=>sampleGrid(x,z,sample,n)
  const {ocean}=drainage(sample.getY,n)
  const run=vents=>planLava(vents,h,clear,clear,ocean)
  const all=run(vents),first=run([vents[0]])
  assert.deepEqual(all,run(vents))
  assert(all.some(p=>p.at(-1).contact?.sea===false))
  const branch=all.find(p=>p.at(-1).joined)
  assert(branch&&!branch.at(-1).contact)
  const q=branch.at(-1)
  assert(q.h<branch.at(-2).h)
  assert(first.some((path,i)=>path.some((p,j)=>p.x===q.x&&p.z===q.z&&all[i][j].width>p.width)))
})
