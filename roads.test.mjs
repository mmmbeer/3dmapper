import {test} from 'node:test'
import assert from 'node:assert/strict'
import {roadNetwork,roadPlanner,connectVillages,styles,drawnRoad} from './dist/roads.js'
import {generate,roadKinds,validate} from './dist/world.js'

const blank=()=>generate(931,'blank')
const road=(...points)=>({type:'Road',kind:'dirt',width:.26,routed:true,points})
const flat=()=>.36
const trunk=road([-5,0],[5,0])
test('Snapping to an interior point adds a three-way junction without splitting the saved road',()=>{
  const original=structuredClone(trunk)
  const snapped=roadNetwork([trunk]).snap([1,.21])
  assert.deepEqual(snapped,[1,0])
  const branch=road([1,3],snapped)
  for(const paths of [[trunk,branch],[branch,trunk]]){
    const net=roadNetwork(paths)
    assert.equal(net.component(0),net.component(1))
    assert.equal(net.junctions.length,1)
    assert.equal(net.junctions[0].angles.length,3)
    assert.deepEqual(net.snap([1.12,.05]),[1,0])
  }
  assert.equal(roadNetwork([trunk]).junctions.length,0)
  assert.deepEqual(trunk,original)
})
test('Crossings at sample boundaries have four arms and touching ends have two',()=>{
  const x=road([-3,0],[0,0],[3,0]),z=road([0,5],[0,0],[0,-5])
  const net=roadNetwork([x,z,road([3,0],[4,0]),road([0,1],[1,2])])
  assert.deepEqual(net.junctions.map(n=>n.angles.length),[4,3])
  assert.equal(new Set(net.strokes.map(s=>net.component(s.id))).size,1)
  assert.equal(roadNetwork([trunk,road([1,1],[3,1])]).junctions.length,0)
  assert.equal(roadNetwork([road([-1,-1],[1,1],[-1,1],[1,-1])]).junctions[0].angles.length,4)
})
test('Example roads form a connected network. Older untyped roads still open',()=>{
  const w=generate()
  const net=roadNetwork(w.paths)
  assert.equal(net.junctions.length,3)
  assert.deepEqual(new Set(net.strokes.map(s=>s.kind)),new Set(['dirt','stone','cart','trail']))
  assert.deepEqual(roadKinds,Object.keys(styles))
  for(const p of w.paths)delete p.kind
  assert.ok(roadNetwork(validate(w).paths).strokes.every(s=>s.kind==='dirt'))
  w.paths.at(-1).kind='invalid'
  assert.throws(()=>validate(w))
})
test('Types take different, repeatable curves around high ground and retain exact endpoints',()=>{
  const h=(x,z)=>.32+Math.max(0,3-Math.hypot(x,z))
  const p=roadPlanner(blank(),h),a=[-7.85,.15],b=[8.13,-.19]
  const routes=roadKinds.map(kind=>{
    const path=p.route(a,b,kind)
    assert.deepEqual(path[0],a)
    assert.deepEqual(path.at(-1),b)
    assert.ok(path.every(pt=>h(...pt)<.75))
    assert.deepEqual(p.route(a,b,kind),path)
    return JSON.stringify(path)
  })
  assert.equal(new Set(routes).size,roadKinds.length)
})
test('Routes skirt lakes during smoothing, refuse open water and reuse the correct disconnected region',()=>{
  const h=(x,z)=>Math.hypot(x,z)<2||Math.abs(x-6)<.45?0:.31
  const p=roadPlanner(blank(),h)
  assert.equal(p.route([-5,0],[0,0]),null)
  assert.equal(p.route([-5,0],[8,0]),null)
  assert.equal(p.route([9,0],[4,0]),null)
  assert.ok(p.route([7,1],[9,0]))
  for(const kind of roadKinds){
    const path=p.route([-5,0],[4,0],kind)
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      for(let j=0;j<=10;j++)assert.ok(h(...a.map((v,k)=>v+(b[k]-v)*j/10))>0)
    }
  }
})
test('Avoids a parallel overlap and crosses a transverse road cleanly',()=>{
  const world=blank()
  world.paths=[trunk]
  const p=roadPlanner(world,flat)
  const parallel=p.route([-7,0],[7,0],'stone').filter(([x])=>Math.abs(x)<4)
  assert.ok(parallel.every(([,z])=>Math.abs(z)>.5))
  const crossing=road(...p.route([0,-5],[0,5]))
  assert.equal(roadNetwork([trunk,crossing]).junctions.length,1)
})
test('The chosen crossing favors the narrow stretch of a river',()=>{
  const samples=Array.from({length:401},(_,i)=>({x:0,z:i/10-20,width:Math.abs(i/10-22)<.9?.12:1.6}))
  const p=roadPlanner(blank(),flat,[{samples}])
  const route=p.route([-6,0],[6,0])
  assert.ok(route.some(([x,z])=>Math.abs(x)<.25&&Math.abs(z-2)<.9))
})
test('Village links connect to an existing road, skip duplicates and survive JSON export',()=>{
  const w=blank()
  w.paths=[trunk];w.villages=[[-5,0],[5,0],[1,4]]
  const before=structuredClone(w)
  const result=connectVillages(w,roadPlanner(w,flat),'cart',.28)
  assert.deepEqual(w,before)
  assert.equal(result.complete,true)
  assert.equal(result.added.length,1)
  w.paths.push(...result.added)
  const loaded=validate(JSON.parse(JSON.stringify(w)))
  assert.deepEqual(loaded,w)
  assert.equal(roadNetwork(loaded.paths).junctions.length,1)
  assert.deepEqual(connectVillages(loaded,roadPlanner(loaded,flat),'stone',.4).added,[])
})
test('Separate islands each get local connections without a sea crossing',()=>{
  const w=blank()
  w.villages=[[-4,0],[4,0],[-5,4],[5,4]]
  const result=connectVillages(w,roadPlanner(w,x=>Math.abs(x)<.7?0:.25),'trail',.14)
  assert.equal(result.complete,false)
  assert.equal(result.added.length,2)
  for(const {points} of result.added)assert.equal(new Set(points.map(([x])=>Math.sign(x))).size,1)
})

