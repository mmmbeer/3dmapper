import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera} from './dist/lib/three.module.min.js'
import {readTile,packTile} from './tools/scenery/path-glb.mjs'
import {kit} from './dist/optional-kit.js'
import {existsSync} from 'node:fs'
const packed=kit.stone?test:test.skip
const detailed=kit.gate&&existsSync(new URL('./dist/landscape.bin',import.meta.url))?test:test.skip
import {catalog,kitCatalog,unpackTile,loadKit} from './dist/path-models.js'
import {tilesAlong,paving,cropSurface,defaultScale} from './dist/paving.js'
import {roadNetwork,resurface} from './dist/roads.js'
import {validate,generate} from './dist/world.js'
const clear=()=>false,flat=()=>.42
const path=kind=>({kind,type:'Road',width:.25,linear:true,points:[[-2,0],[2,0]]})
const world={cells:{}}
const tiles=(kind,h=flat,wet=clear,bridges=[])=>tilesAlong(roadNetwork([path(kind)]).strokes[0],world,h,wet,bridges)
packed('Packed Fairway geometry has complete faces, valid references and unit-box relief',()=>{
  assert.deepEqual(Object.keys(kit),Object.keys(kitCatalog))
  assert.equal(kit.dirt.source,5945)
  for(const [kind,tile] of Object.entries(kit)){
    assert.equal(tile.tri.length,kitCatalog[kind].faces*3)
    assert.equal(tile.source,kitCatalog[kind].id)
    assert.deepEqual(unpackTile(packTile(tile)),tile)
    assert.throws(()=>unpackTile(packTile(tile).slice(0,-2)))
    for(let i=0;i<3;i++){
      const values=tile.xyz.filter((_,j)=>j%3===i)
      assert.equal(Math.min(...values),0)
      assert.equal(Math.max(...values),65535)
    }
  }
  assert.throws(()=>readTile(new ArrayBuffer(32)))
})
test('Four surfaces survive map validation. Snow appears on high stone roads and snowfields',()=>{
  const map=generate(8,'blank')
  map.paths=Object.keys(catalog).map(path)
  assert.deepEqual(validate(map).paths,map.paths)
  assert(tiles('stone').every(t=>t.kind==='stone'))
  assert(tiles('stone',()=>2.3).every(t=>t.kind==='stone'))
  assert(tiles('stone',()=>3.4).every(t=>t.kind==='snow'))
  world.climate={equator:0}
  assert(tiles('stone',()=>3.4).every(t=>t.kind==='stone'))
  delete world.climate
  world.cells['0,0']=5
  assert(tiles('stone').some(t=>t.kind==='snow'))
  assert(tiles('gravel').every(t=>t.kind==='gravel'))
  assert(tiles('snow').every(t=>t.kind==='snow'))
  for(const kind of ['trail','cart'])assert(tiles(kind).length>0)
})
test('Bends share sections, heights track the slope and paving gives way at bridges and water',()=>{
  const height=(x,z)=>.5+x*.08+z*.04
  const all=tiles('dirt',height)
  assert(all.length>15)
  for(let i=1;i<all.length;i++){
    const {start,mid}=all[i]
    assert.equal(all[i-1].end,start)
    assert.equal(mid.h,height(mid.x,mid.z))
    assert.notEqual(mid.left,mid.right)
  }
  const clipped=tiles('dirt',height,x=>x>1.4,[{x:0,z:0,angle:Math.PI/2,len:.64,width:.2}])
  assert(clipped.length>0&&clipped.length<all.length)
  assert(clipped.every(t=>Math.abs(t.mid.x)>.32&&t.end.x<=1.4))
})
packed('Paving uses the bundled mesh, drops detail at far zoom and disposes cleanly',()=>{
  const scene=new Scene(),cam=new PerspectiveCamera(35,1,.1,400)
  const layer=paving(scene,roadNetwork([path('dirt')]),world,flat,clear,[])
  const meshes=layer.group.children
  assert(meshes.length&&meshes.every(m=>m.userData.source===5945&&m.geometry.instanceCount>0))
  cam.position.z=200
  layer.update(cam,500)
  assert(meshes.every(m=>!m.visible))
  cam.position.z=2
  layer.update(cam,500)
  assert(meshes.every(m=>m.visible))
  layer.dispose()
  assert.equal(scene.children.length,0)
})

import {castleGate,unpackModels} from './dist/models.js'
import {readFileSync} from 'node:fs'
test('Build-time GLB packing recognizes all five catalog counts and keeps the castle upright',()=>{
  for(const [kind,{faces,id}] of Object.entries(kitCatalog)){
    const gate=kind==='gate'
    const points=new Float32Array([0,0,0,1,0,0,.5,gate?.95:.03,gate?.444:1])
    const index=new Uint16Array(faces*3)
    for(let i=0;i<index.length;i++)index[i]=i%3
    const json=JSON.stringify({meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
      accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3},{bufferView:1,componentType:5123,type:'SCALAR',count:index.length}],
      bufferViews:[{buffer:0,byteLength:points.byteLength},{buffer:0,byteOffset:points.byteLength,byteLength:index.byteLength}]})
    const size=Math.ceil(json.length/4)*4,bytes=index.byteLength+points.byteLength
    const doc=new ArrayBuffer(28+size+bytes)
    new Uint32Array(doc,0,5).set([0x46546c67,2,doc.byteLength,size,0x4e4f534a])
    new Uint8Array(doc,20,size).set(new TextEncoder().encode(json.padEnd(size)))
    new Uint32Array(doc,20+size,2).set([bytes,0x004e4942])
    new Float32Array(doc,28+size,9).set(points)
    new Uint16Array(doc,28+size+points.byteLength).set(index)
    const data=readTile(doc)
    assert.equal(data.kind,kind)
    assert.equal(data.source,id)
    assert.deepEqual(unpackTile(packTile(data)),data)
    if(gate){
      const model=castleGate(data)
      assert.deepEqual(model.userData.fairway,[6197])
      assert.equal(model.attributes.position.getY(2),1)
      model.dispose()
    }
  }
})

