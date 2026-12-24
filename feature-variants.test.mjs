import {seafloorSites} from './dist/bed-scenery.js'
import {setup} from './worker-fixture.mjs'
import {Scene} from './dist/lib/three.module.min.js'
import {terrain} from './dist/terrain.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {brush,key,generate,validate} from './dist/world.js'
import {createStroke} from './dist/edit-stroke.js'
import {toolState} from './dist/tool-state.js'
import {groups} from './dist/biomes.js'
import {icebergs} from './dist/icebergs.js'
import {editCell,paintCell,rerollFeature} from './dist/layers.js'
import {landscapeScenery} from './dist/landscape-scenery.js'
import {groundField} from './dist/mesh-generation.js'
import {forestField} from './dist/forest.js'
import {segmentAt} from './dist/segments.js'
import {historyChange} from './dist/history-change.js'

const k='0,0'
function plain(base=0){
  const w=generate(5,'blank')
  for(const p of brush(0,0,3))w.cells[key(...p)]=base
  return w
}
function add(w,id,index,remove=false){
  const edit=editCell(w,k,id,remove,'Features',index)
  assert(paintCell(w,k,edit),edit.reason)
}
function scatter(w){
  const out=[]
  landscapeScenery(w.features[k].landscape,w,k,0,0,()=>.4,()=>true,true,(...args)=>out.push(args),1)
  return out
}
function click(map,biome,{segmentBrush=false,radius=0,moved=false,cancel=false}={}){
  const before=JSON.stringify(map),session={map,drag:{before,moved}}
  const mode=Object.assign(toolState(session),{category:'Features',biome,segmentBrush,radius})
  const calls=[],commit=(a,b)=>calls.push([a,b])
  const store={snapshot:()=>JSON.stringify(map),commit}
  const land={brushGround:()=>true,paths(){},scenery(){}}
  const overlay={clear(){},segmentIndex:()=>2}
  const tool=createStroke(session,mode,{land,redraw(){}},overlay,store,{style:{}})
  tool.stroke([0,0])
  tool.finish(cancel)
  assert.equal(calls.length,moved||cancel?0:1)
  if(calls.length)assert.deepEqual(calls[0],[before,JSON.stringify(map)])
}

test('Repeat clicks regenerate every feature and save the new version without rerolling the base terrain',()=>{
  const g=groundField()
  for(const id of groups.Features){
    const w=plain(id===51||id===53?7:id===14?4:id===54?2:0)
    add(w,id)
    const render=()=>{
      if(id===53)return seafloorSites(w,()=>.26,()=>false)
      if(id===51)return icebergs(w,()=>0)
      if(id>=41)return scatter(w)
      if(id===1){
        const out=[]
        forestField(w).visit((x,z,c)=>out.push([x,z,c]))
        return out
      }
      g.update(w,[[0,0]])
      return g.base.slice()
    }
    g.update(w)
    let old=render()
    for(let i=0;i<3;i++){
      click(w,id)
      const now=render()
      assert.notDeepEqual(now,old,'unchanged feature '+id)
      assert.equal(w.variants,undefined)
      assert.deepEqual(validate(JSON.parse(JSON.stringify(w))),w)
      old=now
    }
    add(w,id,undefined,true)
    assert(!w.features[k]?.variations)
  }
})

test('A segment reroll preserves other segments and stacked layers, including on undo and reload',()=>{
  const w=plain()
  for(const id of [1,35,42,48])add(w,id)
  const g=groundField()
  g.update(w)
  const ground=g.base.slice(),before=structuredClone(w),old=scatter(w)
  const selected=p=>['boulder','rockpile','cluster'].includes(p[0])&&segmentAt(p[2],p[4])===2
  click(w,48,{segmentBrush:true})
  const next=scatter(w)
  assert.notDeepEqual(next.filter(selected),old.filter(selected))
  assert.deepEqual(next.filter(p=>!selected(p)),old.filter(p=>!selected(p)))
  assert.deepEqual(w.features[k].landscape,before.features[k].landscape)
  assert.deepEqual(historyChange(w,before),{layer:'ground',cells:[[0,0]]})
  assert.deepEqual(scatter(before),old)
  assert.deepEqual(scatter(validate(JSON.parse(JSON.stringify(w)))),next)
  g.update(w,[[0,0]])
  assert.deepEqual(g.base,ground)
  add(w,48,2,true)
  assert(!w.features[k].variations)
  validate(w)
})

test('A seven-hex repeat is one edit. Passing over an existing feature or cancelling never shuffles it',()=>{
  const w=plain()
  for(const p of brush(0,0,1)){
    const cell=key(...p)
    paintCell(w,cell,editCell(w,cell,43,false,'Features'))
  }
  const original=structuredClone(w)
  click(w,43,{radius:1,moved:true})
  click(w,43,{radius:1,cancel:true})
  assert.deepEqual(w,original)
  click(w,43,{radius:1})
  assert.equal(Object.values(w.features).filter(f=>f.variations?.flowers?.[0]===1).length,7)
  const copy=structuredClone(w)
  copy.features[k].variations.flowers[2]=-1
  assert.throws(()=>validate(copy))
  copy.features[k].variations={bog:[1,0,0,0,0,0,0,0]}
  assert.throws(()=>validate(copy))
})

test('Small terrain features reroll locally and removal clears their saved overrides',()=>{
  const g=groundField()
  for(const id of [2,3,14,35,36,37,38,39,40]){
    const w=plain(id===14?4:0)
    g.update(w)
    for(let i=0;i<7;i++){
      add(w,id,i)
      g.update(w,[[0,0]])
      const old=g.base.slice()
      rerollFeature(w,k,id,i)
      validate(w)
      g.update(w,[[0,0]])
      assert(g.base.some((v,j)=>v!==old[j]),'unchanged '+id+' segment '+i)
      if(id===40)assert(g.pond.some((h,j)=>h===1&&Math.abs(j%321-160)<5&&Math.abs(Math.floor(j/321)-160)<5))
      add(w,id,i,true)
      assert(!w.features[k]?.variations)
    }
  }
})

test('A cached worker redraws the selected brush and matches a fresh load and undo',async t=>{
  const w=plain(),{run,land}=setup(t)
  for(const id of [35,43,48])add(w,id)
  const matrices=surface=>{
    const out=[]
    surface.mesh.parent.traverse(o=>{if(o.isInstancedMesh)out.push(o.instanceMatrix.array.slice())})
    return out
  }
  await run(()=>land.rebuild(w))
  const original=structuredClone(w),before=matrices(land)
  const base=land.snapshot().array.slice()
  for(const id of [48,35]){
    click(w,id)
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    const clean=terrain(new Scene())
    clean.rebuild(validate(JSON.parse(JSON.stringify(w))))
    assert.deepEqual(land.snapshot().array,clean.snapshot().array)
    assert.deepEqual(matrices(land),matrices(clean))
    assert.notDeepEqual(matrices(land),before)
    if(id===48)assert.deepEqual(land.snapshot().array,base)
    else assert.notDeepEqual(land.snapshot().array,base)
  }
  await run(()=>land.replay(original,historyChange(w,original)))
  assert.deepEqual(land.snapshot().array,base)
  assert.deepEqual(matrices(land),before)
})
