import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {generate,brush,key,validate} from './dist/world.js'
import {optionPanel} from './dist/brush-options.js'
import {editCell,paintCell,rerollFeature,validFeatures} from './dist/layers.js'
import {landscapeScenery} from './dist/landscape-scenery.js'
import {unpackModels} from './dist/models.js'
import {regionalMap} from './dist/regional-map.js'
import {setup} from './worker-fixture.mjs'

const pack=name=>unpackModels(new Uint8Array(readFileSync(new URL('./dist/'+name+'.bin',import.meta.url))).buffer)
const available=name=>existsSync(new URL('./dist/'+name+'.bin',import.meta.url))
const models=available('outcrops')?pack('outcrops'):null
const packTest=models?test:test.skip
const cell='0,0'
function paint(w,id,index,remove=false,k=cell){
  const edit=editCell(w,k,id,remove,'Features',index)
  assert(paintCell(w,k,edit),edit.reason)
}
function placements(w,height){
  const out=[]
  landscapeScenery(w.features[cell].landscape,w,cell,0,0,height,()=>true,models,(...p)=>out.push(p),1)
  return out
}

packTest('The two cave arches and six crystal models have valid indexed geometry and colors',()=>{
  assert.deepEqual(Object.values(models).flatMap(g=>g.userData.fairway).sort(),[1133,1134,1135,1136,1137,1618,6538,6880])
  for(const g of Object.values(models)){
    assert(g.index.array.every(i=>i<g.attributes.position.count))
    assert(g.index.count>0&&g.index.count%3===0)
    assert(g.attributes.normal.array.every(Number.isFinite))
    assert(g.attributes.color.array.every(v=>v>=0&&v<=1))
  }
})

test('Caves follow local relief and point downhill. Repainting does not destroy the entrance',()=>{
  const w=generate(52,'blank')
  w.cells[cell]=5
  assert.match(editCell(w,cell,54,false,'Features').reason,/hill or mountain/)
  paint(w,2,3)
  assert(editCell(w,cell,54,false,'Features',1).reason)
  paint(w,54,3)
  const slope=(x,z)=>1.5-.42*x+.23*z
  const before=placements(w,slope)
  assert.equal(before.length,1)
  const angle=before[0][8]
  assert(Math.abs(angle-Math.atan2(.42,-.23))<1e-6)
  paint(w,2,3,true)
  assert.deepEqual(placements(validate(structuredClone(w)),slope),[])
  paint(w,3,3)
  assert.deepEqual(placements(w,slope),before)
  paint(w,54,3,true)
  assert.equal(w.features[cell].peaks,8)
})

test('Worker animates outcrops and prints the live sites with or without local models',async t=>{
  const {land,run}=setup(t),w=generate(4321,'blank')
  const detailed=models&&available('landscape')
  if(detailed)land.setModels({...pack('landscape'),...models})
  for(const p of brush(0,0,4))w.cells[key(...p)]=0
  w.cells[cell]=3
  paint(w,54)
  paint(w,55,undefined,false,'1,0')
  paint(w,56,undefined,false,'-1,0')
  const originalIndex=land.mesh.geometry.index.array.slice()
  await run(()=>land.rebuild(w))
  const walls=land.atmosphereSites.objects.find(m=>m.name==='Cave walls')
  assert(walls?.geometry.attributes.position.array.every(Number.isFinite))
  const altered=land.mesh.geometry.index.array.reduce((n,v,i)=>n+(v!==originalIndex[i]),0)
  assert(altered>0&&altered<120)
  const {outcrops}=land.cartography()
  assert.deepEqual(new Set(outcrops.map(m=>m.name)),new Set(['cave','crystals','floating']))
  for(const mesh of outcrops){
    assert(mesh.instanceMatrix.array.every(Number.isFinite))
    if(detailed&&mesh.name!=='floating')assert.equal(mesh.geometry,models[mesh.geometry.name])
  }
  const cam=new PerspectiveCamera(32,1.5,.2,350)
  cam.position.set(0,9,8);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const marks=()=>regionalMap(w,{land,cam,W:1200,H:800}).marks.filter(m=>['cave','crystals','floating'].includes(m.type))
  const printed=marks()
  assert.equal(printed.length,outcrops.reduce((n,m)=>n+m.count,0))
  const rock=outcrops.find(m=>m.name==='floating'),a=rock.instanceMatrix.array
  assert.equal(rock.material.depthWrite,false)
  assert.equal(rock.material.depthTest,true)
  assert(rock.layers.isEnabled(1))
  const original=a.slice()
  land.motion.update(2)
  assert.notDeepEqual(a,original)
  for(let i=0;i<a.length;i+=16)assert(a[i+13]>land.elevation(a[i+12],a[i+14])+.1)
  assert.deepEqual(marks(),printed)
  for(const [id,k] of [[54,cell],[55,'1,0'],[56,'-1,0']])paint(w,id,undefined,true,k)
  await run(()=>{land.brushGround(w);land.paths(w.paths)})
  assert.deepEqual(land.cartography().outcrops,[])
  assert.deepEqual(marks(),[])
  assert.deepEqual(land.mesh.geometry.index.array,originalIndex)
  assert(!land.atmosphereSites.objects.includes(walls))
})

