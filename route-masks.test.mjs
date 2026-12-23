import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {framing} from './dist/regional-map.js'
import {routeMasks} from './dist/route-masks.js'
import {illustrate,pigments} from './dist/engraving.js'
import {inkColors} from './dist/black-ink.js'

const mark={x:120,y:140,size:85,rise:110,s:9,type:'peak',front:0}
const point=(x,front,scale=40)=>({x,y:100,front,scale,visible:true})
const ctx={getTransform:()=>({})}
const shape=[0,-110,80,0,-80,0]

test('Rotating the camera reverses foreground depth regardless of elevation',()=>{
  for(const yaw of [0,.72,Math.PI,-Math.PI/2]){
    const cam=new PerspectiveCamera(32,1,.2,350)
    cam.position.set(30*Math.sin(yaw),15,30*Math.cos(yaw))
    cam.lookAt(0,0,0)
    cam.updateMatrixWorld()
    const {project}=framing({cam,W:800,H:800})
    const ground=project(0,0,0),summit=project(0,0,3)
    assert.equal(ground.front,summit.front)
    assert.ok(summit.y<ground.y)
    assert.ok(Math.abs(project(2,1,1).front-(2*Math.sin(yaw)+Math.cos(yaw)))<1e-8)
  }
})

test('A route can cross a peak in either direction without restarting its dashes',()=>{
  const masks=routeMasks({width:240,height:200})
  masks.add(ctx,mark,shape)
  const far=point(60,-1,30),near=point(180,1,60)
  const runs=masks.road([far,near],3)
  assert.deepEqual(runs.map(r=>r.cover.length),[1,0])
  assert.equal(runs[0].points.at(-1).x,100)
  assert.equal(runs[1].distance,40)
  const reverse=masks.road([near,far],3)
  assert.deepEqual(reverse.map(r=>r.cover.length),[0,1])
  assert.equal(reverse[1].distance,80)
  assert.equal(masks.road([far,{...near,visible:false},far],3).length,0)
})

test('Both styles clip all river, road and bridge strokes behind overlapping peaks only',()=>{
  for(const style of ['watercolor','ink'])for(const front of [-1,1]){
    const colors=style==='ink'?inkColors:pigments
    const a=point(90,front),b=point(140,front),strokes=[],stack=[]
    const m={width:240,height:200,seed:0,water:[],sea:[],wash:[],ridges:[],fieldsOnMap:[],
      marks:[mark,{...mark,x:130,s:10}],lava:[],lakes:[],rivers:[{a,b,size:7}],
      roads:[{points:[a,b],kind:'stone',size:4}],bridges:[[a,b]],places:[],labels:[],
      grainKey:colors.paper+colors.ink,fibre:{}}
    let clips=0
    const c=new Proxy({
      ...ctx,save(){stack.push(clips)},restore(){clips=stack.pop()},
      clip(rule){if(rule==='evenodd')clips++},
      stroke(){strokes.push([this.lineWidth,clips])},
      createLinearGradient:()=>({addColorStop(){}})
    },{get:(obj,key)=>obj[key]??(()=>{})})
    illustrate({getContext:()=>c},m,colors,{style,frame:false})
    // The river has a coastline clip too. Check all three bands, the
    // road casing and center, then the deck, both rails and every plank.
    const n=front<0?2:0
    const start=strokes.findIndex(([w])=>w===(style==='ink'?9.4:8.8))
    assert.ok(start>=0)
    const routes=strokes.slice(start).map(([,count])=>count)
    assert.deepEqual(routes.slice(0,3),[n+1,n+1,n+1])
    assert.ok(routes.length>9)
    assert.ok(routes.slice(3).every(count=>count===n))
    assert.equal(stack.length,0)
  }
})
