import {test} from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {generate,validate,key,brush,center} from './dist/world.js'
import {groundChange} from './dist/history-change.js'
import {toolState} from './dist/tool-state.js'
import {toolOptions} from './dist/palette-options.js'
import {createStroke} from './dist/edit-stroke.js'
import {commitLine} from './dist/line-tool.js'
import {reliefIndex,sculpt} from './dist/terrain-lines.js'
import {terrainCrossings} from './dist/line-crossings.js'
import {regionalMap} from './dist/regional-map.js'
import {lineInk} from './dist/line-ink.js'
import {schemes} from './dist/map-colors.js'

const line=(kind,points=[[-2,0],[2,0]],opts={})=>({kind,points,width:2,strength:2,...opts})
test('Drag previews commit once, survive serialization and remove without touching other layers',()=>{
  const map=generate(42,'blank'),session={map},mode=toolState(session)
  mode.category='Lines'
  assert.equal(mode.groundBrush(),false)
  for(const kind of ['Canyon','Mountain pass','Escarpment','Fjord'])assert.ok(toolOptions(mode,map).includes(kind))
  const commits=[],snapshot=()=>JSON.stringify(map)
  const store={snapshot,commit:(a,b)=>commits.push([a,b])}
  const land={elevation:()=>1,brushGround:()=>true,paths(){},scenery(){}}
  const {stroke,finish}=createStroke(session,mode,{land,redraw(){}},{clear(){}},store,{style:{}})
  const start=snapshot()
  for(const cancel of [true,false]){
    session.drag={before:snapshot()}
    stroke([-3,0]);stroke([0,.7]);stroke([4,0])
    assert.equal(snapshot(),start)
    finish(cancel)
    if(cancel)assert.equal(snapshot(),start)
  }
  assert.equal(commits.length,1)
  assert.deepEqual(validate(JSON.parse(snapshot())),map)
  assert.ok(map.terrainLines[0].points.length>3)
  assert.throws(()=>validate({...map,terrainLines:[line('pass',[[0,1],[0,1]])]}))
  assert.throws(()=>validate({...map,terrainLines:[line('fjord',undefined,{strength:6})]}))
  mode.removeLine=true
  session.drag={before:snapshot()};stroke([0,.7]);finish()
  assert.equal(commits.length,2)
  assert.equal(snapshot(),start)
})

test('Fjords require both land and an ocean endpoint, in either direction',()=>{
  const land={elevation:x=>x<0?1:0,atmosphereSites:{ocean:x=>x>=0}}
  const w={}
  assert.match(commitLine({line:line('fjord',[[-3,0],[-1,0]])},w,land),/sea/)
  assert.match(commitLine({line:line('fjord',[[1,0],[2,0]])},w,land),/land/)
  assert.equal(w.terrainLines,undefined)
  for(const s of [1,-1])assert.equal(commitLine({line:line('fjord',[[-s,0],[s,0]])},w,land),undefined)
  assert.equal(w.terrainLines.length,2)
})

test('Slope profile, strength and scarp direction remain stable through intersections and dense sampling',()=>{
  const read=(lines,z=0,h=2)=>sculpt(reliefIndex(lines,320).get(321*(160+Math.round(z*5))+160),h,0,0).h
  const canyon=line('canyon'),pass=line('pass'),scarp=line('scarp'),fjord=line('fjord')
  assert.ok(read([canyon])>0&&read([canyon])<read([pass])&&read([pass])<2)
  assert.ok(read([canyon],.6)-read([canyon],.4)>1.6*(read([pass],.6)-read([pass],.4)))
  assert.ok(read([{...canyon,strength:3}])<read([canyon]))
  assert.ok(read([{...pass,width:3}],.6)<read([pass],.6))
  assert.ok(read([scarp],-.4)>2&&read([scarp],.4)<2)
  assert.equal(read([{...scarp,flip:true}],.4),read([scarp],-.4))
  assert.equal(read([canyon]),read([line('canyon',[[-2,0],[0,0],[2,0]])]))
  assert.ok(read([fjord],0,5)<0)
  assert.equal(read([scarp,canyon,fjord,pass]),read([fjord]))
  assert.equal(read([canyon,scarp,pass],0,0),0)
})

