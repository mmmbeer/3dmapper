import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate,ruralKinds} from './dist/world.js'
import {roadNetwork} from './dist/roads.js'
import {planPlaces} from './dist/settlements.js'
import {ruralProposal} from './dist/rural.js'
import {editHistory} from './dist/history.js'
import {inside,fieldPoint} from './dist/farms.js'
import {bearing,distance,offset} from './dist/landmarks.js'
import {Group,Matrix4,Vector3} from './dist/lib/three.module.min.js'
import {populate} from './dist/scenery.js'
import {ruralTile} from './dist/tiles.js'

const flat=()=>.4,clear=()=>false
const road={type:'Road',kind:'dirt',width:.18,linear:true,points:[[-8,0],[8,0]]}
const net=roadNetwork([road]),empty=roadNetwork([])
const pavement=(x,z)=>Math.abs(z)<.043
function world(rural=[],villages=[]){
  return {...generate(931,'blank'),villages,rural}
}
const plan=w=>planPlaces(w,net,flat,pavement,clear)
test('Four independent brushes keep their footprint, buildings and paths through the map format',()=>{
  const w=world(ruralKinds.map((type,i)=>[i*1.75,.67,type]))
  const original=JSON.stringify(w)
  const initial=plan(w)
  const [farm,field,orchard,mill]=initial.rural
  assert.deepEqual(farm.farms.map(f=>f.role),['barn','cottage'])
  assert.equal(farm.fields.length,1)
  assert.deepEqual(field.farms.map(f=>f.role),['cottage'])
  assert.equal(field.fields[0].trees.length,0)
  assert.equal(orchard.farms.length,0)
  assert(orchard.fields[0].trees.length>=9)
  assert.equal(mill.fields.length,0)
  assert.equal(mill.farms[0].role,'mill')
  for(const f of initial.rural){
    assert(ruralTile(f.item[2]).includes('<svg'))
    assert.equal(f.to,'road')
    assert(pavement(...f.tracks.at(-1).at(-1)))
    assert(f.poly.every(q=>!pavement(...q)))
  }
  assert.equal(JSON.stringify(w),original)
  assert.deepEqual(plan(validate(JSON.parse(original))),initial)
  const h=editHistory(),before=JSON.stringify(world())
  h.commit(before,original)
  assert.equal(h.step(false,original).rural.length,0)
  assert.deepEqual(plan(h.step(true,before)),initial)
  for(const item of [[0,0,'House'],[0,Infinity,'Farm'],[0,31,'Field'],[null,0,'Orchard'],[0,0,'Farm',1]]){
    assert.throws(()=>validate(world([item])))
  }
})
test('Painting a road later connects standalone plots and clearing it restores the original layout',()=>{
  const w=world([[0,.55,'Farm'],[1,.84,'Windmill']])
  const before=planPlaces(w,empty,flat,clear,clear)
  assert(before.rural.every(f=>!f.to&&!f.reason))
  assert(plan(w).rural.every(f=>f.to==='road'))
  assert.deepEqual(planPlaces(w,empty,flat,clear,clear),before)
})
test('Opposite plots continue a crossroads. Adjacent plots share the same turnoff',()=>{
  const [a,b]=plan(world([[0,.62,'Field'],[.13,-.61,'Orchard']])).rural.map(f=>f.tracks.at(-1))
  assert.deepEqual(a.at(-1),b.at(-1))
  assert(Math.cos(bearing(a.at(-1),a.at(-2))-bearing(b.at(-1),b.at(-2)))<-.95)
  const row=plan(world(Array.from({length:6},(_,i)=>[i*.55,.76,'Field']))).rural
  const links=row.map(f=>f.tracks.at(-1))
  assert(row.every(f=>f.to==='road'))
  assert(links.filter(l=>pavement(...l.at(-1))).length<=3)
  for(const [i,line] of links.entries()){
    const end=line.at(-1)
    assert(pavement(...end)||links.slice(0,i).some(l=>l.some(q=>distance(q,end)<.02)))
  }
})
test('Wall gates, roads and rivers constrain painted windmills and orchards',()=>{
  const w=world([],[[0,0,'Town',true]])
  const a=planPlaces(w,empty,flat,clear,clear)
  const preview=(p,type='Orchard')=>ruralProposal([...p,type],a,w,empty,flat,clear,clear)
  assert(preview([0,0]).reason)
  const sample=Array.from({length:12},(_,i)=>preview(offset([0,0],i*Math.PI/6,1),'Windmill'))
  const connected=sample.filter(f=>f.to==='town')
  assert(connected.length>=6)
  for(const f of connected){
    assert(f.tracks.at(-1).every(p=>!inside(p,a.boundaries[0],.04)))
    assert(a.lanes.some(l=>l.some(q=>distance(f.tracks.at(-1).at(-1),q)<.02)))
  }
  const wet=(x,z)=>Math.abs(z-.34)<.065
  const b=planPlaces(world([[0,.85,'Orchard']]),net,flat,(x,z)=>pavement(x,z)||wet(x,z),wet)
  assert.equal(b.rural[0].tracks.length,0)
  assert.equal(b.rural[0].fields.length,1)
  assert(plan(world([[0,0,'Windmill']])).rural[0].reason)
})
test('Crowded road frontage uses shared street junctions, adaptable fields and clear walls',()=>{
  const villages=[[-1.1,.55,'Village',false],[0,-.5,'Village',false],[.34,.39,'Village',false],[1.4,.47,'Village',false]]
  const w=world([],villages)
  const p=plan(w)
  const joins=p.tracks.filter(t=>pavement(...t[0]))
  assert(joins.length>=2)
  assert(joins.some(t=>p.lanes.some(l=>distance(l.at(-1),t[0])<.001)))
  for(const [i,t] of joins.entries()){
    for(const other of joins.slice(i+1)){
      const d=distance(t[0],other[0])
      assert(d<.001||d>.55)
    }
    assert(t.slice(6).every(q=>!pavement(...q)))
  }
  for(const f of p.fields){
    for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
      const q=fieldPoint(f.poly,i/8,j/8)
      assert(!pavement(...q))
      assert(!p.fields.some(g=>g!==f&&inside(q,g.poly)))
    }
  }
  assert(p.fields.some(f=>Math.abs(distance(f.poly[0],f.poly.at(-1))-distance(fieldPoint(f.poly,1,0),fieldPoint(f.poly,1,1)))>.04))
})
test('Windmill rotors turn slowly about a fixed axle without moving towers or farmland',()=>{
  const w=world([[0,.6,'Windmill']],[[2,1,'Town',true]])
  const p=plan(w),group=new Group()
  const controller=populate(group,w,flat,pavement,[],[],net,[],p)
  const rotor=group.getObjectByName('Windmill sails')
  assert(rotor.count>=2)
  const rest=group.children.filter(m=>m!==rotor).map(m=>m.instanceMatrix.array.slice())
  const a=new Matrix4(),b=new Matrix4()
  rotor.getMatrixAt(0,a)
  controller.rotate(1)
  rotor.getMatrixAt(0,b)
  const axis=(mat,c)=>new Vector3().setFromMatrixColumn(mat,c)
  assert(axis(a,3).equals(axis(b,3)))
  assert(axis(a,2).equals(axis(b,2)))
  const turn=axis(a,0).angleTo(axis(b,0))
  assert(turn>=2*Math.PI/26-.001&&turn<=2*Math.PI/20+.001)
  assert.deepEqual(group.children.filter(m=>m!==rotor).map(m=>m.instanceMatrix.array),rest)
})
test('A short detour goes around a rocky outcrop but cannot run through it',()=>{
  const w=world([[0,1.07,'Windmill']])
  const obstacle=(x,z)=>Math.abs(x)<.415&&z>.39&&z<.54
  const p=planPlaces(w,net,flat,(x,z)=>pavement(x,z)||obstacle(x,z),clear)
  const plot=p.rural[0]
  assert.equal(plot.to,'road')
  assert(plot.tracks[0].some(([x])=>Math.abs(x)>.415))
  assert(!plot.tracks[0].some(q=>obstacle(...q)))
})
