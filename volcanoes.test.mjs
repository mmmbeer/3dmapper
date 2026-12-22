import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from './dist/lib/three.module.min.js'
import {generate,brush,key,validate} from './dist/world.js'
import {farmland} from './dist/parcels.js'
import {landform,editCell,paintCell} from './dist/layers.js'
import {terrain} from './dist/terrain.js'
import {lavaFlows} from './dist/volcanoes.js'

function setup(t){
  const old=globalThis.document
  t.after(()=>{globalThis.document=old})
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(o,k)=>o[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const scene=new Scene(),land=terrain(scene)
  return {scene,land}
}
const apply=(w,id,remove=false)=>paintCell(w,'0,0',editCell(w,'0,0',id,remove))
const roundTrip=w=>validate(JSON.parse(JSON.stringify(w)))

test('Volcanoes rise progressively higher on water, grass, hills and mountain ridges',t=>{
  const {land}=setup(t)
  const peaks=[]
  for(const relief of [null,0,2,3]){
    const w=generate(931,'blank')
    if(relief!==null)for(const c of brush(0,0,5))w.cells[key(...c)]=0
    if(relief)apply(w,relief)
    apply(w,22)
    land.ground(w)
    const peak=Math.max(...Array.from({length:24},(_,i)=>land.elevation(.24*Math.cos(i),.24*Math.sin(i))))
    assert(land.elevation(0,0)<peak-.1)
    if(peaks.length)assert(peak>peaks.at(-1)+.23,[...peaks,peak])
    peaks.push(peak)
  }
})

test('Open sea, deep water, shoals, reef and island survive adding and removing a vent',t=>{
  const {land,scene}=setup(t)
  for(const base of [7,18,19,20,17]){
    const w=generate(932,'blank')
    if(base!==7)apply(w,base)
    land.rebuild(w)
    const initial=land.snapshot().array
    assert(!apply(w,1))
    assert(apply(w,22))
    assert.equal(w.cells['0,0'],base)
    assert.deepEqual(roundTrip(w),w)
    land.rebuild(w)
    assert(land.elevation(0,0)>.25&&land.elevation(0,0)<.7)
    assert(land.flows.length>0)
    assert(land.flows.every(path=>path.slice(1).every(p=>p.h>0)&&path.at(-1).h<.3))
    const smoke=scene.getObjectByName('Volcanic smoke')
    assert(smoke?.isInstancedMesh)
    land.motion.update(1.25)
    assert.equal(smoke.material.uniforms.seconds.value,1.25)
    assert(apply(w,22,true))
    land.rebuild(roundTrip(w))
    assert.deepEqual(land.snapshot().array,initial)
    assert.equal(scene.getObjectByName('Volcanic smoke'),undefined)
    assert.equal(land.flows.length,0)
  }
  const w=generate(932,'blank')
  apply(w,22)
  assert(apply(w,7))
  assert(!w.features['0,0'])
})

test('Lava runs from the lip down a valley, stays above water and stops at existing routes',()=>{
  const vent={x:0,z:0,seed:123}
  const valley=(x,z)=>Math.max(0,2.6-.87*x+Math.abs(z)*.6)
  const clear=lavaFlows(vent,valley,()=>false)
  assert(clear.length)
  const end=clear[0].at(-1)
  assert(end.x>2.75&&Math.abs(end.z)<.2)
  const stopped=lavaFlows(vent,valley,(x,z)=>x>=1.45)
  assert(stopped.length)
  assert(stopped.every(path=>path.every(p=>p.x<1.45)))
  assert.deepEqual(lavaFlows(vent,valley,()=>true),[])
  assert.deepEqual(lavaFlows(vent,()=>.5,()=>false),[])
})

test('Lava follows the edited surface and regenerates on reload without creating saved roads or rivers',t=>{
  const {land}=setup(t),w=generate(931,'blank')
  for(const c of brush(0,0,5))w.cells[key(...c)]=0
  paintCell(w,'0,0',editCell(w,'0,0',3,false,'Land'))
  land.rebuild(w)
  apply(w,22)
  const saved=JSON.stringify(w)
  land.ground(w,[[0,0]])
  land.paths(w.paths)
  const initial=land.flows
  assert(initial.length>0)
  for(const flow of initial){
    for(let i=1;i<flow.length;i++){
      const p=flow[i]
      assert.equal(p.h,land.elevation(p.x,p.z))
      if(i>1)assert(p.h<flow[i-1].h)
    }
    assert(flow.at(-1).h<flow[1].h-1.4)
  }
  assert.equal(JSON.stringify(w),saved)
  land.rebuild(roundTrip(w))
  assert.deepEqual(land.flows,initial)
})

test('Mountain and hill features preserve their base outside a compact footprint',t=>{
  const {land}=setup(t)
  for(const id of [2,3]){
    const w=generate(931,'blank')
    for(const c of brush(0,0,5))w.cells[key(...c)]=0
    land.ground(w)
    const base=land.snapshot().array
    assert(apply(w,id))
    assert.equal(w.cells['0,0'],0)
    assert.equal(landform(w,'0,0',0,0),id)
    assert.equal(landform(w,'0,0',.82,0),0)
    if(id===3){
      const open=farmland(w)
      assert(!open([0,0])&&open([.82,0]))
    }
    land.ground(w,[[0,0]])
    const small=land.elevation(0,0),mesh=land.snapshot().array
    assert(small>.42&&small<1.42)
    for(let i=0;i<mesh.length;i+=3){
      if(Math.hypot(mesh[i],mesh[i+2])>.87)assert.equal(mesh[i+1],base[i+1])
    }
    apply(w,id,true)
    land.ground(w,[[0,0]])
    assert.deepEqual(land.snapshot().array,base)
    assert(paintCell(w,'0,0',editCell(w,'0,0',id,false,'Land')))
    assert.equal(w.cells['0,0'],id)
    land.ground(roundTrip(w))
    assert(land.elevation(0,0)>small+.16)
  }
})

test('Animated lava stops at the river bank and never crosses the water',()=>{
  const h=(x,z)=>Math.max(0,3-x+Math.abs(z)*.7)
  const river=x=>x>.88&&x<1.1
  const flows=lavaFlows({x:0,z:0,seed:932},h,river,river,()=>true)
  const bank=flows[0].at(-1).contact
  assert(bank&&!bank.sea&&bank.x>.88&&bank.x<.91)
  assert(flows[0].every(p=>p.x<1.1))
})

test('A one-hex island grows a short, persistent basalt shelf and clears it on removal',t=>{
  const {land,scene}=setup(t),w=generate(931,'blank')
  w.cells['0,0']=0
  land.rebuild(w)
  const plain=land.snapshot().array
  apply(w,22)
  const now=Date.now()+1000
  w.features['0,0'].erupted=now
  land.rebuild(w)
  const start=land.snapshot().array
  const contacts=land.flows.map(f=>f.at(-1).contact).filter(c=>c?.sea)
  assert(contacts.length)
  assert(land.growing)
  assert(land.elevation(0,0)<.7)
  assert(scene.getObjectByName('Volcanic steam'))
  assert(scene.getObjectByName('Cooled basalt'))
  const lava=scene.getObjectByName('Moving lava')
  land.motion.update(3)
  assert.equal(lava.material.uniforms.seconds.value,3)
  land.advance(now+9000)
  const mid=land.snapshot().array
  land.advance(now+18000)
  const end=land.snapshot().array
  let half=0,total=0
  for(let i=0;i<end.length;i+=3){
    if(end[i+1]===start[i+1])continue
    assert(contacts.some(c=>Math.hypot(end[i]-c.x,end[i+2]-c.z)<.36))
    half+=mid[i+1]-start[i+1]
    total+=end[i+1]-start[i+1]
  }
  assert(half>0&&half<total)
  assert(!land.growing)
  assert(!land.advance(now+60000))
  const saved=roundTrip(w)
  saved.features['0,0'].erupted=now-30000
  land.rebuild(saved)
  assert.deepEqual(land.snapshot().array,end)
  apply(saved,22,true)
  land.ground(saved,[[0,0]])
  land.paths(saved.paths)
  land.scenery()
  assert.deepEqual(land.snapshot().array,plain)
  assert(!scene.getObjectByName('Volcanic steam'))
  assert(!scene.getObjectByName('Moving lava'))
})

test('Lava follows both bends in a winding valley and changes course when the valley moves',()=>{
  const vent={x:0,z:0,seed:123}
  for(const side of [1,-1]){
    const floor=x=>side*.46*Math.sin(2*x)
    const height=(x,z)=>2.6-.45*x+.8*Math.abs(z-floor(x))
    const [flow]=lavaFlows(vent,height,()=>false)
    assert(flow.at(-1).x>3.5)
    assert(flow.some(p=>p.z>.36)&&flow.some(p=>p.z<-.36))
    for(const [i,p] of flow.entries()){
      if(i)assert(p.h<flow[i-1].h)
      if(p.x>.7)assert(Math.abs(p.z-floor(p.x))<.1)
    }
  }
})

test('Dry land flows connect to an animated lava lake enclosed by a rock lip',t=>{
  const {scene,land}=setup(t),w=generate(931,'blank')
  for(const c of brush(0,0,6))w.cells[key(...c)]=0
  for(const id of [0,3]){
    w.cells['0,0']=id
    w.features={'0,0':{volcano:true}}
    land.rebuild(w)
    const lake=scene.getObjectByName('Caldera lava')
    assert(lake&&scene.getObjectByName('Moving lava'))
    const pos=lake.geometry.attributes.position,level=pos.getY(0)
    assert(land.elevation(0,0)<level-.07)
    const rim=scene.getObjectByName('Caldera rim').geometry.attributes.position
    const floor=id===3?.29:.21,angles=new Set()
    for(let k=0;k<pos.count;k+=3){
      const x=pos.getX(k+2),z=pos.getZ(k+2),r=Math.hypot(x,z)
      assert(r>floor*.78&&r<=floor)
      angles.add(Math.atan2(z,x))
      assert.equal(rim.getX(k*4),x)
      assert.equal(rim.getZ(k*4),z)
      assert.equal(rim.getY(k*4),level)
    }
    assert(angles.size>=24)
    assert(land.flows.length)
    for(const [source,lip] of land.flows){
      assert(Math.hypot(source.x,source.z)<.001)
      assert(Math.abs(source.level-level)<.0001)
      assert(Math.abs(lip.h-level)<.085)
    }
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getZ(i)
      if(Math.hypot(x,z)>(id===3?.29:.21))assert(land.elevation(x,z)>level)
    }
    land.motion.update(42)
    assert.equal(lake.material.uniforms.seconds.value,42)
    delete w.features
    land.rebuild(w)
    assert(!scene.getObjectByName('Caldera lava'))
    assert(!scene.getObjectByName('Caldera rim'))
  }
})

test('An active cone clears meadow flowers and forest scatter around its vent',async()=>{
  const {vegetation}=await import('./dist/vegetation.js')
  const w=generate(931,'blank'),clear=()=>false
  for(const c of brush(0,0,2))w.cells[key(...c)]=0
  function plants(){
    const out=[]
    vegetation({w,height:()=>.52,models:true,allowed:()=>true,trail:clear,reserved:clear,
      wetAt:()=>0,channels:[],network:{nearest:clear},
      place(name,tint,x,y,z){if(Math.hypot(x,z)<.86)out.push(name)}})
    return out
  }
  for(const forest of [false,true]){
    w.features={'0,0':{forest}}
    assert(plants().length)
    w.features['0,0'].volcano=true
    assert.deepEqual(plants(),[])
  }
})
