import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate} from './dist/world.js'
import {planPlaces} from './dist/settlements.js'
import {roadNetwork} from './dist/roads.js'
import {inside,fieldPoint} from './dist/farms.js'
import {distance,canMove,waterfront} from './dist/landmarks.js'
import {radiusOf} from './dist/biomes.js'
import {placement} from './dist/placement.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'

const flat=()=>.39,clear=()=>false,empty=roadNetwork([])
const world=(type,seed=931)=>({...generate(seed,'blank'),villages:[[0,0,type,true]]})
const types=['Village','Town','City']
test('Coastal piers and skiffs require the shoreline or bank to adjoin the settlement',()=>{
  for(const type of types){
    const w=world(type),site=w.villages[0],r=radiusOf(site)
    for(const gap of [.07,.15,.65]){
      const shore=r+gap
      const height=x=>Math.max(0,Math.min(.4,shore-x))
      const ports=waterfront(site,w,height,clear,{},[])
      assert.equal(ports.length,Number(gap<.12))
      const x=shore+.08,wet=u=>Math.abs(u-x)<.08
      const channels=[{samples:[-2,2].map(z=>({x,z,width:.16}))}]
      assert.equal(waterfront(site,w,flat,wet,{channels},[]).length,Number(gap<.12))
    }
    const far=planPlaces(w,empty,x=>Math.max(0,Math.min(.4,.9-x)),clear,clear)
    assert.equal(far.ports.length,0)
    assert(!far.lanes.some(l=>l.at(-1)[0]>.87))
  }
})
test('Seeded farm tracks leave real streets, remain outside walls and serve fields on both slopes',()=>{
  for(const type of types)for(const seed of [2,57,931,1034]){
    const w=world(type,seed)
    const height=(x,z)=>.47+.045*x-.071*z
    const plan=planPlaces(w,empty,height,clear,clear)
    assert.deepEqual(plan.farms.filter(l=>l.role!=='cottage').map(l=>l.role),['barn','mill'])
    assert(!plan.lots.some(l=>['barn','mill'].includes(l.role)))
    assert(plan.fields.some(f=>f.orchard&&f.trees.length===12))
    for(const track of plan.tracks){
      assert(plan.lanes.some(l=>distance(l.at(-1),track[0])<1e-6))
      assert(track.every(p=>!inside(p,plan.boundaries[0],.05)))
    }
    for(const field of plan.fields){
      assert(!canMove(plan,w,height,clear,field.p,'x'))
      assert(plan.tracks.some(t=>t.some(p=>distance(field.poly[0],p)<.061)))
      for(const p of [...field.poly,...field.trees.map(t=>t.p),field.p]){
        assert(!inside(p,plan.boundaries[0],.05))
        assert(!plan.fields.some(f=>f!==field&&inside(p,f.poly)))
      }
    }
    assert.deepEqual(plan,planPlaces(validate(JSON.parse(JSON.stringify(w))),empty,height,clear,clear))
  }
})
test('Roadside farms avoid painted routes, nearby towns, deep water and channel banks',()=>{
  const w=world('City')
  w.villages.push([1.65,.25,'Town',true])
  const road=roadNetwork([{type:'Road',width:.2,points:[[-4,0],[4,0]],linear:true}])
  const height=(x,z)=>z<-.89?0:.4,wet=(x,z)=>Math.abs(z-.62)<.09
  const occupied=(x,z)=>Math.abs(z)<.05||wet(x,z)
  const plan=planPlaces(w,road,height,occupied,wet)
  assert(plan.tracks.some(t=>road.nearest(t[0],.001)))
  assert(plan.fields.length>=3)
  for(const f of plan.fields)for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
    const p=fieldPoint(f.poly,i/8,j/8)
    assert(!occupied(...p)&&height(...p)>.1)
    assert(!plan.boundaries.some(poly=>inside(p,poly)))
  }
  for(const t of plan.tracks)assert(t.every(p=>height(...p)>.1&&!wet(...p)))
})
test('Placement previews enforce limits, preserve map data and match planned farms on an open site',t=>{
  const old=[globalThis.document,globalThis.Path2D]
  t.after(()=>{[globalThis.document,globalThis.Path2D]=old})
  globalThis.Path2D=class{moveTo(){} lineTo(){}}
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(t,k)=>t[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const w=world('Town')
  for(let q=-4;q<=4;q++)for(let r=-4;r<=4;r++)w.cells[q+','+r]=0
  const land=terrain(new Scene())
  land.ground(w);land.paths(w.paths)
  const saved=JSON.stringify(w),before=JSON.stringify(land.plan)
  const propose=p=>placement(w,land,p,'Town',true)
  assert.match(propose([.5,.05]).reason,/close/)
  assert.match(propose([12,11]).reason,/dry/)
  assert.match(propose([30.1,5]).reason,/edge/)
  assert.equal(propose([0,.04]).site[4],1)
  const result=propose([2.65,0])
  assert(result.plan.fields.length>0)
  assert.equal(JSON.stringify(w),saved)
  assert.equal(JSON.stringify(land.plan),before)
  w.villages.push(result.site)
  land.paths(w.paths)
  const actual=land.plan.districts[1]
  for(const k of ['fields','tracks','lots','boundaries'])assert.deepEqual(result.plan[k],actual[k])
})
