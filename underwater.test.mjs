import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {generate,validate,center} from './dist/world.js'
import {editCell,paintCell,rerollFeature,landform} from './dist/layers.js'
import {bedNames,onWater,onLand} from './dist/bed-brushes.js'
import {groups} from './dist/biomes.js'
import {toolState} from './dist/tool-state.js'
import {toolOptions} from './dist/palette-options.js'
import {optionPanel} from './dist/brush-options.js'
import {seafloorSites} from './dist/bed-scenery.js'
import {reefColonies} from './dist/reef-sites.js'
import {setup} from './worker-fixture.mjs'
import {createStroke} from './dist/edit-stroke.js'
import {segmentAt} from './dist/segments.js'
const k='0,0'
function apply(w,id,remove=false,index,level=2){
  const e=editCell(w,k,id,remove,'Features',index,id===3?level:0,0,{[id]:level})
  assert(!e.reason,e.reason)
  assert(paintCell(w,k,e))
}

test('Feature badges match the actual brushes on plain land and every water base',()=>{
  const m=Object.assign(toolState({}),{category:'Features'})
  const html=toolOptions(m,{})
  for(const id of groups.Features){
    const card=html.split('data-biome="'+id+'"')[1].split('</button>')[0]
    assert.equal(card.includes('class="dry"'),onLand(id))
    assert.equal(card.includes('class="wet"'),onWater(id))
    const w=generate(312,'blank')
    for(const base of [7,18,19,20,id===14?4:0]){
      w.cells[k]=base
      assert.equal(!editCell(w,k,id,false,'Features').reason,base===0||base===4?onLand(id):onWater(id),id+' on '+base)
    }
  }
  assert.match(html,/Kelp forest/)
  assert.match(optionPanel(53,m),/Sparse.*Medium.*Dense/s)
  for(const category of ['Land','Coast','Features']){
    m.category=category
    const page=toolOptions(m,{})
    assert.match(page,/>Water<\/button>/)
    assert.doesNotMatch(page,/climateOpen|>Coast</)
  }
  const file=readFileSync('dist/index.html','utf8')
  assert.match(file,/id="name"[^]*?id="mapSettings"[^]*?id="saved"/)
  assert.doesNotMatch(file,/id="files"[^]*?id="mapSettings"[^]*?id="restore"/)
})

test('Submerged features stack, persist through changing depth and erase independently',()=>{
  const w=generate(72,'blank')
  for(const id of Object.keys(bedNames).map(Number)){
    apply(w,id,false,3)
    rerollFeature(w,k,id,3)
    assert.deepEqual(validate(structuredClone(w)),w)
  }
  const before=structuredClone(w.features[k])
  for(const id of [19,18,20,7]){
    assert(paintCell(w,k,editCell(w,k,id,false,'Coast')))
    assert.equal(landform(w,k),id)
    assert.deepEqual(w.features[k],before)
  }
  for(const id of Object.keys(bedNames).map(Number))apply(w,id,true,3)
  assert(!w.features[k])
  apply(w,53)
  assert(paintCell(w,k,editCell(w,k,51,false,'Features')))
  assert(paintCell(w,k,editCell(w,k,51,true,'Features')))
  assert(w.features[k].bed.kelp)
  const bad=structuredClone(w)
  bad.features[k].bed.kelp[1]=7
  assert.throws(()=>validate(bad))
  assert(paintCell(w,k,editCell(w,k,0,false,'Land')))
  assert(!w.features[k])
  validate(w)
})

