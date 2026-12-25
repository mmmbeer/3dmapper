import {hasCreatures} from './dist/optional-creatures.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {generate,hex,key,rand} from './dist/world.js'
import {siteSurvey} from './dist/atmosphere-sites.js'
import {defaults} from './dist/atmosphere-settings.js'
import {visibleSites,drawActivity} from './dist/atmosphere.js'
import {stream} from './dist/atmosphere-mesh.js'
import {creatureTriangles,marineTriangles,dragonPose,sharkPose} from './dist/creatures.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'

function survey(w,land){
  const it=siteSurvey(w,land)
  let step
  do{step=it.next()}while(!step.done)
  return step.value.filter(s=>['dragon','kraken','shark'].includes(s.kind))
}

function habitat(id){
  const w=generate(1,'blank')
  w.cells['0,0']=id
  w.atmosphere={birds:0,settlements:false,weather:false}
  const sea={depth:()=>.75,distance:()=>2.4,occupied:()=>false,colonies:new Map(),floor:new Map()}
  const ctx={ocean:()=>true}
  const land={plan:{},elevation:()=>0,onRiver:()=>false,atmosphereSites:ctx,reefHabitat:sea}
  return {w,land,ctx,sea}
}

test('Dragons need a high summit and clear air even with birds disabled',()=>{
  const {w,land}=habitat(3)
  while(rand(0,0,w.seed+6230)>.18)w.seed++
  const find=()=>survey(w,land).length
  land.elevation=()=>1.1
  assert.equal(find(),0)
  land.elevation=(x,z)=>3-Math.hypot(x,z)
  assert.equal(find(),1)
  w.features={'0,0':{heights:{land:2}}}
  assert.equal(find(),0)
  w.features={'0,0':{heights:{land:4}}}
  land.elevation=(x,z)=>Math.hypot(x,z)>.8?4:2.7
  assert.equal(find(),0)
  land.elevation=()=>2.8
  for(const settings of [{fantasy:0},{wildlife:false},{activity:0}])
    assert.deepEqual(survey({...w,atmosphere:{...w.atmosphere,...settings}},land),[])
})

test('Only remote, open deep water allows a kraken',()=>{
  const {w,land,sea,ctx}=habitat(18)
  while(rand(0,0,w.seed+6231)>.16)w.seed++
  // Reserve this deep pool for the kraken by excluding long whale circuits.
  ctx.ocean=(x,z)=>Math.hypot(x,z)<1
  const find=()=>survey(w,land).some(s=>s.kind==='kraken')
  assert(find())
  for(const id of [0,17,19,20]){
    w.cells['3,0']=id
    assert(!find())
  }
  delete w.cells['3,0']
  sea.depth=()=>.58
  assert(!find())
  sea.depth=()=>.8
  ctx.ocean=()=>false
  assert(!find())
})

test('Sharks accept medium and shallow water and reject unsafe swim corridors',()=>{
  for(const id of [7,19]){
    const {w,land,sea,ctx}=habitat(id)
    sea.depth=()=>id===19?.21:.46
    w.atmosphere.fantasy=0
    const find=()=>survey(w,land).some(s=>s.kind==='shark')
    assert(find())
    sea.colonies.set('0,0',[])
    assert(!find())
    sea.colonies.clear()
    sea.floor.set('0,0',[{name:'kelp'}])
    assert(!find())
    sea.floor.clear()
    sea.occupied=(x,z)=>Math.hypot(x,z)>.65
    assert(!find())
    sea.occupied=()=>false
    ctx.ocean=()=>false
    assert(!find())
    ctx.ocean=()=>true
    sea.depth=()=>.11
    assert(!find())
  }
})

test('Real example supports all three models, continuous motion and bounded rendering',async t=>{
  const {land,run,sent}=setup(t)
  const w=generate()
  await run(()=>land.rebuild(w))
  const before=structuredClone(w),jobs=sent.length,sites=survey(w,land)
  assert.deepEqual(survey(w,land),sites)
  const dragon=sites.find(s=>s.kind==='dragon'),kraken=sites.find(s=>s.kind==='kraken')
  const sharks=sites.filter(s=>s.kind==='shark')
  assert(dragon&&kraken&&sharks.length>=2)
  const cam=new PerspectiveCamera(36,1,.2,350)
  cam.position.set(0,10,9);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const all=sites.flatMap(s=>Array(3).fill({...s,p:[0,0]}))
  const visible=(options,low=false)=>visibleSites(all,cam,900,{...defaults,...options},low).active
  assert.equal(visible({}).length,3)
  assert.equal(visible({activity:3}).length,4)
  assert.equal(visible({activity:3},true).length,3)
  assert.deepEqual(visible({wildlife:false}),[])
  assert.deepEqual(visible({fantasy:0}).map(s=>s.kind),['shark'])
  const g=stream('air',true,creatureTriangles||1)
  g.camera=cam
  g.underwater=stream('water',true,marineTriangles||1)
  const active=[dragon,kraken,...sharks.slice(0,2)]
  for(let i=0;i<240;i++){
    const t=i*.2
    const d=dragonPose(dragon,t)
    assert(d.y>land.elevation(d.x,d.z)+.35)
    for(const s of sharks){
      const {x,y,z}=sharkPose(s,t)
      assert([7,19].includes(w.cells[key(...hex(x,z))]??7))
      assert(land.reefHabitat.depth(x,z)+y>.065)
    }
    drawActivity(g,active,t,defaults,false)
    for(const layer of [g,g.underwater]){
      const geo=layer.mesh.geometry
      assert.equal(geo.drawRange.count>0,hasCreatures)
      const v=geo.attributes.position.array
      for(let j=1;j<geo.drawRange.count*3;j+=3)assert(layer===g?v[j]>=0:v[j]<=0)
    }
  }
  const k={...kraken,seed:0}
  drawActivity(g,[k],0,defaults,false)
  assert.equal(g.mesh.visible,hasCreatures)
  assert.equal(g.underwater.mesh.visible,hasCreatures)
  drawActivity(g,[k],k.period/2,defaults,false)
  assert(!g.mesh.visible)
  assert.equal(g.underwater.mesh.visible,hasCreatures)
  assert.equal(sent.length,jobs)
  assert.deepEqual(w,before)
})