test('Freehand corners and a tight switchback stay on the stroke through save and reload',()=>{
  const samples=[[0,0],[1,0],[1,1],[.92,1],[.92,.2],[.86,.18]]
  const points=drawnRoad(samples,samples.at(-1))
  assert.deepEqual(points,samples)
  const w=blank()
  w.paths.push({type:'Road',width:.14,linear:true,kind:'trail',points})
  const saved=validate(JSON.parse(JSON.stringify(w)))
  const rendered=roadNetwork(saved.paths).strokes[0].samples.map(v=>[v.x,v.z])
  assert.deepEqual(rendered,samples)
})
test('Freehand preserves a corner less than a brush width from a snapped end',()=>{
  const samples=[[0,0],[1,0],[1,.13],[1.05,.13]]
  const points=drawnRoad(samples,[1.05,.13],[1.1,.13])
  assert.deepEqual(points,[[0,0],[1,0],[1,.13],[1.1,.13]])
  assert.deepEqual(drawnRoad([[0,0]],[0,0]),[])
  assert.deepEqual(drawnRoad([[0,0],[.5,.005],[1,0]],[1,0]),[[0,0],[1,0]])
})
test('Route follows both sides of a deliberate S bend with all road types',()=>{
  const planner=roadPlanner(blank(),flat)
  const guide=[[-5,0],[-3,2],[-1,2],[1,-2],[3,-2],[5,0]]
  for(const kind of roadKinds){
    const line=planner.guidedRoute(guide,kind)
    let index=-1
    for(const [x,z] of guide){
      const next=line.findIndex(p=>p[0]===x&&p[1]===z)
      assert.ok(next>index,kind+' missed a bend')
      index=next
    }
  }
})
test('Guided routes can bypass a wet waypoint without moving the remaining bend',()=>{
  const height=(x,z)=>Math.hypot(x,z)<1?0:.4
  const planner=roadPlanner(blank(),height)
  const line=planner.guidedRoute([[-4,0],[0,0],[2,2],[4,0]],'dirt')
  assert.ok(line.every(p=>height(...p)>0))
  assert.ok(line.some(([x,z])=>x===2&&z===2))
  assert.deepEqual(line.at(-1),[4,0])
})

function maxTurn(line){
  let worst=0
  for(let i=1;i<line.length-1;i++){
    const [a,b]=line[i-1],[x,z]=line[i],[c,d]=line[i+1]
    const u=x-a,v=z-b,s=c-x,t=d-z
    assert(Math.hypot(u,v)>1e-6&&Math.hypot(s,t)>1e-6)
    worst=Math.max(worst,Math.abs(Math.atan2(u*t-v*s,u*s+v*t)))
  }
  return worst*180/Math.PI
}

test('Route rounds consecutive turns without losing pins or creating extra junctions',()=>{
  const planner=roadPlanner(blank(),flat)
  for(const kind of roadKinds){
    for(const guide of [[[0,.5],[2,.5],[2,3],[4,3]],[[0,0],[1,0],[1,1],[2,1]]]){
      const line=planner.guidedRoute(guide,kind)
      assert(maxTurn(line)<25,kind)
      assert.deepEqual(planner.guidedRoute(guide,kind),line)
      for(const p of guide)assert(line.some(q=>q[0]===p[0]&&q[1]===p[1]))
      assert.equal(roadNetwork([road(...line)]).junctions.length,0)
    }
  }
})

test('Route bends inward on a narrow cape without crossing the shore or climbing a cliff',()=>{
  const guide=[[0,0],[1.92,0],[1.92,1.92],[0,1.92]]
  const onCape=(x,z)=>x<=1.92&&z>=0&&z<=1.92
  for(const outside of [0,2]){
    const planner=roadPlanner(blank(),(x,z)=>onCape(x,z)?.36:outside)
    const line=planner.guidedRoute(guide,'dirt')
    assert.deepEqual(line[0],guide[0])
    assert.deepEqual(line.at(-1),guide.at(-1))
    assert(line.every(p=>onCape(...p)))
    assert(maxTurn(line)<20)
    for(const [x,z] of guide)assert(line.some(([u,v])=>Math.hypot(u-x,v-z)<.17))
  }
})

test('Blending leaves a crossing at a guide point in place',()=>{
  const world=blank()
  world.paths=[trunk]
  const planner=roadPlanner(world,flat)
  const guide=[[-2,-2],[0,0],[2,.8]]
  const path=road(...planner.guidedRoute(guide,'cart'))
  const net=roadNetwork([trunk,path])
  assert.equal(net.junctions.length,1)
  assert.deepEqual(net.junctions[0].p,[0,0])
})
