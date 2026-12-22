import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate} from './dist/world.js'
import {placement} from './dist/placement.js'
import {proposeTown} from './dist/town-region.js'
import {applyTown} from './dist/expansion.js'
import {valleyPatch} from './dist/valleys.js'
import {toolState} from './dist/tool-state.js'
import {setup} from './worker-fixture.mjs'

const rect=(x,z,u,v)=>[[x,z],[u,z],[u,v],[x,v]]
const beach=()=>{
  const w=generate(931,'blank')
  for(let q=-5;q<=5;q++)for(let r=-4;r<=0;r++)w.cells[q+','+r]=0
  return w
}
const relief=(lots,h)=>{
  const y=lots.map(l=>h(...l.p))
  return Math.max(...y)-Math.min(...y)
}

test('Low coastal sites preview and rebuild the same flat lots, keep a working pier and restore the slope',async t=>{
  const {land,run}=setup(t)
  const w=beach(),p=[0,.4]
  await run(()=>land.rebuild(w))
  const initial=land.snapshot().array.slice()
  const mode=toolState({})
  assert.equal(mode.levelTerrain,true)
  const options=[mode.settlement,mode.walls,mode.carveValley,mode.levelTerrain]
  const natural=placement(w,land,p,'Village',false,true,false)
  assert(!natural.site[6])
  assert(relief(natural.plan.lots,land.elevation)>.05)
  const result=await new Promise(resolve=>assert(land.preview({kind:'town',p,options},resolve)))
  const proposal=placement(w,land,p,...options)
  assert.deepEqual(result.site,proposal.site)
  assert.deepEqual(result.plan.lots,proposal.plan.lots)
  assert.deepEqual(initial,land.snapshot().array)
  assert(proposal.site[6].level<.14)
  w.villages.push(proposal.site)
  const saved=validate(JSON.parse(JSON.stringify(w)))
  await run(()=>land.rebuild(saved))
  assert.deepEqual(land.plan.lots,proposal.plan.lots)
  assert.equal(land.elevation(...p),result.plan.previewHeight(...p))
  assert(relief(land.plan.lots,land.elevation)<.01)
  assert(land.plan.lots.every(l=>l.high-l.low<=.012))
  const [dock]=land.plan.ports
  assert.equal(dock.kind,'sea')
  assert(land.elevation(...dock.base)>.006&&land.elevation(...dock.boat)<.002)
  assert(land.plan.lanes.some(l=>l.at(-1).every((x,i)=>x===dock.base[i])))
  const off=placement(saved,land,p,'Village',false,true,false)
  assert(!off.repeat)
  assert.deepEqual(off.site,natural.site)
  assert.deepEqual(off.plan.lots,natural.plan.lots)
  saved.villages=[off.site]
  await run(()=>land.paths(saved.paths))
  assert.deepEqual(land.snapshot().array,initial)
  const on=placement(saved,land,p,...options)
  assert(!on.repeat)
  assert.deepEqual(on.site,proposal.site)
  assert.deepEqual(on.plan.lots,proposal.plan.lots)
  for(const bad of [0,.01,NaN,2,'0.2']){
    const copy=structuredClone(w)
    copy.villages[0][6].level=bad
    assert.throws(()=>validate(copy))
  }
})

test('Painted expansion retains the town grade and keeps distant fields on their natural slope',async t=>{
  const w=beach(),{land,run}=setup(t)
  await run(()=>land.rebuild(w))
  const natural=land.elevation(0,-2)
  const options=['Town',true,false,true]
  const placed=proposeTown(w,land,rect(-.65,-.85,.65,-.1),...options)
  assert(!placed.reason,placed.reason)
  applyTown(w,placed)
  await run(()=>land.paths(w.paths))
  const growth=proposeTown(w,land,rect(.4,-.85,1.4,-.1),...options)
  assert(!growth.reason,growth.reason)
  assert.equal(growth.site[6].level,placed.site[6].level)
  applyTown(w,growth)
  await run(()=>land.rebuild(validate(JSON.parse(JSON.stringify(w)))))
  assert.deepEqual(land.plan.lots,growth.plan.lots)
  assert(land.plan.lots.some(l=>l.p[0]>.7))
  assert.equal(land.elevation(0,-2),natural)
  assert.equal(land.elevation(1,-.4),land.elevation(0,-.4))
  const suggestions=land.suggestSites(false,true)
  assert(suggestions.length&&suggestions.every(s=>s[6]?.level))
  validate({...w,villages:[...w.villages,...suggestions]})
})

test('Leveling respects water, protected banks, holes and the edge of the town',()=>{
  const site=[0,0,'City',false,1,rect(-1,-1,1,1),{cores:[],holes:[rect(.3,.3,.7,.7)]}]
  const patch=valleyPatch(site,beach(),x=>x<-.7?0:.10+.04*x,(_,z)=>Math.abs(z)<.05,.2,false,true)
  const h=(x,z)=>patch.changes.get((z*5+160)*321+160+x*5)?.h
  assert.equal(h(.4,-.4),h(-.4,-.4))
  assert(!h(.4,.4)&&!h(-.8,.4)&&!h(0,0)&&!h(2,.2))
  assert(h(1.4,.2)>patch.floor&&h(1.4,.2)<.156)
})
