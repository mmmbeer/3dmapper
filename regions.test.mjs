import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate} from './dist/world.js'
import {surfaces,groups,landBrushes,defaultRiver,radiusOf} from './dist/biomes.js'
import {tile} from './dist/tiles.js'
import {styles,roadNetwork,roadPlanner} from './dist/roads.js'
import {planPlaces,chooseSites,buildPlaces} from './dist/settlements.js'
import {editHistory} from './dist/history.js'

const dry=()=>.4,clear=()=>false
const road={type:'Road',linear:true,kind:'dirt',width:.18,points:[[-14,0],[14,0]]}
const plan=(villages=[],paths=[],height=dry,occupied=clear,river=clear)=>
  planPlaces({seed:931,villages},roadNetwork(paths),height,occupied,river)
test('All land brushes and shores have route costs and repeatable terrain',()=>{
  const brushes=new Set([...landBrushes,...groups.Coast,...groups.Features])
  assert.deepEqual(surfaces.map((_,id)=>id).filter(id=>!brushes.has(id)),[])
  for(const [id,surface] of surfaces.entries()){
    if(id===22||id>=35&&id<=51){assert.equal(surface,undefined);continue}
    assert(!tile(id).includes('undefined'))
    assert(Number.isFinite(surface.cost))
    const w=generate(1,'blank')
    w.cells['0,0']=id
    validate(w)
    assert(roadPlanner(w,dry).route([-.5,0],[.5,0]))
  }
  const all=new Set()
  for(let seed=100;seed<108;seed++){
    const w=generate(seed,'archipelago')
    assert.deepEqual(validate(w),generate(seed,'archipelago'))
    for(const id of Object.values(w.cells))all.add(id)
  }
  for(const id of all)assert(groups.Land.includes(id)||[17,18,19,20].includes(id))
  for(const id of [0,2,3,4,5,6,11,12,13,17,18,19,20,21,23,24,25,26,27,28,29,30,31,33,34])assert(all.has(id),'missing generated terrain '+id)
})
test('River and road defaults shrink without rescaling saved strokes',()=>{
  assert.equal(Math.round((defaultRiver/.48)**2*100),44)
  assert.deepEqual(Object.values(styles).map(s=>s.width),[.18,.25,.2,.1,.22,.25])
  const w=generate(22,'blank')
  w.paths.push({...road,width:.37})
  w.villages.push([1,0])
  assert.equal(validate(w).paths[0].width,.37)
  assert.deepEqual(plan(w.villages),plan([[1,0,'Village',false]]))
})
test('Town markets and city keeps accompany increasing building counts',()=>{
  const [v,t,c]=['Village','Town','City'].map(type=>plan([[0,0,type,false]]))
  assert(v.lots.length>=3&&v.lots.length<t.lots.length&&t.lots.length<c.lots.length)
  assert(t.lots.some(a=>a.role==='stall')&&t.lots.some(a=>a.role==='hall'))
  assert(c.lots.some(a=>a.role==='keep'))
  assert.equal(c.walls.length,0)
  assert.equal(plan([[0,0,'City',true]],[],()=>0).lots.length,0)
})
test('Walls open at road crossings and land buildings stay clear of a river',()=>{
  const site=[0,0,'City',true]
  const river=(x,z)=>Math.abs(x-.8)<.16
  const occupied=(x,z)=>Math.abs(z)<.13||river(x,z)
  const result=plan([site],[road],dry,occupied,river)
  assert(result.walls.filter(w=>w.q).length>20)
  assert(result.walls.some(w=>w.gate))
  for(const {p,q} of result.walls){
    assert(!occupied(...p))
    if(q)assert(!occupied((p[0]+q[0])/2,(p[1]+q[1])/2))
  }
  for(const lot of result.lots)assert(!occupied(...lot.p))
  buildPlaces(result,dry,(_,tint,...args)=>assert(args.every(Number.isFinite)))
})
test('Sparse straight roads get several spaced stops, removal clears them',()=>{
  const route=plan([],[road],dry,(x,z)=>Math.abs(z)<.15)
  assert(route.stops.length>=4)
  assert(route.lots.some(a=>a.role==='inn')&&route.lots.some(a=>a.role==='post'))
  for(const [i,p] of route.stops.entries()){
    assert(Math.abs(p[1])>.35)
    if(i)assert(p[0]-route.stops[i-1][0]>3)
  }
  assert.equal(plan([],[],dry).stops.length,0)
  assert.equal(plan([],[road],()=>0).stops.length,0)
})
test('Generate places respects spacing, existing places, city walls and undo',()=>{
  const w=generate()
  const before=JSON.stringify(w),net=roadNetwork(w.paths)
  const sites=chooseSites(w,net,dry,clear,()=>true,true)
  assert.equal(sites.length,7)
  assert.deepEqual(sites.map(p=>p[3]),[true,false,false,false,false,false,false])
  for(const site of sites){
    assert(!w.villages.some(v=>Math.hypot(v[0]-site[0],v[1]-site[1])<radiusOf(v)+radiusOf(site)))
    w.villages.push(site)
  }
  const after=JSON.stringify(validate(w)),history=editHistory()
  history.commit(before,after)
  assert.deepEqual(history.step(false,after),JSON.parse(before))
  assert.deepEqual(history.step(true,before),w)
  for(const invalid of [[0,0,'City'],[0,0,'City',1],[0,0,'unknown',false]])assert.throws(()=>validate({...w,villages:[invalid]}))
})
