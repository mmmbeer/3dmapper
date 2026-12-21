import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import * as T from './dist/lib/three.module.min.js'
import {populate} from './dist/scenery.js'
import {terrain} from './dist/terrain.js'
import {unpackModels} from './dist/models.js'
import {generate,validate,brush,key} from './dist/world.js'
import {placement} from './dist/placement.js'
import {proposeTown} from './dist/town-region.js'
import {applyTown} from './dist/expansion.js'
import {roadNetwork,roadPlanner,styles} from './dist/roads.js'
import {roadSurface} from './dist/roadbed.js'
import {valleyPatch} from './dist/valleys.js'
import {editHistory} from './dist/history.js'

const clear=()=>false
const rect=(x,z,u,v)=>[[x,z],[u,z],[u,v],[x,v]]
const world=()=>{
  const w=generate(931,'blank')
  for(const hex of brush(0,0,4))w.cells[key(...hex)]=3
  return w
}
// No painted ink on this test map. Run the actual mesh, scenery, grading,
// placement, history and rebuilding code with a blank canvas stand-in.
function mountain(w){
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(t,k)=>t[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const scene=new T.Scene(),land=terrain(scene)
  delete globalThis.document
  land.rebuild(w)
  return land
}

test('Mountain click placements are level, repeatable and independently reversible',()=>{
  const w=world(),land=mountain(w)
  const center=[.02,.04],summit=land.elevation(...center)
  const history=editHistory(),initial=JSON.stringify(w)
  for(const type of ['Village','Town','City']){
    const candidate=placement(w,land,center,type,true,true)
    assert.equal(candidate.reason,undefined,type)
    assert(candidate.site[6]?.valley)
    assert.equal(land.elevation(...center),summit)
    w.villages=[candidate.site]
    land.paths([])
    const floor=land.elevation(...center)
    assert(Math.abs(floor-candidate.site[6].valley)<.0001)
    assert(land.plan.lots.length>=({Village:3,Town:9,City:16})[type])
    assert(land.plan.lots.every(l=>l.high-l.low<.012))
    assert.deepEqual(land.plan.lots,candidate.plan.lots)
    const saved=JSON.stringify(w)
    history.commit(initial,saved)
    land.rebuild(history.step(false,saved))
    assert.equal(land.elevation(...center),summit)
    land.rebuild(history.step(true,initial))
    assert.equal(land.elevation(...center),floor)
    assert.deepEqual(land.plan.lots,candidate.plan.lots)
    w.villages=[]
    land.rebuild(w)
    assert.equal(land.elevation(...center),summit)
  }
  assert(placement(w,land,[15,12],'Village',false,true).reason)
})
test('A mountain valley expands across a ridge and its floor persists through JSON and rerolls',()=>{
  const w=world(),land=mountain(w)
  const site=placement(w,land,[0,0],'Village',false,true).site
  w.villages=[site]
  land.paths([])
  const growth=proposeTown(w,land,rect(.09,-.48,1.18,.52),'Town',true,true)
  assert(!growth.reason,growth.reason)
  assert.equal(growth.site[6].valley,site[6].valley)
  assert(growth.plan.lots.some(l=>l.p[0]>.5))
  applyTown(w,growth)
  const copy=validate(JSON.parse(JSON.stringify(w)))
  land.rebuild(copy)
  assert.deepEqual(land.plan.lots,growth.plan.lots)
  assert(Math.abs(land.elevation(.8,0)-site[6].valley)<1e-5)
  const update=placement(copy,land,[.6,0],'Town',true,true)
  assert.equal(update.site[6].valley,site[6].valley)
  copy.villages[0][6].valley=-1
  assert.throws(()=>validate(copy))
})
test('Valleys leave open water, channels, courtyards and distant ridges alone',()=>{
  const w=world()
  const site=[0,0,'City',false,1,rect(-1,-1,1,1),{cores:[],holes:[rect(.3,.3,.7,.7)]}]
  const patch=valleyPatch(site,w,x=>x<-.7?0:1.4+x,(_,z)=>Math.abs(z)<.05)
  const has=(x,z)=>patch.changes.has((z*5+160)*321+160+x*5)
  assert(has(.4,-.4))
  assert(!has(.4,.4)&&!has(-.8,.4)&&!has(0,0)&&!has(3,.2))
})
test('Route uses a longer switchback on a sustained grade, with a shorter path for walkers',()=>{
  const h=x=>.5+Math.min(3,Math.max(0,(x+1.5)*.85))
  const planner=roadPlanner(generate(34,'blank'),h)
  const route=kind=>planner.route([-3,0],[3,0],kind)
  const spread=pts=>Math.max(...pts.map(p=>Math.abs(p[1])))
  const stone=route('stone')
  assert(spread(stone)>1.5)
  assert(spread(stone)>spread(route('trail')))
  assert.deepEqual(stone,route('stone'))
})
test('Fine road geometry cuts the uphill side, fills downhill and restores the original mesh',()=>{
  const n=320,scene=new T.Scene(),g=new T.PlaneGeometry(64,64,n,n)
  g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3))
  const start=g.index.array.slice(),height=(x,z)=>Math.max(.3,2+z)
  const w=generate(8,'blank')
  const packPath=new URL('./dist/landscape.bin',import.meta.url)
  const bytes=existsSync(packPath)?readFileSync(packPath):null
  const models=bytes?unpackModels(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)):null
  for(const [kind,{width}] of Object.entries(styles)){
    const path={type:'Road',kind,linear:true,width,points:[[-2,0],[2,0]]}
    const net=roadNetwork([path])
    const fine=roadSurface(scene,g,null,net,height,clear,[],n)
    const high=fine.sample(.17,.025),low=fine.sample(.17,-.025)
    assert(high<2.014&&low>1.986)
    assert(fine.clearance.length>0)
    assert.equal(fine.sample(0,.9),undefined)
    assert(scene.children[0].geometry.attributes.position.array.every(Number.isFinite))
    // A bare, dry slope has no scenery of its own. Grading must never
    // spawn isolated wall blocks, posts or cliff props along the path.
    const plan={lots:[],stops:[],walls:[]}
    for(const pack of models?[models,null]:[null]){
      const group=new T.Group()
      populate(group,w,(x,z)=>fine.sample(x,z)??height(x,z),clear,[],[],net,[],plan,pack,null,fine.clearance)
      assert.equal(group.children.length,0,kind+' should leave both shoulders clear')
    }
    fine.dispose()
    assert.equal(scene.children.length,0)
    assert.deepEqual(g.index.array,start)
  }
})

