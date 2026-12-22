import test from 'node:test'
import assert from 'node:assert/strict'
import {brush,key,generate,validate} from './dist/world.js'
import {editCell,paintCell,rerollFeature} from './dist/layers.js'
import {icebergs,bergCounts,bergKinds} from './dist/icebergs.js'
import {groundField} from './dist/mesh-generation.js'
import {setup} from './worker-fixture.mjs'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {regionalMap} from './dist/regional-map.js'
import {illustrate,pigments} from './dist/engraving.js'
import {inkColors} from './dist/black-ink.js'

const cell='0,0'
function paint(w,k,id,category,opts,remove=false){
  const edit=editCell(w,k,id,remove,category,undefined,0,0,{51:opts})
  assert(paintCell(w,k,edit),edit.reason)
}
test('Snow stays at plain elevation across scales until a hill or peak is painted',()=>{
  const g=groundField(),w=generate(42,'blank')
  for(const c of brush(0,0,3))w.cells[key(...c)]=5
  for(const miles of [1,60,120,500]){
    w.hexMiles=miles
    g.update(w)
    assert(Math.max(...g.base)<.53)
    for(const id of [2,3]){
      paint(w,cell,id,'Features')
      g.update(w,[[0,0]])
      const high=Math.max(...g.base),k=g.base.indexOf(high)
      assert(high>.54)
      assert(g.dryColors[k*3+2]>.78&&g.dryColors[k*3]>.57)
      paint(w,cell,id,'Features',undefined,true)
      g.update(w,[[0,0]])
      assert(Math.max(...g.base)<.53)
    }
  }
})
test('Iceberg shapes, quantities and clearance survive a round trip',()=>{
  for(const kind of bergKinds.keys())for(const count of bergCounts){
    const w=generate(163,'blank')
    w.cells[cell]=18
    paint(w,cell,51,'Coast',{kind,count})
    const list=icebergs(w,()=>0)
    assert.equal(list.length,count)
    if(kind)assert(list.every(b=>b.shape===kind))
    else assert.equal(new Set(list.map(b=>b.shape)).size,Math.min(4,count))
    for(const [i,b] of list.entries()){
      assert(Math.hypot(b.x,b.z)+b.size<=.84)
      for(const a of list.slice(0,i))assert(Math.hypot(a.x-b.x,a.z-b.z)>a.size+b.size)
    }
    assert.deepEqual(icebergs(w,()=>1),[])
    assert.deepEqual(icebergs(validate(JSON.parse(JSON.stringify(w))),()=>0),list)
    rerollFeature(w,cell,51)
    assert.notDeepEqual(icebergs(w,()=>0),list)
    paint(w,cell,51,'Features',undefined,true)
    assert.equal(w.cells[cell],18)
    assert(!w.features[cell])
  }
})
test('Icebergs follow the shelf and stay off land. Erase restores implicit water.',()=>{
  const w=generate(13,'blank')
  paint(w,cell,51,'Features')
  assert.equal(w.cells[cell],7)
  paint(w,'1,0',5,'Land')
  assert.equal(w.cells[cell],19)
  assert.equal(w.features[cell].icebergs.count,3)
  assert(editCell(w,'1,0',51).reason)
  paint(w,'1,0',7,'Erase')
  assert.equal(w.cells[cell],7)
  validate(w)
  paint(w,cell,7,'Erase')
  assert(!w.features[cell]&&!Object.hasOwn(w.cells,cell))
  paint(w,cell,51,'Coast')
  rerollFeature(w,cell,51)
  paint(w,cell,30,'Land')
  validate(w)
  assert(!w.features[cell])
  for(const icebergs of [{kind:2,count:99},{kind:14,count:1},{kind:0,count:-1}]){
    assert.throws(()=>validate({...w,cells:{[cell]:7},features:{[cell]:{icebergs}}}))
  }
})
test('Worker and both export styles distinguish flat snow, snowy relief, glaciers and floating ice',async t=>{
  const {land,run}=setup(t),cam=new PerspectiveCamera(32,1.6,.2,350),w=generate(42,'blank')
  cam.position.set(0,10,10);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const plate=()=>regionalMap(w,{land,cam,W:1200,H:750})
  for(const p of brush(0,0,1))w.cells[key(...p)]=5
  await run(()=>land.rebuild(w))
  const bare=plate()
  assert(bare.marks.some(m=>m.type==='snowdrift'))
  assert(!bare.marks.some(m=>['hill','peak','ice','glacier'].includes(m.type)))
  paint(w,cell,30,'Land')
  paint(w,'-1,0',2,'Features')
  paint(w,'1,0',3,'Features')
  paint(w,'0,2',51,'Coast',{kind:1,count:3})
  await run(()=>land.rebuild(w))
  const m=plate()
  assert(m.wash.some(p=>p.shade==='glacier'))
  assert(m.marks.some(p=>p.type==='glacier'))
  assert(m.marks.some(p=>p.type==='hill'&&p.snow))
  assert(m.marks.some(p=>p.type==='peak'&&p.snow))
  assert.equal(m.marks.filter(p=>p.type==='iceberg'&&p.shape===1).length,3)
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  ctx.createLinearGradient=ctx.createRadialGradient=()=>({addColorStop(){}})
  ctx.createImageData=(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
  illustrate(canvas,m,pigments,{frame:false})
  illustrate(canvas,m,inkColors,{style:'ink',frame:false})
})
