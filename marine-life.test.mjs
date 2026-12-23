import assert from 'node:assert/strict'
import test from 'node:test'
import {generate,key,hex,inGrid,validate} from './dist/world.js'
import {seafloorSites} from './dist/bed-scenery.js'
import {hasReef} from './dist/reef-sites.js'
import {siteSurvey} from './dist/atmosphere-sites.js'
import {visibleSites,drawActivity} from './dist/atmosphere.js'
import {defaults} from './dist/atmosphere-settings.js'
import {stream} from './dist/atmosphere-mesh.js'
import {whalePose} from './dist/whale.js'
import {whaleTriangles} from './dist/optional-whale.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {setup} from './worker-fixture.mjs'

const grow=(w,d=.25)=>seafloorSites(w,()=>d,()=>false)
test('Automatic kelp responds to both poles, the moving warm belt and floor depth',()=>{
  const w=generate(7,'blank')
  for(let q=-7;q<=7;q++)for(let r=-7;r<=7;r++)w.cells[key(q,r)]=19
  assert.equal(grow(w).size,0)
  w.climate={equator:0,width:3,north:5,south:5}
  const saved=structuredClone(w),forest=grow(w)
  assert(forest.size>15&&forest.size<100)
  assert.deepEqual(w,saved)
  assert.deepEqual(grow(validate(saved)),forest)
  for(const k of forest.keys()){
    assert(Math.abs(+k.split(',')[1])>=2)
    assert(!hasReef(w,k))
  }
  for(const d of [.06,.52])assert.equal(grow(w,d).size,0)
  const k=forest.keys().next().value
  w.climate={equator:+k.split(',')[1],width:3}
  assert(!grow(w).has(k))
  for(const pole of ['north','south']){
    w.climate={[pole]:4}
    const sites=grow(w)
    assert(sites.size>5)
    for(const k of sites.keys())assert(+k.split(',')[1]*(pole==='north'?-1:1)>=3)
  }
  w.climate=saved.climate
  for(const id of [0,7,18,20,52]){
    w.cells[k]=id
    assert(!grow(w).has(k))
  }
  w.cells[k]=19
  for(const f of [{volcano:true},{icebergs:{count:1}}]){
    w.features={[k]:f}
    assert(!grow(w).has(k))
  }
  w.features={[k]:{bed:{kelp:[0,0,1,0,0,0,0,0]}}}
  assert.deepEqual(grow(w).get(k),grow({...w,climate:undefined}).get(k))
  assert(grow(w,.59).get(k).length)
})

function survey(w,land){
  const work=siteSurvey(w,land)
  let step
  do{step=work.next()}while(!step.done)
  return step.value.filter(s=>s.kind==='whale')
}
function openOcean(){
  const w=generate(458,'blank','pocket')
  w.cells['0,0']=18
  w.atmosphere={weather:false,settlements:false,birds:0}
  const sea={depth:()=>.54,distance:()=>2.4,occupied:()=>false,colonies:new Map()}
  const ctx={ocean:()=>true}
  const land={plan:{},elevation:()=>0,atmosphereSites:ctx,reefHabitat:sea}
  return {w,land,ctx,sea}
}

