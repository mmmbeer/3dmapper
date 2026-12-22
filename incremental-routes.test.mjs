import test from 'node:test'
import assert from 'node:assert/strict'
import {localSea} from './dist/local-sea.js'
import {routeCache} from './dist/route-cache.js'
import {drainage} from './dist/drainage.js'
import {solveRoutes,routeSnapshot,restoreRoutes} from './dist/generation-core.js'
import {generate} from './dist/world.js'

const n=128,stride=n+1
const at=(x,z)=>Math.round((x+32)*2)+stride*Math.round((z+32)*2)
const map=h=>Float32Array.from({length:stride**2},(_,k)=>h(k%stride/2-32,Math.floor(k/stride)/2-32))
const drain=base=>drainage(k=>base[k],n,931)
test('Local ocean updates retain inland masks and detect sealed and reopened straits',()=>{
  const base=map((x,z)=>Math.abs(x)<7&&Math.abs(z)<7&&!(x>0&&z===0)&&Math.hypot(x,z)>2?.5:-.3)
  function edit(x,z,h){
    const old=drain(base).sea,previous=base.slice(),k=at(x,z)
    base[k]=h
    const local=localSea(old,previous,base,n,new Set([k]))
    assert.deepEqual(local??drain(base).sea,drain(base).sea)
    assert.deepEqual(old,drain(previous).sea)
    return {old,local}
  }
  const change=edit(3,3,.85)
  assert.equal(change.old,change.local)
  assert(edit(18,18,.7).local)
  assert.equal(edit(5,0,.7).local,undefined)
  assert(!drain(base).ocean(0,0))
  assert.equal(edit(5,0,-.2).local,undefined)
  assert(drain(base).ocean(0,0))
  assert.equal(edit(32,0,.7).local,undefined)
})

function fixture(base,points){
  const w=generate(931,'blank'),solve=routeCache()
  w.paths=[{type:'Road',kind:'dirt',width:.3,points:[[-6,5],[5,5]]},
    {type:'River',linear:true,width:.32,points}]
  function update(...edits){
    for(const [x,z,h] of edits)base[at(x,z)]=h
    const world=structuredClone(w),changed=edits.length?new Set(edits.map(([x,z])=>at(x,z))):null
    const {basin,routes}=solve(world,{base,vents:[]},n,changed,{base:true})
    const clean=drain(base),reference=solveRoutes(w,[],base,n,clean)
    assert.deepEqual(basin.sea,clean.sea)
    assert.deepEqual(routes.channels,reference.channels)
    assert.deepEqual([...(routes.water?.lakes??[])],[...reference.water.lakes])
    const data=structuredClone(routeSnapshot(routes,world,basin,true,true))
    const restored=restoreRoutes(data,w,[],base,n)
    assert(restored.channels.every(c=>w.paths.includes(c.path)))
    assert.equal(restored.network.strokes[0].path,w.paths[0])
    return routes
  }
  return {update,w}
}
test('Unrelated edits skip the flood and channel solve. River edits retain the road graph',()=>{
  const base=map((x,z)=>Math.abs(z)>12||Math.abs(x)>12?-.1:.5-.02*x)
  const {update,w}=fixture(base,[[-4,0],[13,0]])
  const first=update()
  assert(first.field&&first.channels.length)
  for(const edit of [[-7,-6,.9],[21,21,.4],[21,21,-.1]]){
    const next=update(edit)
    assert.equal(next.field,undefined)
    assert.equal(next.network,first.network)
    assert.equal(next.channels,first.channels)
  }
  const local=update([1,0,.65])
  assert(local.field)
  assert.equal(local.network,first.network)
  assert.notEqual(local.channels,first.channels)
  w.paths[0].points[1]=[4,6]
  assert.notEqual(update([18,18,.4]).network,first.network)
})
test('A blocked downstream escape creates a lake and opening it restores the original course',()=>{
  const base=map((x,z)=>{
    if(Math.max(Math.abs(x),Math.abs(z))>=9)return -.1
    if(Math.abs(x)<1.5&&Math.abs(z)<1.5)return .18
    if(x>=1.5&&z===0)return .17-.01*x
    return .74+Math.hypot(x,z)*.01
  })
  const {update}=fixture(base,[[-4,0],[0,0]])
  const first=update()
  assert.equal(first.water.lakes.size,0)
  const closed=update([4,0,.48])
  assert.equal(closed.water.lakes.size,1)
  assert.equal(update([19,20,.7]).water.lakes.size,1)
  assert.deepEqual(update([4,0,.13]).channels,first.channels)
})
