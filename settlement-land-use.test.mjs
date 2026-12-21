import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate} from './dist/world.js'
import {roadNetwork} from './dist/roads.js'
import {planPlaces} from './dist/settlements.js'
import {radiusOf,lotFloor} from './dist/biomes.js'
import {farmReach} from './dist/farms.js'
import {furrows} from './dist/parcels.js'
import {distance,waterfront} from './dist/landmarks.js'
import {inSite} from './dist/outlines.js'
import {placement} from './dist/placement.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution} from './dist/heightfield.js'
import {sampleGrid} from './dist/generation-core.js'

const empty=roadNetwork([]),clear=()=>false,flat=()=>.36
const types=['Village','Town','City']
const world=site=>({...generate(931,'blank'),villages:[site]})
const plan=(site,height=flat,water={},wet=clear)=>planPlaces(world(site),empty,height,wet,wet,water)
const outline=[[-1.6,-.4],[1.6,-.4],[1.6,.4],[-1.6,.4]]

test('Open farmland fills several approaches, with every edge and track inside its size limit',()=>{
  let last=0
  for(const [rank,type] of types.entries()){
    const site=[0,0,type,true],p=plan(site)
    assert(p.fields.length>last&&p.fields.length>=[6,10,15][rank])
    last=p.fields.length
    assert(p.tracks.length>=2)
    assert(p.fields.some(f=>f.orchard&&f.trees.length>=8))
    assert(p.fields.some(f=>f.pasture&&furrows(f).length===0))
    for(const q of [...p.fields.flatMap(f=>f.poly),...p.tracks.flat(),...p.farms.map(l=>l.p)]){
      assert(distance(site,q)<=radiusOf(site)+farmReach[rank]+1e-8)
    }
  }
})

test('Automatic farms avoid barren land, beach sand and steep slopes',()=>{
  const w=world([0,0,'City',true])
  for(const id of [4,6,1,5,3]){
    for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)w.cells[x+','+z]=id
    assert.equal(planPlaces(w,empty,flat,clear,clear).fields.length,0)
  }
  const mixed=plan(w.villages[0],(x,z)=>.38+Math.max(0,x-.4)*.58)
  assert(mixed.fields.length>=4)
  assert(mixed.fields.every(f=>f.p[0]<.45))
  assert.equal(plan(w.villages[0],()=>.15).fields.length,0)
})

test('Long painted towns reach the coast from a local street and use gates for farmland',()=>{
  for(const walls of [true,false]){
    const site=[0,0,'Town',walls,1,outline]
    const height=x=>Math.max(0,Math.min(.38,(1.81-x)*.33))
    const p=plan(site,height)
    const [dock]=p.ports
    assert.equal(dock.kind,'sea')
    assert(dock.base[0]>1.6&&height(...dock.base)>.006)
    assert.equal(height(...dock.boat),0)
    assert(p.lanes.some(l=>distance(l.at(-1),dock.base)<1e-6&&distance(l[0],dock.start)<1e-6))
    assert(p.lanes.filter(l=>l.some(q=>distance(q,dock.start)<1e-6)).length>=2)
    assert(p.fields.length>=5)
    assert(p.fields.every(f=>f.poly.every(q=>!inSite(site,q)&&inSite(site,q,farmReach[1]+.001))))
    if(walls)assert(p.tracks.every(t=>p.gates.some(g=>distance(g.p,t[0])<.09)))
  }
})

test('A gently sloped apron can reach a pier, but steep cliffs, bridges and distant beaches cannot',()=>{
  const site=[0,0,'Village',false]
  const h=(gap,slope)=>x=>Math.max(0,Math.min(.38,(radiusOf(site)+gap-x)*slope))
  const coast=(height,options={})=>waterfront(site,world(site),height,clear,options,[])
  assert.equal(coast(h(.27,.34)).length,1)
  assert.equal(coast(h(.27,.34),{blocked:x=>x>.44}).length,0)
  assert.equal(coast(h(.50,.34)).length,0)
  assert.equal(coast(h(.05,3)).length,0)
  const wet=x=>x>.34
  assert.equal(coast(flat).length,0)
  assert.equal(plan(site,flat,{lake:wet},wet).ports[0].kind,'lake')
})

test('A painted waterfront connects to a river with a skiff on its actual channel',()=>{
  const site=[0,0,'Town',false,1,outline]
  const wet=(x,z)=>Math.abs(z-.51)<.075
  const channels=[{samples:[-3,3].map(x=>({x,z:.51,width:.15}))}]
  const p=plan(site,flat,{channels},wet)
  const [dock]=p.ports
  assert.equal(dock.kind,'river')
  assert(!wet(...dock.base)&&wet(...dock.boat)&&wet(...dock.end))
  assert(p.lanes.some(l=>distance(l.at(-1),dock.base)<1e-6&&l.every(q=>!wet(...q))))
})

test('A low beach on the generated triangle mesh accepts dry lots with a connected pier',()=>{
  const w=generate(931,'blank')
  for(let q=-5;q<=5;q++)for(let r=-4;r<=0;r++)w.cells[q+','+r]=0
  const field=groundField()
  field.update(w)
  const pos={getY:i=>field.base[i]}
  const elevation=(x,z)=>sampleGrid(x,z,pos,resolution)
  const land={elevation,onRiver:clear,previewSite:site=>planPlaces({...w,villages:[site]},empty,elevation,clear,clear)}
  assert(elevation(0,.5)<.14)
  const {plan:p}=placement(w,land,[0,.5],'Town',false)
  assert(p.lots.length>=9)
  assert(p.lots.every(l=>l.corners.every(q=>elevation(...q)>lotFloor)))
  const [pier]=p.ports
  assert(p.lanes.some(l=>distance(l.at(-1),pier.base)<1e-6))
  assert(elevation(...pier.base)>.006&&elevation(...pier.end)<.002&&elevation(...pier.boat)<.002)
  assert(placement(w,land,[0,1.5],'Town',false).reason)
})
