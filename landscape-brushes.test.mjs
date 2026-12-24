import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,brush,key,validate} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {landscapes,landscapeIds,featureFamilies} from './dist/landscape-brushes.js'
import {landscapeScenery} from './dist/landscape-scenery.js'
import {groundField} from './dist/mesh-generation.js'
import {segmentAt} from './dist/segments.js'
import {optionPanel,optionTrigger} from './dist/brush-options.js'
import {toolState} from './dist/tool-state.js'
import {groups} from './dist/biomes.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'
import {setup} from './worker-fixture.mjs'

const k='0,0'
function plain(){
  const w=generate(5,'blank')
  for(const p of brush(0,0,4))w.cells[key(...p)]=0
  return w
}
function change(w,id,index,level=2,remove=false){
  const edit=editCell(w,k,id,remove,'Features',index,0,0,{[id]:level})
  assert(!edit.reason,edit.reason)
  assert(paintCell(w,k,edit))
}

test('Every landscape tile has three distinct previews, remembers its setting and supports segments',()=>{
  const mode=toolState({})
  Object.assign(mode,{category:'Features',segmentBrush:true})
  assert.deepEqual(Object.values(featureFamilies).flat().sort((a,b)=>a-b),[...groups.Features].sort((a,b)=>a-b))
  for(const id of landscapeIds){
    mode.biome=id
    mode.landscapeLevels[id]=3
    assert(mode.segmentMode())
    assert.equal(mode.terrainName(id),landscapes[id][1])
    const html=optionPanel(id,mode)
    assert.match(html,/data-value="2" aria-pressed="true"/)
    assert.equal(new Set(html.match(/<svg[^]*?<\/svg>/g)).size,3,mode.terrainName(id))
    assert.doesNotMatch(html,/undefined|NaN/)
    assert.ok(optionTrigger(id,mode))
    assert.equal(optionTrigger(id,{...mode,removeFeature:true}),'')
  }
})

test('Painted layers survive a save and erase independently of canopy, mountains and adjacent segments',()=>{
  const w=plain()
  change(w,3)
  change(w,1)
  const before=structuredClone(w.features[k])
  for(const id of landscapeIds){
    change(w,id)
    change(w,id,3,3)
    change(w,id,1,2,true)
    assert.deepEqual(w.features[k].landscape[landscapes[id][0]],[1,2,0,2,3,2,2,2])
  }
  const copy=JSON.parse(JSON.stringify(w))
  validate(copy)
  for(const id of landscapeIds)change(copy,id,undefined,2,true)
  assert.deepEqual(copy.features[k],before)
  assert.equal(copy.cells[k],0)
  assert.equal(Object.keys(w.features[k].landscape).length,19)
  assert(editCell(w,k,22).reason)
  assert(!editCell(w,'10,10',35,false,'Features').reason)
  for(const invalid of [{ridge:[0,1]},{ridge:[1,0,0,1,4,0,1,1]},{bogus:[1,1,1,1,1,1,1,1]}]){
    w.features[k].landscape=invalid
    assert.throws(()=>validate(w))
  }
})

test('Landforms affect real vertices and removing a brush restores the exact terrain',()=>{
  const w=plain(),g=groundField()
  g.update(w)
  const base=g.base.slice()
  for(const id of [35,36,37,38,39,40]){
    change(w,id)
    g.update(w,[[0,0]])
    const delta=g.base.filter((h,i)=>h!==base[i]).length
    assert(delta>4,landscapes[id][0])
    if([35,37,38,39].includes(id))assert(g.base.some((h,i)=>h>base[i]+.1))
    if([36,38,40].includes(id))assert(g.base.some((h,i)=>h<base[i]-.1))
    change(w,id,undefined,2,true)
    g.update(w,[[0,0]])
    assert.deepEqual(g.base,base)
  }
  for(let i=0;i<7;i++){
    change(w,40,i,1)
    g.update(w,[[0,0]])
    assert(g.depthBelow.some((d,j)=>d>0&&base[j]>0),'pond in segment '+i)
    change(w,40,i,1,true)
  }
})

test('Scenery is deterministic and avoids blocked or submerged positions',()=>{
  const w=plain()
  for(const id of landscapeIds.filter(id=>id>=41)){
    w.cells[k]=id===54?2:0
    change(w,id,2,3)
    function render(models,blocked=false,y=.36){
      const calls=[]
      landscapeScenery(w.features[k].landscape,w,k,0,0,()=>y,()=>!blocked,models,(...args)=>calls.push(args),1)
      return calls
    }
    for(const models of [false,true]){
      const parts=render(models)
      assert(parts.length,landscapes[id][0])
      assert.deepEqual(parts,render(models))
      assert(parts.every(p=>p.slice(1).every(Number.isFinite)))
      assert(parts.every(p=>segmentAt(p[2],p[4])===2))
      assert.deepEqual(render(models,true),[])
      assert.deepEqual(render(models,false,.01),[])
    }
    change(w,id,2,3,true)
  }
})

test('Incremental worker edits match a fresh build with overlapping rock, wetland and vegetation brushes',async t=>{
  const {land,run}=setup(t),w=plain()
  await run(()=>land.rebuild(w))
  const matrices=m=>{
    const out=[]
    m.mesh.parent.traverse(o=>{if(o.isInstancedMesh)out.push(o.instanceMatrix.array)})
    return out
  }
  for(const remove of [false,true]){
    for(const id of [40,42,43,46,48,49,50])change(w,id,undefined,2,remove)
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    const clean=terrain(new Scene())
    clean.rebuild(w)
    assert.deepEqual(land.snapshot().array,clean.snapshot().array)
    assert.deepEqual(land.mesh.geometry.attributes.color.array,clean.mesh.geometry.attributes.color.array)
    assert.deepEqual(matrices(land),matrices(clean))
  }
})
