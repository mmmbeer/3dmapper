import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate} from './dist/world.js'
import {planPlaces} from './dist/settlements.js'
import {roadNetwork} from './dist/roads.js'
import {inside,fieldPoint,furrows} from './dist/parcels.js'
import {closest,distance} from './dist/landmarks.js'
import {enclose,fieldDetails} from './dist/edges.js'

const flat=()=>.38,clear=()=>false
const road=roadNetwork([{type:'Road',width:.18,kind:'dirt',linear:true,points:[[-6,0],[6,0]]}])
const pavement=(x,z)=>Math.abs(z)<.05

test('The same plot follows a concave riverbank and a road without losing its broad ends',()=>{
  const w={...generate(931,'blank'),rural:[[0,.24,'Field']]}
  const bank=x=>.51-.163*Math.exp(-((x/.126)**2))
  const wet=(x,z)=>Math.abs(z-bank(x))<.048
  const plan=planPlaces(w,road,flat,(x,z)=>pavement(x,z)||wet(x,z),wet)
  const f=plan.fields[0]
  assert(f.poly.length>10)
  assert(!inside([0,.386],f.poly))
  assert(inside([-.212,.397],f.poly)&&inside([.212,.397],f.poly))
  for(let i=0;i<=60;i++)for(let j=0;j<=30;j++){
    const [x,z]=fieldPoint(f.poly,i/60,j/30)
    assert(z<bank(x)-.048&&z>.05)
  }
  assert(furrows(f).every(row=>row.every(p=>inside(p,f.poly))))
  assert(distance(f.gate.center,plan.tracks[0][0])<1e-6)
})

test('All woodland types constrain painted plots and recover after a terrain edit',()=>{
  const w={...generate(43,'blank'),rural:[[.591,.238,'Field']]}
  const make=()=>planPlaces(w,road,flat,pavement,clear)
  const initial=make()
  assert(initial.fields[0].poly.some(p=>p[0]>.8661))
  for(const id of [1,8,10,11]){
    w.cells['1,0']=id
    const f=make().fields[0]
    assert(f.poly.every(p=>p[0]<.836))
    assert(inside([.591,.238],f.poly))
    assert(f.poly.some(p=>p[0]>.68))
  }
  delete w.cells['1,0']
  assert.deepEqual(make(),initial)
})

test('Boundary openings straddle the real entrance, including an entrance at a corner',()=>{
  const poly=[[0,0],[.5,0],[.5,.57],[0,.57]]
  for(const entry of [[.5,.57],[0,0],[.27,0],[0,.009]]){
    const f={poly,p:[.25,.27]}
    enclose(f,17,entry)
    assert(distance(f.gate.center,entry)<1e-8)
    for(const post of [f.gate.left,f.gate.right]){
      assert(f.edges.some(e=>e.points.some(p=>distance(p,post)<1e-8)))
    }
    for(const {points} of f.edges)for(let j=1;j<points.length;j++){
      assert(distance(entry,closest(entry,points[j-1],points[j]))>.032)
    }
  }
})

test('Village gates face their own lane. Fence rails, stone walls and hedges follow ground height',()=>{
  const w={...generate(77,'blank'),villages:[[0,0,'City',true],[4,0,'Town',false]]}
  const hill=(x,z)=>.38+x*.03+z*.04
  const plan=planPlaces(w,roadNetwork([]),hill,clear,clear)
  const styles=new Set()
  for(const f of plan.fields){
    const {approach,center}=f.gate
    assert(distance(approach.at(-1),center)<1e-6)
    assert(plan.tracks.some(line=>line.some((q,i)=>i&&distance(approach[0],closest(approach[0],line[i-1],q))<1e-6)))
    f.edges.forEach(e=>styles.add(e.type))
    let count=0
    fieldDetails(f,hill,(_,tint,x,y,z,...dims)=>{
      count++
      assert([x,y,z,...dims].every(Number.isFinite))
      assert(Math.abs(y-hill(x,z))<.05)
    })
    assert(count>15)
  }
  assert.deepEqual(styles,new Set(['stone','hedge','fence']))
})

test('A short road frontage can get a direct gate when the adjacent path is too short to branch',()=>{
  const w={...generate(931,'blank'),rural:[[0,.28,'Field'],[.52,.29,'Field']]}
  const p=planPlaces(w,road,flat,pavement,clear)
  assert(p.rural.every(f=>f.to==='road'&&f.fields[0].gate))
  const isolated=planPlaces(w,roadNetwork([]),flat,clear,clear)
  assert(isolated.fields.every(f=>!f.gate))
})
