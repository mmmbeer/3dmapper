import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate,brush,key} from './dist/world.js'
import {groups} from './dist/biomes.js'
import {tile} from './dist/tiles.js'
import {editCell,paintCell,landform,wooded} from './dist/layers.js'
import {climateAt,coverAt} from './dist/climate.js'
import {editHistory} from './dist/history.js'
import {floodWeight,rivers} from './dist/rivers.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'
import {farmland} from './dist/parcels.js'

function plain(id=0){
  const w=generate(89,'blank')
  for(const c of brush(0,0,5))w.cells[key(...c)]=id
  return w
}
const apply=(w,id,remove=false,k='0,0')=>paintCell(w,k,editCell(w,k,id,remove))
function scene(t){
  const old=[globalThis.document,globalThis.Path2D]
  t.after(()=>{[globalThis.document,globalThis.Path2D]=old})
  globalThis.Path2D=class{moveTo(){} lineTo(){}}
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(t,k)=>t[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  return terrain(new Scene())
}
test('Land, cover and relief can be applied in either order and removed independently',()=>{
  assert.deepEqual(Object.keys(groups),['Land','Features','Coast'])
  for(const id of Object.values(groups).flat())assert(!tile(id).includes('undefined'))
  for(const base of groups.Land)for(const relief of [2,3]){
    const a=plain(base),b=plain(base)
    if([15,16,27,29,30,31,33].includes(base)){
      assert.match(editCell(a,'0,0',1).reason,/trees/)
      assert(apply(a,relief))
      assert.match(editCell(a,'0,0',1).reason,/trees/)
      assert(!wooded(a,'0,0'))
      assert(apply(a,relief,true))
      assert.equal(landform(a,'0,0'),base)
      continue
    }
    apply(a,1);apply(a,relief)
    apply(b,relief);apply(b,1)
    assert.deepEqual(a,b)
    assert(wooded(a,'0,0'))
    assert(!farmland(a)([0,0]))
    assert.equal(a.cells['0,0'],base)
    assert.equal(apply(a,1),false)
    assert(apply(a,22))
    assert.equal(landform(a,'0,0'),3)
    assert(apply(a,22,true))
    assert.deepEqual(validate(JSON.parse(JSON.stringify(a))),b)
    apply(a,1,true)
    assert.equal(landform(a,'0,0'),base===3?3:relief===2&&base===4?9:relief)
    apply(a,relief,true)
    assert.equal(landform(a,'0,0'),base)
  }
})
test('Legacy composites, coastal replacement and incompatible features',()=>{
  const w=plain(9)
  apply(w,1)
  assert.deepEqual(w.features['0,0'],{relief:2,forest:true})
  assert.equal(w.cells['0,0'],4)
  assert(!apply(w,14))
  apply(w,2,true)
  assert(apply(w,14))
  assert(!apply(w,22))
  apply(w,7)
  assert(!apply(w,1))
  assert(!w.features['0,0'])
  const hill=plain(8)
  apply(hill,1,true)
  assert.equal(landform(hill,'0,0'),2)
  for(const id of [10,11,12,13,14])assert.equal(landform(validate(plain(id)),'0,0'),id)
  for(const f of [{forest:1},{relief:4},{oasis:true},{bad:true},{volcano:'yes'}])
    assert.throws(()=>validate({...plain(),features:{'0,0':f}}))
})
test('Zones are independent, continuous, reversible and saved per map',()=>{
  const w=plain(),h=editHistory(),before=JSON.stringify(w)
  assert.deepEqual(climateAt(w,0,0),{warm:0,cold:0})
  w.climate={north:4}
  assert.equal(climateAt(w,0,-11).cold,1)
  assert.equal(climateAt(w,0,11).cold,0)
  assert.equal(climateAt(w,0,0).warm,0)
  w.climate={equator:0,width:3,south:5}
  assert.equal(climateAt(w,0,-11).cold,0)
  assert.equal(climateAt(w,0,11).cold,1)
  assert.equal(climateAt(w,0,0).warm,1)
  apply(w,1)
  assert.equal(coverAt(w,'0,0',0,0).jungle,1)
  apply(w,4)
  assert.equal(coverAt(w,'0,0',0,0).jungle,0)
  for(let i=-300;i<300;i++){
    const a=climateAt(w,2,i/10),b=climateAt(w,2,(i+1)/10)
    assert(Math.abs(a.warm-b.warm)<.12&&Math.abs(a.cold-b.cold)<.12)
  }
  const after=JSON.stringify(w)
  h.commit(before,after)
  assert.deepEqual(h.step(false,after),JSON.parse(before))
  assert.deepEqual(h.step(true,before),w)
  for(const climate of [{north:0},{equator:21},{south:true},{width:1.5},{bogus:1}])
    assert.throws(()=>validate({...w,climate}))
})
test('Floodplain follows channel curvature and low banks, skipping rock and open water',()=>{
  const stroke={type:'River',linear:true,width:.3,points:[[-3,0],[0,0],[0,3]]}
  const points=rivers([stroke],()=>.38,()=>false).flatMap(c=>c.samples)
  const bend=points.reduce((p,q)=>q.bend>p.bend?q:p),straight=points.find(p=>p.x< -1)
  assert(bend.bend>.6&&straight.bend<.01)
  const at=(p,y=.38,dry=1)=>floodWeight({...p,width:.12},.72,y,dry,0)
  assert(at(bend)>at(straight))
  assert(at(straight,.25)>at(straight))
  assert.equal(at(bend,.61),0)
  assert.equal(at(bend,.03),0)
  assert.equal(at(bend,.38,0),0)
})
test('Forest blends beyond a hex face. Incremental paint equals full regeneration',t=>{
  const land=scene(t),w=plain()
  const colors=()=>land.mesh.geometry.attributes.color.array.slice()
  land.ground(w)
  const initial=colors()
  apply(w,1)
  land.ground(w,[[0,0]])
  const painted=colors()
  const change=i=>initial[3*(160*321+160+i)]-painted[3*(160*321+160+i)]
  assert(change(0)>change(5)&&change(5)>0&&change(15)===0)
  apply(w,3)
  land.ground(w,[[0,0]])
  const forest=colors(),heights=land.snapshot().array
  land.ground(validate(JSON.parse(JSON.stringify(w))))
  assert.deepEqual(colors(),forest)
  assert.deepEqual(land.snapshot().array,heights)
  apply(w,1,true)
  land.ground(w)
  assert.deepEqual(land.snapshot().array,heights)
  w.climate={equator:0,width:4,north:2}
  land.ground(w)
  assert.deepEqual(land.snapshot().array,heights)
  assert.notDeepEqual(colors(),forest)
  apply(w,22)
  land.ground(w,[[0,0]])
  const peak=land.elevation(0,0)
  assert(peak>.9&&peak<1.65)
  assert(Math.max(...Array.from({length:18},(_,i)=>land.elevation(.24*Math.cos(i),.24*Math.sin(i))))>peak+.12)
  const tint=colors()
  land.ground(w)
  assert.deepEqual(colors(),tint)
  apply(w,22,true)
  land.ground(w,[[0,0]])
  assert.deepEqual(land.snapshot().array,heights)
})
test('Deleting a desert river removes the derived green banks exactly',t=>{
  const land=scene(t),w=plain(4)
  const colors=()=>land.mesh.geometry.attributes.color.array.slice()
  land.ground(w)
  const initial=colors()
  land.paths([{type:'River',width:.35,linear:true,points:[[-4,0],[0,0],[0,4]]}])
  const bank=3*(159*321+151)
  assert(colors()[bank]<initial[bank]*.7)
  land.paths([])
  assert.deepEqual(colors(),initial)
})
