import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate} from './dist/world.js'
import {roadNetwork} from './dist/roads.js'
import {editHistory} from './dist/history.js'
import {traceRegion,regionProposal} from './dist/regions.js'
import {planPlaces} from './dist/settlements.js'
import {inside,fieldPoint,furrows} from './dist/parcels.js'
import {closest,distance,ring} from './dist/landmarks.js'
import {mergeEdges} from './dist/edges.js'

const flat=()=>.42,clear=()=>false
const empty=roadNetwork([])
const road=roadNetwork([{type:'Road',width:.18,linear:true,points:[[-6,0],[6,0]]}])
const paved=(_,z)=>Math.abs(z)<.045
const loop=[[-1.6,-1.2],[1.6,-1.2],[1.6,.53],[.6,.53],[.6,1.3],[-1.6,1.3]]
const stamp=(shape,kind='Field')=>traceRegion(shape,kind)
const make=(...rural)=>({...generate(77,'blank'),rural})

test('A freehand region closes, clips at internal obstacles and survives export, undo and redo',()=>{
  const outline=stamp([...loop,loop[0]])
  assert.deepEqual(outline[3],loop)
  const w=make(outline)
  w.cells['1,0']=1
  const wet=(x,z)=>Math.abs(x+.61+.16*Math.sin(z*4))<.08
  const occupied=(x,z)=>wet(x,z)||paved(x,z)
  const create=w=>planPlaces(w,road,flat,occupied,wet)
  const p=create(w)
  assert(p.fields.length>=5)
  assert(p.fields.some(f=>f.p[0]<-.8)&&p.fields.some(f=>f.p[0]>0))
  assert(p.fields.some(f=>f.p[1]<-.15)&&p.fields.some(f=>f.p[1]>.15))
  assert(p.rural.every(f=>f.item===outline))
  for(const f of p.fields){
    for(let i=0;i<=30;i++)for(let j=0;j<=14;j++){
      const q=fieldPoint(f.poly,i/30,j/14)
      assert(inside(q,loop)&&!occupied(...q))
      if(Math.abs(q[1])<.45)assert(q[0]<.866)
    }
    if(f.gate)assert(p.tracks.some(l=>distance(l[0],f.gate.center)<1e-6))
  }
  for(const line of p.tracks)assert(line.every(q=>!wet(...q)))
  const hist=editHistory(),before=JSON.stringify(make()),after=JSON.stringify(w)
  hist.commit(before,after)
  assert.deepEqual(hist.step(false,after).rural,[])
  assert.deepEqual(create(hist.step(true,before)),p)
  assert.deepEqual(create(validate(JSON.parse(after))),p)
})

test('A farmhouse uses a level yard inside its crop plot and leaves clear furrows',()=>{
  const w=make(stamp(loop))
  const p=planPlaces(w,road,flat,paved,clear)
  assert(p.farms.length>0&&p.farms.length<p.fields.length)
  for(const house of p.farms){
    const field=p.fields.find(f=>f.building===house)
    assert.equal(house.role,'cottage')
    assert(field.yard.every(q=>inside(q,field.poly)&&inside(q,loop)))
    assert(p.farms.every(l=>l===house||distance(l.p,house.p)>=1.28))
    for(const [a,b] of furrows(field))assert(distance(house.p,closest(house.p,a,b))>.074)
    if(field.gate)assert.deepEqual(field.drive[0],field.gate.center)
  }
  const steep=planPlaces(w,empty,(x,z)=>.75+z*.34,clear,clear)
  assert(steep.fields.length>0)
  assert.equal(steep.farms.length,0)
})

test('A preview of overlapping orchard land respects earlier plots without changing them',()=>{
  const w=make([-.37,.2,'Field'])
  const before=planPlaces(w,empty,flat,clear,clear)
  const snapshot=JSON.stringify(before)
  const item=stamp(loop,'Orchard')
  const sample=regionProposal(item,before,w,empty,flat,clear,clear)
  assert.equal(JSON.stringify(before),snapshot)
  assert(sample.fields.length>1)
  for(const f of sample.fields){
    assert(f.orchard&&f.trees.length)
    assert([...f.poly,...f.trees.map(t=>t.p)].every(q=>!inside(q,before.fields[0].poly)&&inside(q,loop)))
  }
  w.rural.push(item)
  const actual=planPlaces(w,empty,flat,clear,clear)
  assert.deepEqual(actual.fields.slice(1),sample.fields)
  assert.deepEqual(actual.fields[0],before.fields[0])
})

test('Plots avoid walls and follow sharp inward turns between samples',()=>{
  for(const seed of [2,7,10]){
    const outline=ring([0,0],2.3,11,seed/8).map((q,j)=>j%2?q.map(v=>v*.4):q)
    const w=make(stamp(outline))
    w.villages=[[0,0,'Town',true]]
    const p=planPlaces(w,road,flat,paved,clear)
    assert(p.rural.length>3)
    for(const f of p.rural)for(let i=0;i<=28;i++)for(let j=0;j<=10;j++){
      const q=fieldPoint(f.poly,i/28,j/10)
      assert(inside(q,outline))
      assert(!inside(q,p.boundaries[0],.045))
    }
  }
})

test('Adjacent plots keep one shared boundary and leave its gate open',()=>{
  const first={edges:[{type:'hedge',points:[[0,0],[.43,0]]},{type:'hedge',points:[[.57,0],[1,0]]}],gate:{center:[.5,0]}}
  const second={edges:[{type:'stone',points:[[1,.03],[.77,.03],[0,.03],[0,.5]]}]}
  mergeEdges([first,second])
  assert(first.edges.length===2&&second.edges.length===1)
  assert(second.edges[0].points.every(q=>q[0]<.001))
})

test('Unusable outlines leave no partial plots and malformed saved regions are rejected',()=>{
  const w=make(stamp(loop))
  const p=planPlaces(w,empty,()=>0,clear,clear)
  assert.equal(p.fields.length+p.farms.length+p.tracks.length,0)
  assert(p.rural[0].reason)
  for(const item of [[0,0,'Field',[]],[0,0,'Farm',loop],[0,0,'Field',[[0,0],[2,0],[0,999]]],[0,0,'Orchard',[[0,0],[2,0],[0,null]]]]){
    assert.throws(()=>validate(make(item)))
  }
})
