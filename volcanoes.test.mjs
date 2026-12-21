import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from './dist/lib/three.module.min.js'
import {generate,brush,key,validate} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {terrain} from './dist/terrain.js'
import {lavaFlows} from './dist/volcanoes.js'

function setup(t){
  const old=globalThis.document
  t.after(()=>{globalThis.document=old})
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(o,k)=>o[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const scene=new Scene(),land=terrain(scene)
  return {scene,land}
}
const apply=(w,id,remove=false)=>paintCell(w,'0,0',editCell(w,'0,0',id,remove))
const roundTrip=w=>validate(JSON.parse(JSON.stringify(w)))

test('Volcanoes rise progressively higher on water, grass, hills and mountain ridges',t=>{
  const {land}=setup(t)
  const peaks=[]
  for(const relief of [null,0,2,3]){
    const w=generate(931,'blank')
    if(relief!==null)for(const c of brush(0,0,5))w.cells[key(...c)]=0
    if(relief)apply(w,relief)
    apply(w,22)
    land.ground(w)
    const peak=Math.max(...Array.from({length:24},(_,i)=>land.elevation(.38*Math.cos(i),.38*Math.sin(i))))
    assert(land.elevation(0,0)<peak-.1)
    if(peaks.length)assert(peak>peaks.at(-1)+.28,[...peaks,peak])
    peaks.push(peak)
  }
})

test('Open sea, deep water, shoals, reef and island survive adding and removing a vent',t=>{
  const {land,scene}=setup(t)
  for(const base of [7,18,19,20,17]){
    const w=generate(932,'blank')
    if(base!==7)apply(w,base)
    land.rebuild(w)
    const initial=land.snapshot().array
    assert(!apply(w,1))
    assert(apply(w,22))
    assert.equal(w.cells['0,0'],base)
    assert.deepEqual(roundTrip(w),w)
    land.rebuild(w)
    assert(land.elevation(0,0)>.6)
    assert(land.flows.length>0)
    assert(land.flows.every(path=>path.slice(1).every(p=>p.h>0)&&path.at(-1).h<.3))
    const smoke=scene.getObjectByName('Volcanic smoke')
    assert(smoke?.isInstancedMesh)
    land.motion.update(1.25)
    assert.equal(smoke.material.uniforms.seconds.value,1.25)
    assert(apply(w,22,true))
    land.rebuild(roundTrip(w))
    assert.deepEqual(land.snapshot().array,initial)
    assert.equal(scene.getObjectByName('Volcanic smoke'),undefined)
    assert.equal(land.flows.length,0)
  }
  const w=generate(932,'blank')
  apply(w,22)
  assert(apply(w,7))
  assert(!w.features['0,0'])
})

test('Lava runs from the lip down a valley, stays above water and stops at existing routes',()=>{
  const vent={x:0,z:0,seed:123}
  const valley=(x,z)=>Math.max(0,2.6-.87*x+Math.abs(z)*.6)
  const clear=lavaFlows(vent,valley,()=>false)
  assert(clear.length)
  const end=clear[0].at(-1)
  assert(end.x>2.75&&Math.abs(end.z)<.2)
  const stopped=lavaFlows(vent,valley,(x,z)=>x>=1.45)
  assert(stopped.length)
  assert(stopped.every(path=>path.every(p=>p.x<1.45)))
  assert.deepEqual(lavaFlows(vent,valley,()=>true),[])
  assert.deepEqual(lavaFlows(vent,()=>.5,()=>false),[])
})

test('Lava follows the edited surface and regenerates on reload without creating saved roads or rivers',t=>{
  const {land}=setup(t),w=generate(931,'blank')
  for(const c of brush(0,0,5))w.cells[key(...c)]=0
  apply(w,3)
  land.rebuild(w)
  apply(w,22)
  const saved=JSON.stringify(w)
  land.ground(w,[[0,0]])
  land.paths(w.paths)
  const initial=land.flows
  assert(initial.length>0)
  for(const flow of initial){
    for(let i=1;i<flow.length;i++){
      const p=flow[i]
      assert.equal(p.h,land.elevation(p.x,p.z))
      if(i>1)assert(p.h<flow[i-1].h)
    }
    assert(flow.at(-1).h<flow[1].h-1.4)
  }
  assert.equal(JSON.stringify(w),saved)
  land.rebuild(roundTrip(w))
  assert.deepEqual(land.flows,initial)
})
