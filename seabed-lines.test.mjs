import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {generate,validate,brush,center,key} from './dist/world.js'
import {toolState} from './dist/tool-state.js'
import {createStroke} from './dist/edit-stroke.js'
import {commitLine} from './dist/line-tool.js'
import {groundChange} from './dist/history-change.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {regionalMap} from './dist/regional-map.js'
import {seaLines} from './dist/line-ink.js'
import {schemes} from './dist/map-colors.js'

const stroke=(kind,opts={})=>({kind,width:2,strength:2,points:[[-5,0],[5,0]],...opts})
function plate(map,land){
  const cam=new PerspectiveCamera(32,1,.2,350)
  cam.position.set(0,24,4);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  return regionalMap(map,{cam,W:750,H:750,land})
}

test('Only canyon and escarpment accept a stroke entirely over water',()=>{
  const land={elevation:()=>0,atmosphereSites:{ocean:()=>true}}
  const w=generate(61,'blank')
  for(const kind of ['pass','fjord'])assert.match(commitLine({line:stroke(kind)},w,land),/land/)
  for(const kind of ['canyon','scarp'])assert.equal(commitLine({line:stroke(kind)},w,land),undefined)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(w))).terrainLines,w.terrainLines)
})

test('Submerged strokes change the floor and habitat without rebuilding routes or moving water',async t=>{
  const {land,run,sent}=setup(t),map=generate(83,'blank')
  const ids=[19,7,18,20]
  const xs=[-2,-1,0,1].map((q,i)=>{
    for(const r of [-1,0,1])map.cells[key(q,r)]=ids[i]
    return center(q,0)[0]
  })
  map.features={'0,0':{bed:{kelp:[1,2,2,2,2,2,2,2],hill:[1,1,1,1,1,1,1,1]}}}
  await run(()=>land.rebuild(map))
  const session={map},mode=Object.assign(toolState(session),{category:'Lines'})
  const store={snapshot:()=>JSON.stringify(map),commit(){}}
  const draw=createStroke(session,mode,{land,redraw(){}},{clear(){}},store,{style:{}})
  const {floorDrop,floorCut,position}=land.mesh.geometry.attributes
  const floor=floorDrop.array.slice(),surface=position.array.slice()
  const wet=land.cartography().fields.depthBelow.slice(),jobs=sent.length
  const depth=(x,z=0)=>land.reefHabitat.depth(x,z)
  const base=xs.map(x=>depth(x))
  function drawLine(kind,options){
    mode.removeLine=!kind
    mode.line={kind,width:2,strength:2,...options}
    session.drag={before:store.snapshot()}
    draw.stroke([-5,0]);draw.stroke([5,0]);draw.finish()
  }
  drawLine('canyon',{strength:1,width:1})
  const shallow=xs.map(x=>depth(x))
  assert(shallow.every((d,i)=>d>base[i]&&d<1))
  const shoulder=depth(0,.6)
  drawLine()
  assert.deepEqual(floorDrop.array,floor)
  drawLine('canyon',{strength:3,width:3})
  assert(xs.every((x,i)=>depth(x)>shallow[i]))
  assert(depth(0,.6)>shoulder)
  assert(floorCut.array.some(v=>v>0))
  const canyon=plate(map,land)
  assert.equal(canyon.terrainLines.length,2)
  assert(canyon.terrainLines.every(b=>b.water&&!b.land))
  drawLine()
  const left=depth(0,-.4),right=depth(0,.4)
  drawLine('scarp')
  assert(depth(0,-.4)<left&&depth(0,.4)>right)
  drawLine()
  drawLine('scarp',{flip:true})
  assert(depth(0,-.4)>left&&depth(0,.4)<right)
  assert(floorDrop.array.every(d=>d>=0&&d<1))
  assert.deepEqual(position.array,surface)
  assert.deepEqual(land.cartography().fields.depthBelow,wet)
  assert.equal(sent.length,jobs)
  assert.equal(land.bridges.length,0)
  const saved=validate(JSON.parse(store.snapshot())),after=floorDrop.array.slice()
  drawLine()
  assert.deepEqual(floorDrop.array,floor)
  assert(!floorCut.array.some(Boolean))
  await run(()=>land.rebuild(saved))
  assert.deepEqual(floorDrop.array,after)
  for(const site of land.reefHabitat.floor.get('0,0')??[])assert.equal(site.bed,depth(site.x,site.z))
})

test('A single coastal stroke sculpts both sides, prints in two palettes and reverses on undo',async t=>{
  const {land,run}=setup(t),map=generate(231,'blank')
  for(const p of brush(-2,0,2))map.cells[key(...p)]=3
  await run(()=>land.rebuild(map))
  const ridge=land.elevation(-3,0),depth=land.reefHabitat.depth(3,0)
  const floor=land.mesh.geometry.attributes.floorDrop.array.slice()
  const w=structuredClone(map)
  assert.equal(commitLine({line:stroke('canyon')},w,land),undefined)
  assert.equal(land.paintBedLine(w,w.terrainLines[0]),false)
  await run(()=>land.replay(w,groundChange(map,w)))
  assert(land.elevation(-3,0)<ridge)
  assert(land.reefHabitat.depth(3,0)>depth)
  const m=plate(w,land)
  assert(m.terrainLines.some(b=>b.water&&b.land))
  for(const style of ['ink','watercolor']){
    let marks=0,clips=0
    const ctx=new Proxy({
      lineTo(x,y){assert(Number.isFinite(x+y));marks++},
      clip(rule){assert.equal(rule,'evenodd');clips++}
    },{get:(o,k)=>o[k]??(()=>{})})
    seaLines(ctx,m,schemes[style].colors,style==='ink',false)
    assert.equal(clips,1)
    assert(marks>100)
  }
  await run(()=>land.replay(map,groundChange(w,map)))
  assert.equal(land.elevation(-3,0),ridge)
  assert.deepEqual(land.mesh.geometry.attributes.floorDrop.array,floor)
})