test('Coral tracks curved shorelines and thins toward the abyss and the tideline',()=>{
  const w=generate(22,'blank')
  w.cells[k]=20
  const densities=[.063,.13,.25,.48,.65,.79].map(()=>0)
  const distance=(x,z)=>.55+z+.66*x*x
  let coastal=0,random=0,count=0,plain=0
  for(let seed=0;seed<60;seed++){
    w.seed=seed
    for(const [i,d] of [.063,.13,.25,.48,.65,.79].entries())
      densities[i]+=reefColonies(w,k,()=>d,()=>false).length
    for(const p of reefColonies(w,k,()=>.25,()=>false,distance)){
      coastal+=Math.abs(distance(p.x,p.z)-.56);count++
    }
    for(const p of reefColonies(w,k,()=>.25,()=>false)){
      random+=Math.abs(distance(p.x,p.z)-.56);plain++
    }
  }
  assert.equal(densities[0]+densities[5],0)
  assert(densities[1]<densities[2]&&densities[2]>densities[3]&&densities[3]>densities[4],String(densities))
  assert(coastal/count<.67*random/plain,JSON.stringify({coastal:coastal/count,plain:random/plain}))
})

test('Kelp respects density, segment masks, shallow clearance and harbor exclusions',()=>{
  const w=generate(113,'blank')
  const sizes=[]
  for(const level of [1,2,3]){
    apply(w,53,false,2,level)
    const sites=seafloorSites(w,()=>.33,()=>false).get(k)
    sizes.push(sites.length)
    for(const p of sites){
      assert.equal(segmentAt(p.x,p.z),2)
      assert(p.height>0&&p.height<p.bed-.035)
    }
  }
  assert(sizes[0]<sizes[1]&&sizes[1]<sizes[2])
  apply(w,53)
  const forest=()=>seafloorSites(w,()=>.33,()=>false).get(k)
  const original=forest()
  assert(seafloorSites(w,()=>.78,()=>false).get(k).length<original.length)
  apply(w,53,true,0)
  assert.deepEqual(forest(),original.filter(p=>segmentAt(p.x,p.z)!==0))
  assert.equal(seafloorSites(w,()=>.05,()=>false).size,0)
  assert.equal(seafloorSites(w,()=>.35,()=>true).size,0)
})

test('Underwater strokes change rendered relief and instances without raising land or rebuilding roads',async t=>{
  const {land,run,sent}=setup(t),map=generate(172,'blank')
  map.cells[k]=7
  await run(()=>land.rebuild(map))
  const session={map},mode=Object.assign(toolState(session),{category:'Features'})
  const store={snapshot:()=>JSON.stringify(map),commit(){}}
  globalThis.requestAnimationFrame=()=>1
  globalThis.cancelAnimationFrame=()=>{}
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame})
  const draw=createStroke(session,mode,{land,redraw(){}},{clear(){}},store,{style:{}})
  function stroke(id,remove=false){
    mode.biome=id;mode.removeFeature=remove
    session.drag={before:store.snapshot()}
    draw.stroke(center(0,0));draw.finish()
  }
  const calls=sent.length,attr=land.mesh.geometry.attributes
  const original=attr.floorDrop.array.slice(),base=attr.position.array.slice()
  for(const id of [2,3,35,36,37,38,39]){
    stroke(id)
    const change=[]
    attr.floorDrop.array.forEach((d,i)=>{if(d!==original[i])change.push(original[i]-d)})
    assert(change.length>4&&change.every(Number.isFinite),id+' relief')
    if(id===36||id===38)assert(Math.min(...change)<-.04)
    if(id!==36)assert(Math.max(...change)>.035)
    assert.deepEqual(attr.position.array,base)
    assert.equal(land.elevation(0,0),0)
    stroke(id,true)
    assert.deepEqual(attr.floorDrop.array,original)
  }
  for(const id of [3,48,49,53])stroke(id)
  const group=land.mesh.parent.getObjectByName('Seafloor features')
  assert.equal(group.children.length,3)
  for(const {name,x,z,height,bed} of land.reefHabitat.floor.get(k)){
    assert.equal(land.reefHabitat.depth(x,z),bed)
    assert(height<bed-.035,name)
  }
  assert.equal(sent.length,calls)
  const saved=validate(JSON.parse(store.snapshot())),floor=attr.floorDrop.array.slice()
  await run(()=>land.rebuild(saved))
  assert.deepEqual(attr.floorDrop.array,floor)
})