import {terrain} from './dist/terrain.js'
import {editHistory} from './dist/history.js'
test('Changing scale enlarges detail without moving the road edges. Spacing is varied and reproducible',()=>{
  const road=roadNetwork([path('stone')]).strokes[0]
  const run=scale=>tilesAlong(road,world,flat,clear,[],18000,scale)
  const before=run(1),after=run(defaultScale)
  assert(after.length<before.length*.55)
  assert.deepEqual(after,run(defaultScale))
  assert.deepEqual(after[0].start,before[0].start)
  assert.deepEqual(after.at(-1).end,before.at(-1).end)
  assert(new Set(after.map(t=>(t.end.x-t.start.x).toFixed(3))).size>8)
})
packed('Cropped surfaces retain their edges',()=>{
  for(const kind of ['stone','snow','gravel']){
    const raw=kit[kind],big=cropSurface(raw,defaultScale)
    assert(big.tri.length<raw.tri.length)
    assert(big.tri.every(i=>i<big.xyz.length/3))
    assert(big.xyz.some((v,i)=>i%3===0&&v===65535))
    assert(big.xyz.some((v,i)=>i%3===0&&v===0))
  }
})
packed('Existing roads use the bundled geometry on first render, through edits, reload and resizing',()=>{
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(obj,k)=>obj[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  globalThis.Path2D=class{moveTo(){}lineTo(){}}
  const scene=new Scene(),land=terrain(scene),map=generate(572,'blank')
  for(let i=-4;i<5;i++)for(let j=-4;j<5;j++)map.cells[i+','+j]=0
  map.paths=['dirt','stone','snow','cart','trail','gravel'].map((kind,i)=>({...path(kind),points:[[-2,i*.32-1],[2,i*.32-1]]}))
  delete map.paths[0].kind
  const before=JSON.stringify(map.paths)
  const layer=()=>scene.getObjectByName('Road surfaces')
  const geo=kind=>layer().children.find(m=>m.name==='Paving '+kind)
  land.rebuild(map)
  const first=layer()
  for(const k of ['stone','snow','gravel','dirt','trail','cart'])assert.equal(geo(k).userData.source,catalog[k]?.id??5945)
  assert.equal(JSON.stringify(map.paths),before)
  const n=geo('stone').geometry.instanceCount
  land.setPavingScale(4)
  assert(!scene.children.includes(first))
  assert(geo('stone').geometry.instanceCount<n)
  map.paths.push({...path('stone'),points:[[0,-2],[0,2]]})
  land.paths(map.paths)
  land.rebuild(validate(JSON.parse(JSON.stringify(map))))
  assert.equal(geo('stone').userData.source,5855)
  assert.equal(scene.children.filter(m=>m.name==='Road surfaces').length,1)
  delete globalThis.document
  delete globalThis.Path2D
})
detailed('A saved walled city uses the included Knights gate at every entrance without browser storage',()=>{
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(obj,k)=>obj[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  globalThis.Path2D=class{moveTo(){}lineTo(){}}
  try{
    const scene=new Scene(),land=terrain(scene),map=generate(931,'blank')
    for(let i=-4;i<5;i++)for(let j=-4;j<5;j++)map.cells[i+','+j]=0
    map.paths=[path('stone')]
    map.villages=[[0,0,'City',true]]
    land.setPavingScale(2.4)
    land.rebuild(map)
    const bytes=readFileSync(new URL('./dist/landscape.bin',import.meta.url))
    land.setModels(unpackModels(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)))
    const gates=[]
    scene.traverse(m=>{if(m.geometry?.name==='gate')gates.push(m)})
    assert.equal(gates.length,1)
    assert.deepEqual(gates[0].geometry.userData.fairway,[6197])
    assert.equal(gates[0].geometry.index.count,2210*3)
    assert(land.plan.gates.length>=2)
    assert.equal(gates[0].count,land.plan.gates.length)
  }finally{
    delete globalThis.document
    delete globalThis.Path2D
  }
})
packed('A partial or duplicate pack cannot silently replace the built-in surfaces',()=>{
  const parts=Object.values(kit).map(t=>Buffer.from(packTile(t)).toString('base64'))
  assert.throws(()=>loadKit(parts.slice(0,-1)))
  assert.throws(()=>loadKit([...parts,parts[0]]))
  assert.deepEqual(loadKit(parts),kit)
})
test('Resurfacing a saved route keeps the shape and width with a single undo and redo',()=>{
  const w=generate(),history=editHistory(),before=JSON.stringify(w)
  const road=roadNetwork(w.paths).strokes[0]
  assert(resurface(w.paths,road,'gravel'))
  assert(!resurface(w.paths,road,'snow'))
  const after=JSON.stringify(validate(w))
  const next=roadNetwork(w.paths).strokes[0]
  assert.deepEqual(next.samples,road.samples)
  assert.equal(next.width,road.width)
  assert.equal(next.kind,'gravel')
  history.commit(before,after)
  assert.equal(JSON.stringify(history.step(false,after)),before)
  assert.equal(JSON.stringify(history.step(true,before)),after)
})
