import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate} from './dist/world.js'
import {roadNetwork} from './dist/roads.js'
import {editHistory} from './dist/history.js'
import {regionGesture} from './dist/gesture.js'
import {proposeTown} from './dist/town-region.js'
import {placement} from './dist/placement.js'
import {planPlaces,enoughLots} from './dist/settlements.js'
import {applyTown} from './dist/expansion.js'
import {overlaps} from './dist/urban.js'
import {inside,inSite,intersectsSite} from './dist/outlines.js'
import {distance} from './dist/landmarks.js'

const plain=()=>.42,clear=()=>false
const world=()=>generate(931,'blank')
const road=roadNetwork([{type:'Road',width:.18,linear:true,points:[[-6,0],[6,0]]}])
const empty=roadNetwork([])
const rect=(a,b,c,d)=>[[a,b],[c,b],[c,d],[a,d]]
const outline=[[-1.2,-1.1],[1.1,-1.1],[1.1,.46],[.33,.46],[.33,1.1],[-1.2,1.1]]
const river=(x,z)=>Math.abs(z+.41+.08*Math.cos(x*5))<.076
const paved=(x,z)=>Math.abs(z)<.04
function terrain(map,network=road,elevation=plain,onRiver=river){
  const create=w=>planPlaces(w,network,elevation,network===road?paved:clear,onRiver,{noStops:true})
  function previewSite(site){
    const plan=create({...map,villages:[site]})
    if(enoughLots(plan,site))return plan
  }
  return {network,elevation,onRiver,previewSite,create}
}

test('A straight or shallow drag on valid terrain plants a strip even with batched input',()=>{
  const hit=([x,y])=>[(x-502)/200,(y-665)/200]
  for(const [kind,stroke] of [['Field',[[502,665],[1048,675]]],['Orchard',[[502,665],[502,490],[502,270]]],['Field',[[502,665],[210,665]]]]){
    const item=regionGesture(stroke,kind,hit)
    const w=world()
    w.rural=[item]
    assert(inside(hit(stroke[0]),item[3],.001))
    assert(planPlaces(validate(w),empty,plain,clear,clear).fields.length>0)
  }
  assert.equal(regionGesture([[502,665]],'City',hit,true),undefined)
  const shape=regionGesture([[502,665],[702,465]],'Town',hit,true)
  assert.deepEqual(shape[3],rect(0,0,1,-1))
  const free=[...outline,outline[0]].map(p=>p.map(n=>n*100))
  assert.deepEqual(regionGesture(free,'City',p=>p.map(n=>n/100),true)[3],outline)
})

test('A lasso uses the existing road, follows both riverbanks, respects the notch and saves one edit',()=>{
  const w=world(),land=terrain(w),before=JSON.stringify(w)
  const {site,plan}=proposeTown(w,land,outline,'City',true)
  assert.equal(JSON.stringify(w),before)
  assert(plan.lots.length>25&&plan.lanes.length>3)
  assert(plan.boundaries.length>=2&&plan.walls.length>10)
  assert.equal(plan.gates.filter(g=>g.p[1]*g.q[1]<0).length,2)
  assert(plan.lanes.some(line=>line.some(q=>paved(...q))))
  assert(plan.lots.some(l=>l.p[1]<-.6)&&plan.lots.some(l=>l.p[1]>.25))
  for(const p of [...plan.lots.flatMap(l=>[l.p,...l.corners]),...plan.lanes.flat(),
    ...[...plan.walls,...plan.gates].flatMap(s=>s.q?[s.p,s.q]:[s.p])]){
    assert(inside(p,outline)&&!river(...p),JSON.stringify(p))
  }
  for(const l of plan.lots)assert(!paved(...l.p))
  w.villages.push(site)
  const after=JSON.stringify(w),history=editHistory()
  history.commit(before,after)
  assert.equal(history.step(false,after).villages.length,0)
  assert.deepEqual(land.create(validate(history.step(true,before))),plan)
  assert.deepEqual(land.create(validate(JSON.parse(after))),plan)
  const updated=placement(w,land,[-.99,.71],'Village',false)
  assert.deepEqual(updated.site[5],outline)
  assert.equal(updated.plan.walls.length,0)
  assert(updated.plan.lots.length<plan.lots.length)
})

test('Painted settlements route around steep ground and reject wholly unbuildable land',()=>{
  const w=world(),poly=rect(-.8,-.8,.8,.8)
  const height=(x,z)=>.38+Math.max(0,x-.08)*.95
  const land=terrain(w,empty,height,clear)
  const {plan}=proposeTown(w,land,poly,'Town',true)
  assert(plan.lots.length>=9&&plan.lanes.length>0)
  assert(plan.lots.every(l=>l.p[0]<.1))
  assert(plan.lanes.flat().every(p=>p[0]<.1))
  assert(plan.gates.length>0)
  assert(proposeTown(w,terrain(w,empty,()=>0,clear),poly,'Village',true).reason)
  assert(proposeTown(w,terrain(w,empty,plain,()=>true),poly,'City',false).reason)
})