test('An offshore route needs connected deep water for its full length and respects Wildlife',()=>{
  const {w,land,sea,ctx}=openOcean()
  const routes=survey(w,land)
  assert.equal(routes.length,1)
  assert.deepEqual(survey(w,land),routes)
  for(const {x,z} of routes[0].path)assert(inGrid(w,...hex(x,z)))
  for(const [field,value] of [['distance',1.99],['depth',.28],['occupied',true]]){
    const original=sea[field]
    sea[field]=(x,z)=>Math.hypot(x,z)>1?value:original()
    assert.equal(survey(w,land).length,0)
    sea[field]=original
  }
  ctx.ocean=()=>false
  assert.equal(survey(w,land).length,0)
  ctx.ocean=()=>true
  w.features={'0,0':{icebergs:{count:1}}}
  assert.equal(survey(w,land).length,0)
  delete w.features
  for(const settings of [{wildlife:false},{activity:0}]){
    assert.equal(survey({...w,atmosphere:{...w.atmosphere,...settings}},land).length,0)
  }
  w.cells['0,0']=19
  assert.equal(survey(w,land).length,0)
  const cam=new PerspectiveCamera(35,1,.2,350)
  cam.position.set(0,13,8);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const pick=o=>visibleSites([...routes,...routes],cam,700,{...defaults,...o},false).active
  assert.equal(pick({}).length,1)
  assert.equal(pick({wildlife:false}).length,0)
  assert.equal(pick({activity:0}).length,0)
})

test('Whale travels continuously, breathes, banks and splashes within the idle mesh budget',()=>{
  const {w,land}=openOcean()
  const s={...survey(w,land)[0],period:24,seed:0}
  const g=stream('spray',true,whaleTriangles+320)
  g.underwater=stream('body',true,whaleTriangles)
  let prev
  for(let i=0;i<72*12;i++){
    const t=i/12,pose=whalePose(s,t)
    if(prev){
      const step=Math.hypot(prev.x-pose.x,prev.z-pose.z)
      assert(step>.011&&step<.05)
      assert(Math.abs(prev.y-pose.y)<.1)
    }
    prev=pose
    if(!whaleTriangles){drawActivity(g,[s],t,defaults,false);assert(!g.mesh.visible);continue}
    drawActivity(g,[s],t,defaults,false)
    for(const {mesh} of [g,g.underwater]){
      const {drawRange,attributes}=mesh.geometry
      for(let j=0;j<drawRange.count;j++)assert(attributes.position.getY(j)>-.46)
    }
    if(t===8)assert(!g.mesh.visible&&g.underwater.mesh.visible)
    if(t===.5)assert(g.mesh.geometry.drawRange.count>500)
    if(t===48)assert(pose.leap&&pose.y>.36&&pose.roll>.6)
    if(t===49)assert(g.mesh.geometry.drawRange.count>500&&g.underwater.mesh.visible)
  }
})

test('The generated example supports natural forests and deep routes in the real terrain worker',async t=>{
  const {land,run}=setup(t)
  const w=generate()
  await run(()=>land.rebuild(w))
  const sea=land.reefHabitat
  assert([...sea.floor.values()].some(group=>group.some(p=>p.name==='kelp')))
  const routes=survey(w,land)
  assert(routes.length>0&&routes.length<=6)
  for(const s of routes)for(const p of s.path){
    assert(sea.distance(p.x,p.z)>=2.32&&sea.depth(p.x,p.z)>=.46)
    assert(land.atmosphereSites.ocean(p.x,p.z))
  }
})

test('Natural kelp refreshes for a local floor change and survives a distant edit',async()=>{
  const {reefLayer}=await import('./dist/reef-layer.js')
  const {Scene}=await import('./dist/lib/three.module.min.js')
  const w=generate(7,'blank')
  w.climate={north:3}
  for(let q=-8;q<=8;q++)w.cells[key(q,-5)]=19
  let depth=.27
  const layer=reefLayer(new Scene(),()=>depth,()=>.9,320)
  const refresh=(i)=>{
    layer.refresh(w,()=>false,[],i===undefined?undefined:new Uint32Array([i]))
    return layer.habitat
  }
  const original=refresh()
  assert(original.floor.size>0)
  assert.equal(refresh(0),original)
  const [plant]=original.floor.values().next().value
  depth=.6
  const index=Math.round((plant.z+32)*5)*321+Math.round((plant.x+32)*5)
  assert.equal(refresh(index).floor.size,0)
  depth=.27
  assert(refresh(index).floor.size>0)
  w.climate={equator:-5}
  assert.equal(refresh(0).floor.size,0)
})
