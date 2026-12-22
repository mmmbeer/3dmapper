import test from 'node:test'
import assert from 'node:assert/strict'
import {brush,key,hex,generate,validate} from './dist/world.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution as n} from './dist/heightfield.js'
import {forestField} from './dist/forest.js'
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
    let peaks=0,trees=0
    for(let j=1;j<n;j++)for(let i=1;i<n;i++){
      const k=j*(n+1)+i
      if(h[k]<1.4||![-1,1,n,n+1,n+2,-n,-n-1,-n-2].every(d=>h[k]>h[k+d]))continue
      if(world.cells[key(...hex(i*64/n-32,j*64/n-32))]===3)peaks++
    }
    forestField(world).visit(()=>trees++)
    return {peaks,trees}
  }
  const wide={...w,hexMiles:120},small={...wide,sceneryPercent:70}
  const a=measure(w),b=measure(wide)
  assert(b.peaks>a.peaks*1.4&&b.trees>a.trees*1.65)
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