test('Crossing polygons and eraser segments work even when every vertex falls outside',()=>{
  const w=world(),site=[0,0,'Town',true,1,rect(-2,-.3,2,.3)]
  w.villages.push(site)
  assert(inSite(site,[1.95,.1]))
  assert(!inSite(site,[0,.5]))
  assert(intersectsSite([[1,-1],[1,1]],site))
  const merged=proposeTown(w,terrain(w),rect(-.3,-2,.3,2),'Village',true)
  assert.deepEqual(merged.joined,[site])
  assert(inSite(merged.site,[1.9,0])&&inSite(merged.site,[0,1.9]))
  assert(!inSite(merged.site,[1,1]))
  assert(!intersectsSite(rect(0,.6,1,1),site))
  for(const bad of [[],[[1,1],[2,2]],Array(257).fill([0,0]),[[0,0],[1,1],[31,0]]]){
    assert.throws(()=>validate({...w,villages:[[...site.slice(0,5),bad]]}))
  }
})


test('Short, slightly bowed, shallow and closed city drags have enough room to build at close zoom',()=>{
  const w=world(),land=terrain(w,empty,plain,clear)
  for(const samples of [[[0,0],[90,90]],[[0,0],[36,23],[63,45],[150,150]],[[0,0],[135,7]],
    [[0,0],[140,0],[140,130],[0,130],[0,0]],[[100,170],[100,18]],[[40,10],[30,10]]]){
    const item=regionGesture(samples,'City',p=>p.map(n=>n/200),true)
    const sample=proposeTown(w,land,item[3],'City',true)
    assert(!sample.reason,sample.reason)
    assert(sample.plan.lots.length>=2&&sample.plan.walls.length>0)
    assert(sample.plan.lots.every(l=>inside(l.p,item[3])))
  }
})

test('Overlapping and nearby additions grow one city, keep old lots, and replace the internal wall',()=>{
  const w=world(),land=terrain(w,empty,plain,clear)
  const keep=[4,4,'Village',false]
  w.villages=[[0,0,'City',true,1,rect(-.68,-.68,.68,.68)],keep]
  for(const [edge,left,right] of [[.68,.41,1.68],[1.68,1.77,2.72]]){
    const before=JSON.stringify(w),prior=land.create(w).districts[0]
    const sample=proposeTown(w,land,rect(left,-.4,right,.65),'Village',false)
    assert.equal(JSON.stringify(w),before)
    assert.equal(sample.joined.length,1)
    assert.equal(sample.site[2],'City')
    assert.equal(sample.site[3],true)
    const p=sample.plan
    assert.equal(p.boundaries.length,1)
    assert(p.gates.length>0)
    assert(!p.walls.some(s=>Math.abs(s.p[0]-edge)<.12&&Math.abs(s.p[1])<.25))
    assert(p.lanes.some(l=>l.some(v=>v[0]<edge)&&l.some(v=>v[0]>edge)))
    assert(p.lots.some(l=>l.p[0]>edge+.13))
    const reused=p.lots.filter(l=>prior.lots.some(o=>distance(l.p,o.p)<1e-6&&o.role===l.role))
    assert(reused.length>prior.lots.length*.5)
    for(const [i,l] of p.lots.entries())assert(!p.lots.slice(i+1).some(other=>overlaps(l,other)))
    applyTown(w,sample)
    assert.equal(w.villages.length,2)
    assert.equal(w.villages[1],keep)
    const after=JSON.stringify(w),history=editHistory()
    history.commit(before,after)
    assert.deepEqual(history.step(false,after),JSON.parse(before))
    const restored=history.step(true,before)
    assert.deepEqual(land.create(restored).districts[0].lots,p.lots)
    assert.deepEqual(validate(JSON.parse(after)),w)
  }
})

test('A stroke can unite two click-placed settlements and route along the road through both gates',()=>{
  const w=world(),land=terrain(w,road,plain,clear)
  w.villages=[[-.9,0,'Town',true],[.9,0,'Village',false]]
  const sample=proposeTown(w,land,rect(-.76,-.37,.86,.37),'Village',false)
  assert.equal(sample.joined.length,2)
  applyTown(w,sample)
  assert.equal(w.villages.length,1)
  assert.equal(w.villages[0][2],'Town')
  const p=land.create(validate(w))
  assert.equal(p.boundaries.length,1)
  assert.equal(p.gates.filter(g=>g.p[1]*g.q[1]<0).length,2)
  assert(p.lots.some(l=>l.p[0]<-.82)&&p.lots.some(l=>l.p[0]>.78))
  assert(!p.walls.some(s=>Math.abs(s.p[0])<.8&&Math.abs(s.p[1])<.18))
  const separate=proposeTown(w,land,rect(2,-.5,3,.5),'City',false)
  assert.equal(separate.joined.length,0)
  assert(proposeTown(w,land,rect(-.2,-.1,.2,.1),'Town',true).reason)
})

test('An expansion keeps a courtyard unbuilt and removes its internal wall',()=>{
  const w=world(),land=terrain(w,empty,plain,clear)
  w.villages=[[0,-.8,'City',true,1,[[-1,-1],[1,-1],[1,1],[.35,1],[.35,-.35],[-.35,-.35],[-.35,1],[-1,1]]]]
  const sample=proposeTown(w,land,rect(-.58,.35,.58,1),'City',true)
  assert(!sample.reason,sample.reason)
  assert.equal(sample.site[6].holes.length,1)
  assert(!inSite(sample.site,[0,0]))
  assert(sample.plan.lots.every(l=>inSite(sample.site,l.p)))
  assert(!sample.plan.walls.some(s=>Math.max(...s.p.map(Math.abs))<.6))
  applyTown(w,sample)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(w))),w)
})
