import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate,reroll,hex,key,center} from './dist/world.js'
import {reefColonies,hasReef} from './dist/reef-sites.js'
import {corals} from './dist/optional-corals.js'
import {setup} from './worker-fixture.mjs'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {regionalMap} from './dist/regional-map.js'
import {schoolRoute,fishPose} from './dist/reef-fish.js'
import {siteSurvey} from './dist/atmosphere-sites.js'
import {drawActivity,visibleSites,atmosphere} from './dist/atmosphere.js'
import {stream} from './dist/atmosphere-mesh.js'
import {defaults} from './dist/atmosphere-settings.js'

test('Natural reefs follow equatorial shallows and leave painted reefs and saved depths intact',()=>{
  const w=generate(7,'blank')
  for(let q=-10;q<=10;q++)for(let r=-5;r<=5;r++)w.cells[key(q,r)]=19
  const reefs=()=>Object.keys(w.cells).filter(k=>hasReef(w,k))
  assert.equal(reefs().length,0)
  w.climate={equator:0,width:2}
  const first=reefs()
  assert(first.length>6&&first.length<65)
  assert(first.every(k=>Math.abs(+k.split(',')[1])<=3))
  assert(Object.values(w.cells).every(id=>id===19))
  const copy=validate(JSON.parse(JSON.stringify(w)))
  assert.deepEqual(Object.keys(copy.cells).filter(k=>hasReef(copy,k)),first)
  const k=first[0]
  w.features={[k]:{icebergs:{kind:0,count:1}}}
  assert(!hasReef(w,k))
  w.features[k]={volcano:true}
  assert(!hasReef(w,k))
  delete w.features
  for(const id of [0,7,18,52]){
    w.cells[k]=id
    assert(!hasReef(w,k))
  }
  w.cells[k]=19
  w.climate.equator=5
  assert(!hasReef(w,k))
  assert(reefs().some(k=>k.endsWith(',5')))
  w.climate.south=3
  assert(!reefs().some(k=>k.endsWith(',5')))
  w.cells[k]=20
  assert(hasReef(w,k))
  const generated=generate()
  const auto=Object.keys(generated.cells).filter(k=>hasReef(generated,k))
  assert(auto.length>0)
  generated.climate={equator:12}
  assert(auto.every(k=>!hasReef(generated,k)))
})

test('Reef banks cross shared edges at varied positions and leave open channels',()=>{
  const w=generate(15,'blank')
  w.cells={'0,0':20,'1,0':20}
  const sites=k=>reefColonies(w,k,()=>.285,()=>false)
  const first=sites('0,0'),next=sites('1,0')
  assert.deepEqual(first,sites('0,0'))
  reroll(w,'0,0')
  assert.notDeepEqual(first,sites('0,0'))
  assert.deepEqual(next,sites('1,0'))
  const edge=Math.sqrt(3)/2
  let clear=0,joined=0,above=0,below=0
  for(let i=0;i<100;i++){
    w.seed=i
    const left=sites('0,0'),right=sites('1,0')
    if([...left,...right].every(p=>Math.hypot(p.x-edge,p.z)>p.radius+.06))clear++
    const joins=left.filter(p=>right.some(t=>Math.hypot(p.x-t.x,p.z-t.z)<(p.radius+t.radius)*1.25))
    if(joins.length)joined++
    if(joins.some(p=>p.z>.15))above++
    if(joins.some(p=>p.z<-.15))below++
  }
  assert(clear>30&&joined>10&&above>2&&below>2,JSON.stringify({clear,joined,above,below}))
})

test('Isolated reefs stay inside the brush, clear shorelines and avoid blocked sites',()=>{
  const w=generate(15,'blank')
  w.cells={'0,0':20}
  const shapes=new Set()
  for(let i=0;i<90;i++){
    w.seed=i
    const sites=reefColonies(w,'0,0',()=>.285,()=>false)
    assert(sites.length>=5&&sites.length<60)
    for(const {x,z,radius,shape,rise,height,bed} of sites){
      shapes.add(shape)
      assert(height+rise<bed-.029)
      for(let i=0;i<24;i++){
        const a=i*Math.PI/12
        assert.equal(key(...hex(x+radius*Math.cos(a),z+radius*Math.sin(a))),'0,0')
      }
    }
  }
  assert.equal(shapes.size,5)
  assert.deepEqual(reefColonies(w,'0,0',()=>.05,()=>false),[])
  assert.deepEqual(reefColonies(w,'0,0',()=>.23,()=>true),[])
})

test('The render bed, submerged instances and chart refresh on a depth-only brush',async t=>{
  const {land,run,sent}=setup(t)
  const w=generate(7,'blank')
  w.climate={equator:0}
  const k='2,0'
  w.cells[k]=18
  await run(()=>land.rebuild(w))
  const {floorDrop,position}=land.mesh.geometry.attributes
  const index=160*321+160+Math.round(center(2,0)[0]*5)
  const deep=floorDrop.getX(index)
  assert(deep>.5&&position.getY(index)===0)
  const group=land.mesh.parent.getObjectByName('Submerged reefs')
  assert.equal(group.children.length,0)
  const calls=sent.length
  w.cells[k]=19
  assert(land.paintDepth(w,[[2,0]]))
  assert(floorDrop.getX(index)<deep&&floorDrop.getX(index)>.18)
  assert.equal(position.getY(index),0)
  assert.equal(land.elevation(...center(2,0)),0)
  assert(group.children.length>=3&&group.children.length<=6)
  for(const mesh of group.children){
    assert(mesh.isInstancedMesh&&mesh.count>0)
    if(mesh.name!=='Reef limestone'){
      assert(corals.some(c=>c.name===mesh.name))
      const {index,attributes}=mesh.geometry
      assert(index.count<=2000&&Math.max(...index.array)<attributes.position.count)
    }
    const v=mesh.geometry.attributes.position
    for(let i=0;i<mesh.count;i++){
      const m=mesh.instanceMatrix.array.slice(16*i,16*i+16)
      for(let j=0;j<v.count;j++){
        const y=m[1]*v.getX(j)+m[5]*v.getY(j)+m[9]*v.getZ(j)+m[13]
        assert(y<-.025)
      }
    }
  }
  const cam=new PerspectiveCamera(32,1,.2,350)
  cam.position.set(0,11,10);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const chart=regionalMap(w,{land,cam,W:650,H:650})
  const heads=land.reefHabitat.colonies.get(k)
  assert(heads.length>=18)
  assert(chart.water.some(p=>p.id===20&&p.dots.length===heads.length))
  w.cells[k]=7
  assert(land.paintDepth(w,[[2,0]]))
  assert.equal(group.children.length,0)
  assert.equal(sent.length,calls)
})