test('A painted city grades both sides of a mountain road and removing both restores the whole ridge',()=>{
  const w=world(),land=mountain(w)
  const initial=land.mesh.geometry.attributes.position.array.slice()
  const indices=land.mesh.geometry.index.array.slice()
  globalThis.Path2D=class{moveTo(){}lineTo(){}}
  try{
    w.paths.push({type:'Road',linear:true,width:.25,kind:'stone',points:[[-3,0],[3,0]]})
    land.paths(w.paths)
    assert(land.snapshot().surface)
    const poly=rect(-.85,-.6,.85,.6)
    assert(proposeTown(w,land,poly,'City',true,false).reason)
    const proposal=proposeTown(w,land,poly,'City',true,true)
    assert(!proposal.reason,proposal.reason)
    applyTown(w,proposal)
    land.paths(w.paths)
    assert(land.plan.lots.some(l=>l.p[1]>.12))
    assert(land.plan.lots.some(l=>l.p[1]<-.12))
    assert(Math.abs(land.elevation(0,0)-proposal.site[6].valley)<.001)
    w.villages=[]
    land.paths(w.paths)
    w.paths=[]
    land.paths(w.paths)
    assert(!land.snapshot().surface)
    assert.deepEqual(land.mesh.geometry.attributes.position.array,initial)
    assert.deepEqual(land.mesh.geometry.index.array,indices)
  }finally{delete globalThis.Path2D}
})