packTest('Cave arches are recessed and their footprint shortens on steep faces',()=>{
  const w=generate(71,'blank')
  w.cells[cell]=3
  for(const index of [undefined,2]){
    paint(w,54,index)
    for(const slope of [.35,1.5,3]){
      const height=(x,z)=>5-slope*z
      const [[name,,x,y,z,width,h,depth]]=placements(w,height)
      assert(width<(index===undefined?.46:.3))
      assert(depth*slope<=.57*width)
      const pos=models[name].attributes.position
      let buried=0
      for(let i=0;i<pos.count;i++){
        if(y+h*pos.getY(i)<height(x,z+depth*pos.getZ(i)))buried++
      }
      assert(buried>.85*pos.count)
    }
    paint(w,54,index,true)
  }
})

for(const [id,field] of [[55,'crystalCount'],[56,'floatingCount']]){
  test(field+' supports random rerolls, fixed quantities, save and independent segment edits',()=>{
    const w=generate(123,'blank'),height=()=>1
    w.cells[cell]=0
    const panel=optionPanel(id,{landscapeLevels:{[field]:3}})
    assert.match(panel,/data-count data-value="3" aria-pressed="true"/)
    assert.match(panel,/>Random</)
    const set=count=>paintCell(w,cell,editCell(w,cell,id,false,'Features',undefined,0,0,{[field]:count}))
    assert(set(0))
    let previous=0
    for(let n=0;n<12;n++){
      const batch=placements(w,height)
      assert(batch.length>=1&&batch.length<=4)
      assert.notEqual(batch.length,previous)
      assert.deepEqual(batch,placements(validate(structuredClone(w)),height))
      previous=batch.length
      rerollFeature(w,cell,id)
    }
    for(let n=1;n<=4;n++){
      assert(set(n))
      assert(!set(n))
      const batch=placements(w,height)
      assert.equal(batch.length,n)
      if(id===55)assert(batch.every(([model])=>/^crystal[C-F]$/.test(model)))
      rerollFeature(w,cell,id)
      const next=placements(w,height)
      assert.equal(next.length,n)
      assert.notDeepEqual(next,batch)
      assert.deepEqual(next,placements(validate(structuredClone(w)),height))
    }
    assert(!validFeatures(0,{...w.features[cell],[field]:5}))
    assert(!validFeatures(0,{[field]:1}))
    assert(set(0))
    assert(!(field in w.features[cell]))
    paint(w,id,undefined,true)
    paint(w,id,4)
    assert.equal(placements(w,height).length,1)
    paint(w,id,3)
    assert.equal(placements(w,height).length,2)
    assert(set(1))
    assert.equal(placements(w,height).length,1)
    paint(w,id,undefined,true)
    assert(!w.features[cell])
  })
}
