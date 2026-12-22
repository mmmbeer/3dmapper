import test from 'node:test'
import assert from 'node:assert/strict'
import {brush,key,generate} from './dist/world.js'
import {drainage,rivers} from './dist/rivers.js'
import {groundCache} from './dist/worker-ground.js'
import {routeCache} from './dist/route-cache.js'
import {groundField,shapeMesh,lattice} from './dist/mesh-generation.js'
import {solveRoutes,sampleGrid} from './dist/generation-core.js'
import {currentLines} from './dist/currents.js'

const river=(...points)=>({type:'River',linear:true,width:.36,points})
function coast(){
  const w=generate(1,'blank')
  for(const p of brush(0,0,7))if(p[1]<=0)w.cells[key(...p)]=0
  return w
}

test('Raising a coastal hex moves the channel and its mouth. Undo restores the exact river and delta',()=>{
  const w=coast(),terrain=groundCache(),solve=routeCache()
  w.paths=[river([0,-6],[0,2]),river([-3,-5],[0,-3])]
  const saved=structuredClone(w.paths)
  function update(id){
    const world=structuredClone(w)
    world.cells['0,0']=id
    const ground=terrain.commit(world,true)
    const {routes,basin}=solve(world,ground,320,terrain.changed,{base:true})
    const mesh=shapeMesh(world,ground,routes,320)
    const pos=lattice(mesh.heights,320)
    const y=(x,z)=>sampleGrid(x,z,pos,320)
    assert.deepEqual(world.paths,saved)
    assert(routes.channels.every(c=>world.paths.includes(c.path)))
    return {world,ground,basin,y,channels:routes.channels}
  }
  const before=update(0)
  assert(before.channels.some(c=>c.delta))
  const {world,ground,basin,y,channels}=update(15)
  const main=channels.filter(c=>!c.delta)
  const tip=main.find(c=>c.outlet).samples[1]
  assert(basin.ocean(tip.x,tip.z)&&Math.abs(tip.x)>.5)
  assert(y(0,0)>1.1)
  assert(main.every(c=>c.samples.every(p=>p.h<.6&&p.flow>0)))
  assert(main.some(c=>c.path===world.paths[1]&&Math.abs(c.samples[1].z+3)<.1))
  assert(!currentLines(main,y).flat().some(p=>p.fall))
  const clean=solveRoutes(world,[],ground.base,320,drainage(i=>ground.base[i]))
  assert.deepEqual(channels,clean.channels)
  assert.deepEqual(update(0).channels,before.channels)
})

test('A guided mouth lifted onto dry land finds open sea in either drawing direction',()=>{
  const w=coast(),f=groundField()
  f.update(w)
  const points=drainage(i=>f.base[i]).follow([[0,-5],[0,1.8]])
  w.cells['0,0']=15
  f.update(w,[[0,0]])
  const basin=drainage(i=>f.base[i])
  assert(!basin.ocean(...points.at(-1)))
  for(const guide of [points,points.toReversed()]){
    w.paths=[river(...guide)]
    const routes=solveRoutes(w,[],f.base,320,basin)
    const main=routes.channels.filter(c=>!c.delta)
    const pos=lattice(shapeMesh(w,f,routes,320).heights,320)
    const lines=currentLines(main,(x,z)=>sampleGrid(x,z,pos,320))
    assert.equal(lines.length,1)
    assert.equal(lines[0][0].z,-5)
    const tip=lines[0].at(-1)
    assert(basin.ocean(tip.x,tip.z)&&tip.h<=.001)
    assert(main.some(c=>c.outlet))
    assert(lines[0].every(p=>!p.fall&&p.h<.6))
  }
})

test('A real coastal waterfall, an inland ridge crossing and a sea-to-sea stroke retain their courses',()=>{
  const h=(x,z)=>Math.max(0,.42+Math.min(1.4,Math.max(0,(2-z)*3))-Math.max(0,z-3))
  const path=river([0,0],[0,4])
  const falls=rivers([path],h,(x,z)=>z>=3.42)
  assert(currentLines(falls,h).flat().some(p=>p.fall))
  const ridge=(x,z)=>Math.abs(z)>3?0:.4+Math.max(0,1-Math.abs(z-1))
  for(const line of [falls,rivers([path],ridge,()=>false),
    rivers([river([0,-4],[0,4])],ridge,(x,z)=>Math.abs(z)>3)]){
    assert(line.filter(c=>!c.delta).every(c=>c.samples.every(p=>!p.diverted&&p.x===0)))
  }
})

test('A waterfall landing on dry savanna keeps flowing downhill to a nearby coast in either direction',()=>{
  const w=generate(931,'blank'),ground=groundField()
  for(const p of brush(0,0,5))if(p[1]<2)w.cells[key(...p)]=p[1]<=0?3:21
  ground.update(w)
  const basin=drainage(i=>ground.base[i])
  for(const x of [-.85,0,.85])for(const reverse of [false,true]){
    const points=[[x,0],[x,1.1]]
    w.paths=[river(...(reverse?points.toReversed():points))]
    const saved=structuredClone(w.paths)
    const routes=solveRoutes(w,[],ground.base,320,basin)
    const mesh=lattice(shapeMesh(w,ground,routes,320).heights,320)
    const main=routes.channels.filter(c=>!c.delta)
    const lines=currentLines(main,(x,z)=>sampleGrid(x,z,mesh,320))
    assert.equal(lines.length,1)
    const line=lines[0],tip=line.at(-1)
    assert(line.some(p=>p.fall)&&line.some(p=>p.z===1.1&&p.h>.1))
    assert(main.some(c=>c.outlet)&&basin.ocean(tip.x,tip.z))
    assert.deepEqual(w.paths,saved)
  }
})
