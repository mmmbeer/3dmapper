import test from 'node:test'
import assert from 'node:assert/strict'
import {brush,generate,key,center,hex,validate} from './dist/world.js'
import {segments,anchors,segmentAt,localSegment} from './dist/segments.js'
import {editCell,paintCell,wooded,landform} from './dist/layers.js'
import {farmland} from './dist/parcels.js'
import {editHistory} from './dist/history.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'

function plain(id=0){
  const w=generate(83,'blank')
  for(const c of brush(0,0,3))w.cells[key(...c)]=id
  return w
}
const k='0,0'
function edit(w,id,i,remove=false){
  const changed=paintCell(w,k,editCell(w,k,id,remove,'Features',i))
  validate(JSON.parse(JSON.stringify(w)))
  return changed
}
test('The visible polygons and picking agree on seven equal areas in map coordinates',()=>{
  for(const [i,poly] of segments.entries()){
    let area=0
    const [u,v]=anchors[i]
    for(const [j,[x,z]] of poly.entries()){
      const [a,b]=poly[(j+1)%poly.length]
      area+=(x*b-z*a)/2
      assert.equal(segmentAt(.99*x+.01*u,.99*z+.01*v),i)
    }
    assert(Math.abs(area-3*Math.sqrt(3)/14)<1e-9)
    for(const [q,r] of brush(-2,3,4)){
      const [x,z]=center(q,r)
      assert.equal(localSegment(key(q,r),x+u,z+v),i)
      assert.equal(key(...hex(x+u,z+v)),key(q,r))
    }
  }
})
test('Forest patches coexist with relief, leave adjacent farmland open and undo as a stroke',()=>{
  const w=plain(),h=editHistory(),before=JSON.stringify(w)
  for(const i of [3,0,1])assert(edit(w,1,i))
  assert(!edit(w,1,3))
  assert(edit(w,2,3))
  assert(edit(w,3,3))
  assert(edit(w,2,2))
  assert(!edit(w,2,3,true))
  assert.equal(landform(w,k,...anchors[3]),3)
  assert.equal(landform(w,k,...anchors[2]),2)
  assert.equal(landform(w,k,...anchors[4]),0)
  const available=farmland(w)
  anchors.forEach((p,i)=>{
    assert.equal(wooded(w,k,...p),[0,1,3].includes(i))
    assert.equal(available(p),![0,1,3].includes(i))
  })
  const after=JSON.stringify(w)
  h.commit(before,after)
  assert.deepEqual(h.step(false,after),JSON.parse(before))
  assert.deepEqual(h.step(true,before),w)
  assert(edit(w,1,3,true))
  assert(!wooded(w,k,...anchors[3]))
  assert.equal(landform(w,k,...anchors[3]),3)
  assert(edit(w,1,undefined,true))
  assert.deepEqual(w.features[k],{peaks:8,hills:4})
  assert(edit(w,2))
  assert.deepEqual(w.features[k],{relief:2})
})
test('Clear individual segments of old and new forests and refill without losing the base',()=>{
  for(const id of [0,1,8,10,11]){
    const w=plain(id)
    if(!id)edit(w,1)
    assert(edit(w,1,4,true))
    anchors.forEach((p,i)=>assert.equal(wooded(w,k,...p),i!==4))
    if(id===0)assert(farmland(w)(anchors[4]))
    assert(edit(w,1,4))
    assert(!w.features[k].gaps)
    for(let i=0;i<7;i++)assert(edit(w,1,i,true))
    assert(!wooded(w,k))
    assert(edit(w,1,2))
    assert(edit(w,1))
    assert(!w.features[k].groves)
    assert(paintCell(w,k,editCell(w,k,7)))
    assert(!w.features[k])
    assert(!edit(w,1,4))
  }
})
test('Oases require flat desert and invalid or incompatible segment data is rejected',()=>{
  const w=plain(4)
  assert(edit(w,14,2))
  assert(!edit(w,3,2))
  assert(edit(w,3,1))
  assert(!edit(w,14,1))
  assert(!edit(w,22))
  assert.equal(landform(w,k,...anchors[2]),14)
  assert(paintCell(w,k,editCell(w,k,0,false,'Land')))
  assert.deepEqual(w.features[k],{peaks:2})
  assert(!edit(w,14,1))
  for(const f of [{groves:128},{groves:-1},{gaps:1},{forest:true,gaps:127},
    {groves:1,forest:true},{hills:2,peaks:2},{pools:1},{hills:1.5},{groves:true}]){
    assert.throws(()=>validate({...w,features:{[k]:f}}))
  }
})
test('Grove edges soften locally while relief stays independent and survives reload',t=>{
  const prior=globalThis.document
  t.after(()=>{globalThis.document=prior})
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(t,k)=>t[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const scene=new Scene(),land=terrain(scene),w=plain()
  land.rebuild(w)
  const base=land.snapshot().array,colors=land.mesh.geometry.attributes.color.array.slice()
  edit(w,1,1)
  land.ground(w,[[0,0]])
  land.paths(w.paths)
  land.scenery()
  assert.deepEqual(land.snapshot().array,base)
  const painted=land.mesh.geometry.attributes.color.array
  const [u,v]=anchors[1]
  function inPatch(x,z){
    assert(Math.hypot(x-u,z-v)<.67,'a single grove must stay near the brush')
    return key(...hex(x,z))===k&&segmentAt(x,z)===1
  }
  let core=0,edge=0,trunks=0,fringe=0
  for(let j=0;j<base.length;j+=3)if(colors[j]!==painted[j]){
    if(inPatch(base[j],base[j+2]))core++
    else edge++
  }
  assert(core>3&&edge>0)
  scene.traverse(m=>{
    if(m.geometry?.type!=='CylinderGeometry'||!m.isInstancedMesh)return
    for(let j=0;j<m.count;j++){
      const a=m.instanceMatrix.array,x=a[j*16+12],z=a[j*16+14]
      if(inPatch(x,z))trunks++
      else fringe++
    }
  })
  assert(trunks>=7&&fringe>0&&fringe<trunks)
  edit(w,3,4)
  const before=land.elevation(...anchors[4])
  land.ground(w,[[0,0]])
  assert(land.elevation(...anchors[4])>before+.3)
  const edited=land.snapshot().array
  land.ground(validate(JSON.parse(JSON.stringify(w))))
  assert.deepEqual(land.snapshot().array,edited)
  const desert=plain(4)
  edit(desert,14,1)
  land.ground(desert)
  assert(land.elevation(.6,0)<.01)
  assert(land.elevation(-.6,0)>.2)
})