test('Smaller branching colonies support submerged schools around the actual reef',()=>{
  const w=generate(71,'blank'),k='0,0'
  w.cells[k]=20
  const depth=()=>.28,open=()=>false
  let thickets=0,round=0,total=0
  for(let i=0;i<100;i++){
    w.seed=i
    const colonies=reefColonies(w,k,depth,open)
    assert(colonies.every(c=>c.radius<=.138))
    if(colonies.some(c=>colonies.filter(p=>Math.hypot(p.x-c.x,p.z-c.z)<.25).length>=6))thickets++
    round+=colonies.filter(c=>c.shape===4).length
    total+=colonies.length
    const school=schoolRoute(w,k,colonies,depth,open)
    assert(school)
    school.seed=.34
    for(let j=0;j<70;j++){
      const {x,y,z}=fishPose(school,j*.3,j%7)
      assert.equal(key(...hex(x,z)),k)
      assert(y<-.015&&y>-.105)
      for(const c of colonies)if(Math.hypot(c.x-x,c.z-z)<c.radius+.04)assert(y-.011>c.height+c.rise-c.bed)
    }
    assert(!schoolRoute(w,k,colonies,()=>.04,open))
    assert(!schoolRoute(w,k,colonies,depth,()=>true))
  }
  assert(thickets>60&&round<total*.2,JSON.stringify({thickets,round,total}))
})

test('Reef fish use a bounded wildlife pass below the waves and disappear with their habitat',async t=>{
  const {land,run}=setup(t),w=generate(11,'blank')
  w.cells['0,0']=20
  await run(()=>land.rebuild(w))
  const survey=()=>{
    const survey=siteSurvey(w,land)
    let r
    do r=survey.next();while(!r.done)
    return r.value.filter(s=>s.kind==='reefFish')
  }
  const schools=survey()
  assert.equal(schools.length,1)
  const cam=new PerspectiveCamera(32,1,.2,350)
  cam.position.set(0,3,2);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const candidates=Array(18).fill(schools[0])
  const lively={...defaults,activity:3}
  const chosen=visibleSites(candidates,cam,900,lively,false).active
  assert.equal(chosen.length,7)
  assert.equal(visibleSites(candidates,cam,900,defaults,true).active.length,2)
  assert.equal(visibleSites(candidates,cam,30,defaults,false).active.length,0)
  const g=stream('test')
  g.underwater=stream('fish',true,686)
  const frame=t=>{
    drawActivity(g,chosen,t,lively,false)
    const geo=g.underwater.mesh.geometry
    assert.equal(geo.drawRange.count,686*3)
    assert.equal(g.mesh.visible,false)
    assert(!g.underwater.mesh.material.depthWrite)
    const xyz=geo.attributes.position.array
    for(let i=1;i<xyz.length;i+=3)assert(xyz[i]<0&&xyz[i]>-.15)
    return xyz.slice()
  }
  assert.notDeepEqual(frame(0),frame(.34))
  const scene=land.mesh.parent
  const air=atmosphere(scene,{map:w},land,cam)
  await new Promise(resolve=>air.prepare(900,false,false,resolve))
  air.update(1)
  const fish=scene.getObjectByName('Marine wildlife')
  assert(fish.visible&&fish.renderOrder<scene.getObjectByName('Ocean and lake surfaces').renderOrder)
  air.suspend()
  assert(!fish.visible)
  w.atmosphere={wildlife:false}
  assert.deepEqual(survey(),[])
  delete w.atmosphere
  w.cells['0,0']=18
  await run(()=>land.rebuild(w))
  assert.deepEqual(survey(),[])
})

test('Remote edits keep the reef batch while local depths, ports and variants invalidate it',async()=>{
  const {reefLayer}=await import('./dist/reef-layer.js')
  const {Scene}=await import('./dist/lib/three.module.min.js')
  const w=generate(19,'blank'),n=320
  w.cells['0,0']=20
  const reefs=reefLayer(new Scene(),()=>.29,()=>.52,n)
  function refresh(k,ports=[]){
    reefs.refresh(w,()=>false,ports,k===undefined?undefined:new Uint32Array([k]))
    return reefs.habitat
  }
  const first=refresh()
  assert(first.colonies.size)
  assert.equal(refresh(0),first)
  const local=refresh(160*321+160)
  assert.notEqual(local,first)
  reroll(w,'0,0')
  const rerolled=refresh(0)
  assert.notEqual(rerolled,local)
  assert.notEqual(refresh(0,[{base:[0,0],boat:[.22,0]}]),rerolled)
})
