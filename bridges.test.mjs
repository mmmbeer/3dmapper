import {test} from 'node:test'
import assert from 'node:assert/strict'
import {planBridges,onBridge} from './dist/bridges.js'
import {roadNetwork} from './dist/roads.js'
import {generate} from './dist/world.js'
import {terrain} from './dist/terrain.js'
import {Scene,Group} from './dist/lib/three.module.min.js'
import {populate} from './dist/scenery.js'

const road=(points,kind='dirt')=>({type:'Road',kind,width:.13,linear:true,points})
const river=(x=0,width=.13)=>({samples:[-3,3].map(z=>({x,z,width,h:.31}))})
const level=()=>.32
const plan=(points,channels,height=level)=>planBridges(roadNetwork([road(points)]),channels,height)
const end=(b,sign)=>[b.x+Math.sin(b.angle)*sign*b.len*.5,b.z+Math.cos(b.angle)*sign*b.len*.5]

test('Two close channels each get a deck when they have distinct dry landings',()=>{
  const route=[[-1,0],[1,0]]
  const result=plan(route,[river(-.24),river(.24)])
  assert.equal(result.bridges.length,2)
  assert.equal(result.network.strokes.length,3)
  for(const [i,b] of result.bridges.entries()){
    assert(Math.abs(b.x-(i?.24:-.24))<.025)
    assert(b.len<.45)
    assert(onBridge(result.bridges,b.x,b.z))
    assert(!onBridge(result.bridges,b.x,b.z+.2))
  }
  const shared=plan(route,[river(-.12),river(.12)])
  assert.equal(shared.bridges.length,1)
  assert(shared.bridges[0].len>.5)
})

test('Curved approaches meet a straight deck at both banks and keep their editable route',()=>{
  const points=[[-2,-.2],[-.16,.24],[0,-.03],[.1,.12],[2,.4]]
  const network=roadNetwork([road(points)]),before=JSON.stringify(network)
  const result=planBridges(network,[river(0,.34)],level)
  assert.equal(result.bridges.length,1)
  const [bridge]=result.bridges
  assert.equal(JSON.stringify(network),before)
  for(const sign of [-1,1]){
    const [x,z]=end(bridge,sign)
    const p=sign<0?result.network.strokes[0].samples.at(-1):result.network.strokes[1].samples[0]
    assert(Math.hypot(x-p.x,z-p.z)<1e-6)
    assert(Math.abs(x)>.34*.695)
  }
  const reverse=plan(points.toReversed(),[river(0,.34)]).bridges[0]
  assert(Math.abs(bridge.len-reverse.len)<.04)
  assert(Math.abs(Math.cos(bridge.angle-reverse.angle))>.99)
})

test('No bridge for a glancing touch, a dead end, ocean water or a submerged bank',()=>{
  const line=[[-1,0],[1,0]]
  assert.equal(plan([[-1,0],[0,0]],[river()]).bridges.length,0)
  assert.equal(plan([[-1,-1],[-.06,0],[-1,1]],[river()]).bridges.length,0)
  assert.equal(plan(line,[river()],x=>x>0?0:.4).bridges.length,0)
  assert.equal(plan(line,[{samples:river().samples.map(p=>({...p,h:0}))}]).bridges.length,0)
  assert.equal(plan(line,[]).bridges.length,0)
})

test('The compact example delta fits two crossings, preserves the original map and clears on erase',t=>{
  const old=[globalThis.document,globalThis.Path2D]
  t.after(()=>{[globalThis.document,globalThis.Path2D]=old})
  globalThis.Path2D=class{moveTo(){} lineTo(){}}
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(t,k)=>t[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const land=terrain(new Scene()),w=generate()
  w.paths.push(road([[-2,5.8],[-1,5.9],[.2,6.05],[1.1,6.5],[2.2,6.1],[2.6,5.9],[3.2,5.5]]))
  const before=JSON.stringify(w)
  land.ground(w);land.paths(w.paths)
  const spans=land.bridges.filter(b=>b.z>5)
  assert.equal(spans.length,2)
  for(const b of spans){
    assert(b.len>.23&&b.len<.76)
    for(const side of [-1,1])assert(land.elevation(...end(b,side))>.1)
  }
  const group=new Group(),blank=generate(1,'blank')
  populate(group,blank,level,()=>false,spans,[],roadNetwork([]),[],{stops:[],lots:[],walls:[]})
  assert(group.children.some(m=>m.count>30))
  assert(group.children.every(m=>m.instanceMatrix.array.every(Number.isFinite)))
  assert.equal(JSON.stringify(w),before)
  land.paths(w.paths.filter(p=>p.type!=='River'))
  assert.equal(land.bridges.length,0)
  land.paths(w.paths)
  assert.deepEqual(land.bridges.filter(b=>b.z>5),spans)
})