test('An inundated road end stops at the inlet without clipping unrelated roads',()=>{
  const road=x=>({width:.12,kind:'stone',samples:[{x,z:-2},{x,z:0}]})
  const flooded=road(0),other=road(8)
  const r=terrainCrossings({strokes:[flooded,other]},[],(x,z)=>z<-.3?1:0,[line('fjord')])
  assert.equal(r.bridges.length,0)
  assert.ok(r.network.strokes[0].samples.at(-1).z<-.3)
  assert.equal(flooded.samples.at(-1).z,0)
  assert.equal(r.network.strokes[1],other)
})
const w=generate(143,'blank')
for(const pt of brush(0,0,5)){
 const [x,z]=center(...pt)
 w.cells[key(...pt)]=z<-1?3:x<0?28:0
}
w.terrainLines=[
 {kind:'pass',width:2,strength:2,points:[[-3,-6],[-3.5,-4],[-3.3,-2],[-3,0]]},
 {kind:'fjord',width:2,strength:2,points:[[3,-10],[2.9,-5],[2.45,-3],[3,-1],[3.5,0]]},
 {kind:'canyon',width:2,strength:2,points:[[-6,2],[-3.5,2.65],[-2.1,2.4],[-1,3],[-.4,4.5]]},
 {kind:'scarp',width:2,strength:2,points:[[1,1],[2,2],[4,2.2],[5,4],[6,4.25]]}
]
w.paths=[{type:'Road',kind:'dirt',width:.22,linear:true,points:[[-3,-6],[-3.5,-4],[-3.3,-2],[-3,0],[-3,5]]},
{type:'Road',kind:'stone',width:.24,linear:true,points:[[-.6,-2],[5,-2]]},
{type:'River',width:.24,linear:true,points:[[-.8,-4],[0,-3],[1,-3],[2.45,-3]]}]

test('Worker reshapes mountain, canyon, sea and river, rebuilds crossings and restores them on undo',async t=>{
  const {land,run}=setup(t)
  const initial=structuredClone(w)
  delete initial.terrainLines
  await run(()=>land.rebuild(initial))
  const prior=[[-3.5,-4],[-3,2.6],[2.45,-3],[5,2]].map(p=>land.elevation(...p))
  assert.equal(land.bridges.length,0)
  const delta=groundChange(initial,w)
  assert.equal(delta.layer,'ground')
  await run(()=>land.replay(w,delta))
  assert.ok(land.elevation(-3.5,-4)<prior[0])
  assert.ok(land.elevation(-3,2.6)<prior[1])
  assert.ok(land.atmosphereSites.ocean(2.45,-3))
  assert.ok(land.channels.some(c=>c.samples.some(p=>p.x>1.5&&p.z< -2.5)))
  assert.equal(land.bridges.length,2)
  assert.equal(land.bridges.filter(b=>land.atmosphereSites.ocean(b.x,b.z)).length,1)
  assert.deepEqual(w.paths,initial.paths)
  const cam=new PerspectiveCamera(32,1,.2,350)
  cam.position.set(0,26,6);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const map=regionalMap(w,{land,cam,W:950,H:950})
  assert.equal(map.bridges.length,2)
  assert.ok(map.rivers.length)
  assert.deepEqual(new Set(map.terrainLines.map(b=>b.kind)),new Set(['canyon','pass','scarp','fjord']))
  for(const style of ['watercolor','ink']){
    let marks=0
    const ctx=new Proxy({lineTo(x,y){assert.ok(Number.isFinite(x+y));marks++}},{get:(o,k)=>o[k]??(()=>{})})
    lineInk(ctx,map.terrainLines,schemes[style].colors,style==='ink',false)
    assert.ok(marks>150)
  }
  await run(()=>land.replay(initial,groundChange(w,initial)))
  assert.equal(land.bridges.length,0)
  assert.equal(land.atmosphereSites.ocean(2.45,-3),false)
  assert.deepEqual([[-3.5,-4],[-3,2.6],[2.45,-3],[5,2]].map(p=>land.elevation(...p)),prior)
})
