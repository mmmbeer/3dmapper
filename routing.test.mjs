import {test} from 'node:test'
import assert from 'node:assert/strict'
import {drainage,rivers} from './dist/rivers.js'
import {roadPlanner,roadNetwork,connectVillages} from './dist/roads.js'
import {reliefAt} from './dist/relief.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'
import {brush,key,generate,validate} from './dist/world.js'

const basin=h=>drainage(i=>h(i%321/5-32,Math.floor(i/321)/5-32))
const length=line=>line.slice(1).reduce((s,[x,z],i)=>s+Math.hypot(x-line[i][0],z-line[i][1]),0)
const plain=()=>generate(931,'blank')

test('Springs and reversible guided strokes follow a winding valley to water',()=>{
  const floor=z=>1.1*Math.sin(z*.64)
  const height=(x,z)=>z>=10?0:.36+.055*(10-z)+.56*(x-floor(z))**2
  const {follow,trace,ocean}=basin(height)
  const guide=[[0,0],[0,10]],path=follow(guide)
  assert.deepEqual(path,follow(guide.toReversed()).reverse())
  for(const line of [path,trace([0,0])]){
    assert.deepEqual(line[0],guide[0])
    assert(ocean(...line.at(-1)))
    // The terminal sample is in open water, beyond the valley floor.
    assert(line.slice(0,-1).every(([x,z])=>Math.abs(x-floor(z))<.31))
    const reaches=rivers([{type:'River',linear:true,width:.28,points:line}],height,ocean)
    assert(reaches.every(c=>c.samples[1].bed<=c.samples[0].bed+.0001))
  }
  const join={x:floor(5),z:5,h:.635}
  assert.deepEqual(trace([0,0],[{samples:[join]}]).at(-1),[join.x,5])
})

test('A guided river stops on the coast and cannot cut across a drainage divide or inland lake',()=>{
  const shore=basin((x,z)=>Math.max(0,.56-z*.14))
  const mouth=shore.follow([[0,0],[0,7]]).at(-1)
  assert(shore.ocean(...mouth)&&mouth[1]<4.3)
  assert.equal(shore.follow([[0,7],[0,8]]),null)
  assert.equal(basin(x=>.46+Math.max(0,1.7-Math.abs(x))).follow([[-4,0],[4,0]]),null)
  assert.equal(basin(x=>Math.abs(x)<.8?0:.4).follow([[-2,0],[2,0]]),null)
})

test('Crossings seek a lower saddle, including village links, without a hook at the pins',()=>{
  const height=(x,z)=>.36+Math.max(0,2-Math.abs(z)*1.15)*(1-.45*Math.exp(-((x-2)**2)/1.4))
  const w=plain(),a=[0,-4],b=[0,4]
  w.villages=[a,b]
  const p=roadPlanner(w,height)
  assert(reliefAt(height,2,0,height(2,0),1).pass>.3)
  assert.equal(reliefAt(height,-4,0,height(-4,0),1).pass,0)
  for(const line of [p.route(a,b,'stone'),p.guidedRoute([a,b],'dirt'),connectVillages(w,p,'stone',.25).added[0].points]){
    const pass=line.reduce((p,q)=>Math.abs(q[1])<Math.abs(p[1])?q:p)
    assert(Math.abs(pass[0]-2)<.55)
    assert(Math.max(...line.map(v=>height(...v)))<1.6)
    assert(line[1][1]>line[0][1]&&line.at(-1)[1]>line.at(-2)[1])
  }
})

test('A painted ridge uses switchbacks, with gentler road grades than the direct climb',t=>{
  const previous=globalThis.document
  t.after(()=>{globalThis.document=previous})
  globalThis.document={createElement:()=>({getContext:()=>({})})}
  const land=terrain(new Scene()),w=plain()
  for(const c of brush(0,0,9))w.cells[key(...c)]=0
  for(let q=-7;q<=7;q++)w.cells[key(q,0)]=3
  land.ground(w)
  const guide=[[0,-4],[0,4]],p=roadPlanner(w,land.elevation)
  const road=p.guidedRoute(guide,'stone'),trail=p.guidedRoute(guide,'trail')
  assert(length(road)>length(trail)&&length(road)>10)
  const levels=road.map(v=>land.elevation(...v))
  const grade=levels.slice(1).reduce((s,h,i)=>s+Math.abs(h-levels[i]),0)/length(road)
  assert(grade<(land.elevation(0,0)-land.elevation(0,-4))/4)
  for(const side of [-1,1]){
    const approach=road.filter(([,z])=>side*z>.4&&side*z<2.6)
    const xs=approach.map(([x])=>x)
    // A traverse must change lateral direction on the slope itself.
    assert(xs.some((x,i)=>[1,-1].some(sign=>
      xs.slice(0,i).some(a=>sign*(x-a)>.5)&&xs.slice(i+1).some(b=>sign*(x-b)>.5))))
  }
  w.paths=[{type:'Road',kind:'stone',routed:true,width:.25,points:road}]
  const net=roadNetwork(validate(JSON.parse(JSON.stringify(w))).paths)
  assert.equal(net.junctions.length,0)
  assert.deepEqual(net.strokes[0].samples.map(v=>[v.x,v.z]),road)
  for(let q=-7;q<=7;q++)w.cells[key(q,2)]=3
  land.ground(w)
  const stream=land.follow([[-6,1.5],[6,1.5]])
  assert(stream.every(([x,z])=>z>1&&z<2&&land.elevation(x,z)<1))
})

test('Spring meanders are repeatable, seed-dependent and wider on a floodplain than a steep slope',()=>{
  const route=(slope,seed)=>drainage(i=>Math.max(0,42-Math.floor(i/321)/5)*slope,320,seed)
  const plain=route(.015,931),line=plain.trace([0,0])
  assert.deepEqual(line,plain.trace([0,0]))
  assert.notDeepEqual(line,route(.015,963).trace([0,0]))
  assert.deepEqual(line[0],[0,0])
  assert.deepEqual(line.at(-1),[0,10])
  assert(line.every((p,i)=>!i||p[1]>line[i-1][1]))
  const lobes=line.map(([x])=>Math.abs(x)>.22?Math.sign(x):0).filter(Boolean)
  assert(lobes.filter((side,i)=>i&&side!==lobes[i-1]).length>=4)
  assert(length(line)>11)
  assert(length(route(.7,931).trace([0,0]))<length(line)-.5)
  const guided=plain.follow([[0,0],[0,10]])
  assert(guided.every(([x])=>Math.abs(x)<1e-6))
  const existing=[{samples:[{x:0,z:6,h:.06}]}]
  assert.deepEqual(plain.trace([0,0],existing).at(-1),[0,6])
})
