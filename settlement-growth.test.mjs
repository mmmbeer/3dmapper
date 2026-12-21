import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate,reroll,root} from './dist/world.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'
import {roadNetwork} from './dist/roads.js'
import {planPlaces} from './dist/settlements.js'
import {islands} from './dist/islands.js'
import {overlaps} from './dist/urban.js'
import {editHistory} from './dist/history.js'
import {distance,closest,canMove} from './dist/landmarks.js'
import {hexMiles,miles,roadWeight,riverWeight} from './dist/scale.js'
import {details} from './dist/details.js'

const clear=()=>false,flat=()=>.4
const road=(z=0)=>({type:'Road',width:.18,linear:true,points:[[-6,z],[6,z]]})
const canal=(x=.95)=>({path:{type:'River'},samples:[-5,5].map(z=>({x,z,width:.15,h:.32}))})
function world(type='City',seed=931){
  return {...generate(seed,'blank'),villages:[[0,0,type,true]]}
}
test('Map scale and route weights remain readable across the flow range',()=>{
  assert.equal(miles(hexMiles),root)
  assert(roadWeight(.18)<.06&&roadWeight(.25)>roadWeight(.18))
  assert(riverWeight(.32)<.14&&riverWeight(.32)>riverWeight(.12))
})
test('Frontages, oriented footprints, stable growth and defenses across seeds',()=>{
  const net=roadNetwork([])
  for(let seed=810;seed<823;seed++){
    const counts=[]
    for(const type of ['Village','Town','City']){
      const w=world(type,seed)
      const plan=planPlaces(w,net,flat,clear,clear)
      const {lots,boundaries:[poly]}=plan
      counts.push(lots.length)
      assert(poly.length>=4&&poly.length<17)
      const radii=poly.map(p=>Math.hypot(...p))
      assert(Math.max(...radii)-Math.min(...radii)>.017)
      for(const [i,l] of lots.entries()){
        const [x,z]=l.p
        const toward=[l.street[0]-x,l.street[1]-z]
        assert(Math.abs(toward[0]*l.front[1]-toward[1]*l.front[0])<1e-6)
        assert(toward[0]*l.front[0]+toward[1]*l.front[1]>l.halfD)
        assert(!lots.slice(i+1).some(b=>overlaps(l,b)))
        for(const corner of l.corners)for(const [j,p] of poly.entries()){
          const q=poly[(j+1)%poly.length]
          assert(distance(corner,closest(corner,p,q))>.06)
        }
      }
    }
    assert(counts[0]>=6&&counts[1]>=13&&counts[2]>=31,counts.join(','))
    assert(counts[0]<counts[1]&&counts[1]<counts[2])
  }
})
test('Through roads receive two gate arches and side roads get a connecting lane',()=>{
  for(const z of [0,.09,-.14]){
    const plan=planPlaces(world(),roadNetwork([road(z)]),flat,(x,y)=>Math.abs(y-z)<.041,clear)
    for(const side of [-1,1]){
      assert(plan.gates.some(({p,q})=>p[0]*side>0&&(p[1]-z)*(q[1]-z)<=0))
    }
    assert(plan.lots.filter(l=>l.corners).every(l=>l.corners.every(p=>Math.abs(p[1]-z)>=.041)))
  }
  const plan=planPlaces(world(),roadNetwork([road(1.05)]),flat,clear,clear)
  assert(plan.lanes.some(v=>v.at(-1)[1]===1.05))
})
test('Sea and inland piers reach clear water. River skiffs use the channel bearing',()=>{
  for(const kind of ['sea','lake','river']){
    const river=kind==='river',height=river?flat:x=>Math.max(0,Math.min(.4,.64-x))
    const wet=x=>river&&Math.abs(x-.64)<.1
    const plan=planPlaces(world(),roadNetwork([]),height,wet,wet,{channels:river?[canal(.64)]:[],ocean:()=>kind==='sea'})
    const [port]=plan.ports
    assert.equal(port.kind,kind)
    assert(height(...port.base)>.006)
    assert(plan.lanes.some(l=>distance(l.at(-1),port.base)<1e-6))
    if(river){
      assert.equal(port.boat[0],.64)
      assert(Math.abs(Math.cos(port.angle))<1e-6)
    }else assert.equal(height(...port.boat),0)
    const parts=[]
    details(plan,height,(name,tint,...args)=>{assert(args.every(Number.isFinite));parts.push(name)})
    assert(parts.includes('hull'))
    assert.equal(parts.includes('mainSail'),!river)
  }
})
test('Riverfront blocks stay on the served bank and walls do not cross the river',()=>{
  const wet=x=>Math.abs(x-.32)<.092,channel=canal(.32)
  const plan=planPlaces(world(),roadNetwork([]),flat,wet,wet,{channels:[channel]})
  assert(plan.lots.filter(l=>l.corners).every(l=>l.corners.every(p=>p[0]<.23)))
  assert(plan.walls.every(({p})=>p[0]<.23))
  assert.equal(plan.ports[0].kind,'river')
})
test('Moves on both route types survive reload and undo without reflowing other landmarks',()=>{
  const w=generate(920,'blank')
  w.paths=[road()]
  const blocked=(x,z)=>Math.abs(z)<.05||Math.abs(x-.95)<.105
  const plan=w=>planPlaces(w,roadNetwork(w.paths),flat,blocked,x=>Math.abs(x-.95)<.105,{channels:[canal()]})
  const a=plan(w),before=JSON.stringify(w),h=editHistory()
  const r=a.landmarks.find(l=>l.id.startsWith('r:')),v=a.landmarks.find(l=>l.id.startsWith('w:'))
  const p=[-2.5,1.7],q=[2,3.3]
  assert(!canMove(a,w,flat,blocked,[2,0],r.id))
  assert(!canMove(a,w,flat,blocked,v.p,r.id))
  assert(canMove(a,w,flat,blocked,p,r.id))
  w.moves={[r.id]:p,[v.id]:q}
  const after=JSON.stringify(w),b=plan(validate(JSON.parse(after)))
  assert.deepEqual(b.landmarks.map(l=>l.p),a.landmarks.map(l=>w.moves[l.id]??l.p))
  assert.deepEqual(b.landmarks.map(l=>l.role),a.landmarks.map(l=>l.role))
  h.commit(before,after)
  assert.deepEqual(plan(h.step(false,after)),a)
  assert.deepEqual(plan(h.step(true,before)),b)
  assert.throws(()=>validate({...w,moves:{[r.id]:[0,31]}}))
})
test('Seven distinct island families cycle locally. Mountain rerolls match full rebuilds',t=>{
  const w=generate(377,'blank')
  w.cells={'0,0':17,'4,0':3,'-4,0':3}
  const families=new Set()
  for(let i=0;i<7;i++){
    families.add(islands(w)[0].family)
    reroll(w,'0,0')
  }
  assert.equal(families.size,7)
  const old=globalThis.document
  t.after(()=>{globalThis.document=old})
  globalThis.document={createElement:()=>({getContext:()=>({})})}
  const land=terrain(new Scene())
  land.ground(w)
  const before=land.snapshot().array,remote=land.elevation(-4*root,0)
  reroll(w,'4,0')
  land.ground(w,[[4,0]])
  const partial=land.snapshot().array
  assert.notDeepEqual(before,partial)
  assert.equal(land.elevation(-4*root,0),remote)
  land.ground(validate(JSON.parse(JSON.stringify(w))))
  assert.deepEqual(land.snapshot().array,partial)
  assert.throws(()=>validate({...w,variants:{'4,0':-1}}))
})
test('A settlement can reroll independently of its neighbor, with repeatable sloped foundations',()=>{
  const w=world()
  w.villages.push([4,0,'Town',true])
  const slope=(x,z)=>.55+x*.12+z*.06
  const layout=w=>planPlaces(w,roadNetwork([]),slope,clear,clear)
  const old=layout(w)
  w.villages[0].push(1)
  const next=layout(validate(JSON.parse(JSON.stringify(w))))
  assert.notDeepEqual(old.boundaries[0],next.boundaries[0])
  assert.deepEqual(old.boundaries[1],next.boundaries[1])
  assert(next.lots.every(l=>l.high>=slope(...l.p)&&l.low<=slope(...l.p)))
  assert.deepEqual(next,layout(w))
  w.villages[0][4]=-1
  assert.throws(()=>validate(w))
})
