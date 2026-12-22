import test from 'node:test'
import assert from 'node:assert/strict'
import {brush,key,hex,generate,validate} from './dist/world.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution as n} from './dist/heightfield.js'
import {forestField} from './dist/forest.js'
import {summitPlan} from './dist/ranges.js'
import {buildScenery} from './dist/scenery.js'
import {landscapeScale} from './dist/scale.js'
import {groundChange} from './dist/history-change.js'
import {planLava} from './dist/volcanoes.js'
import {editCell,paintCell} from './dist/layers.js'

test('Increasing map scale increases the count of actual summits and forest candidates',()=>{
  const w=generate(379,'blank')
  for(const c of brush(0,0,5))w.cells[key(...c)]=0
  for(const c of brush(0,0,2))w.cells[key(...c)]=3
  w.features={'4,0':{forest:true}}
  function measure(world){
    const f=groundField()
    f.update(world)
    const h=f.base
    let peaks=0,trees=0,tallest=0,steepest=0
    for(let j=1;j<n;j++)for(let i=1;i<n;i++){
      const k=j*(n+1)+i
      if(h[k]<1.4||![-1,1,n,n+1,n+2,-n,-n-1,-n-2].every(d=>h[k]>h[k+d]))continue
      if(world.cells[key(...hex(i*64/n-32,j*64/n-32))]!==3)continue
      peaks++
      tallest=Math.max(tallest,h[k])
      for(const d of [-1,1,n+1,-n-1])steepest=Math.max(steepest,h[k]-h[k+d])
    }
    forestField(world).visit(()=>trees++)
    return {peaks,trees,tallest,steepest}
  }
  const wide={...w,hexMiles:120},small={...wide,sceneryPercent:70}
  const a=measure(w),b=measure(wide)
  assert(b.peaks>a.peaks*1.75&&b.trees>a.trees*3.5)
  assert(b.tallest<a.tallest*.8&&b.steepest<a.steepest)
  assert.deepEqual(measure({...w,hexMiles:60}),a)
  assert.deepEqual(measure(validate(structuredClone(small))),b)
  assert.equal(landscapeScale(small).size,landscapeScale(wide).size*70/100)
  assert.equal(groundChange(w,wide).layer,'world')
  assert.equal(groundChange(wide,small).layer,'world')
  for(const sceneryPercent of [0,49,126,'70'])assert.throws(()=>validate({...small,sceneryPercent}))
})

test('Distinct outlets descend from the same vent with independent widths and saved limits',()=>{
  const w=generate(379,'blank'),k='0,0'
  const height=(x,z)=>Math.max(0,2-Math.hypot(x,z))
  for(const limit of [4,2,1,0]){
    const edit=editCell(w,k,22,false,'Features',undefined,0,limit)
    assert(paintCell(w,k,edit))
    const f=validate(structuredClone(w)).features[k]
    const vent={...f,x:0,z:0,seed:516}
    const paths=planLava([vent],height,()=>false)
    assert(limit?paths.length===limit:paths.length>=2)
    assert.equal(new Set(paths.map(p=>p[1].width)).size,paths.length)
    for(const path of paths){
      assert(path[1].width>path.at(-1).width)
      assert(path.slice(2).every((p,i)=>p.h<path[i+1].h))
    }
  }
  w.features[k].flowLimit=5
  assert.throws(()=>validate(w))
  paintCell(w,k,editCell(w,k,22,true,'Features'))
  assert(!w.features[k])
})

test('Whole hexes gain distinct, proportionate peaks without duplicating individual landmarks',()=>{
  const w=generate(812,'blank'),k='0,0'
  w.cells[k]=3
  const plan=hexMiles=>summitPlan(w,k,0,0,landscapeScale({hexMiles}),64/n)
  const tops=plan(120)
  assert.equal(tops.length,4)
  assert.equal(new Set(tops.map(t=>key(t.x,t.z))).size,4)
  assert(tops.every(t=>key(...hex(t.x,t.z))===k))
  const distant=plan(500)
  assert(distant.length>=4&&distant.length<=6)
  for(const [i,t] of tops.entries()){
    const other=distant[i]
    assert(other.rise<t.rise&&other.radius<t.radius)
    assert(Math.abs(t.rise/t.radius-other.rise/other.radius)<1e-8)
  }
  w.features={[k]:{volcano:true}}
  assert.equal(plan(120),undefined)
  w.cells[k]=0
  w.features[k]={peaks:2}
  assert.equal(plan(120),undefined)
  for(const relief of [2,3]){
    w.features[k]={relief}
    const before=plan(120)
    assert.equal(before.length,4)
    w.features[k].variations={[relief===2?'hill':'mountain']:[1,0,0,0,0,0,0,0]}
    assert.notDeepEqual(plan(120),before)
  }
})

test('Doubling hex miles places more trees with half-sized trunks on the same land',()=>{
  const w=generate(379,'blank')
  for(const c of brush(0,0,3))w.cells[key(...c)]=0
  w.features={'0,0':{forest:true}}
  function trunks(hexMiles){
    const plan={stops:[],fields:[],rural:[],landmarks:[],lots:[],buildings:[],walls:[],ports:[],farms:[],gates:[]}
    const network={junctions:[],nearest:()=>null}
    const {parts}=buildScenery({...w,hexMiles},()=>.36,()=>false,[],[],network,[],plan,null)
    const {count,matrices}=parts.get('trunk')
    let total=0
    for(let i=0;i<count;i++)total+=matrices[i*16+5]
    return {count,height:total/count}
  }
  const a=trunks(60),b=trunks(120)
  assert(b.count>a.count*3.5&&b.count<a.count*4.5)
  assert(Math.abs(b.height/a.height-.5)<.03)
})
