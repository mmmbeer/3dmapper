import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from './dist/lib/three.module.min.js'
import {generate,brush,key,validate} from './dist/world.js'
import {terrain} from './dist/terrain.js'
import {rivers,drainage} from './dist/rivers.js'
import {watershed,reservoirs} from './dist/lakes.js'

const stream=(...points)=>({type:'River',width:.32,linear:true,points})
const west=stream([-4,0],[0,0]),north=stream([0,-4],[0,0])
// A deep basin, a higher southern notch and a lower, off-axis spillway
// on the east. The second pond lies directly in the escape channel.
function fixture(two=false){
  const n=128
  const h=(x,z)=>{
    if(Math.max(Math.abs(x),Math.abs(z))>=9)return 0
    if(Math.abs(x)<2&&Math.abs(z)<2)return .18
    if(x===0&&z===2)return .61
    if(x>=2&&z===1)return two&&x>4&&x<6?.14:.56-.04*x
    return .7+Math.hypot(x,z)*.05
  }
  const base=Float64Array.from({length:(n+1)**2},(_,k)=>h(k%129*.5-32,Math.floor(k/129)*.5-32))
  const {ocean}=drainage(k=>base[k],n)
  const field=watershed(base,n,ocean)
  function run(paths){
    const water=reservoirs(field,{strokes:[]},[],[])
    const channels=rivers(paths,h,ocean,931,[],water)
    return {channels,lakes:[...water.lakes]}
  }
  return {field,run}
}
test('Only river-fed basins fill, sharing one outlet at the lowest saddle',()=>{
  const {field,run}=fixture()
  assert.equal(run([]).lakes.length,0)
  const one=run([west])
  const {channels,lakes}=run([north,west])
  assert.equal(lakes.length,1)
  const lake=lakes[0]
  assert.deepEqual(field.point(lake.spill),[2,1])
  assert(Math.abs(lake.surface-.48)<1e-6)
  assert(lake.cells.every(k=>field.base[k]<lake.surface))
  const outlet=cs=>cs.filter(c=>c.samples[0].x===2&&c.samples[0].z===1)
  assert.equal(outlet(channels).length,1)
  assert(outlet(channels)[0].samples[0].flow>1.95*outlet(one.channels)[0].samples[0].flow)
  assert(channels.every(c=>!c.delta))
  assert(channels.filter(c=>c.samples[0].x>=2).every(({samples:[a,b]})=>b.h<=a.h&&b.x>a.x))
  assert.equal(channels.at(-1).samples.at(-1).h,0)
  assert(!channels.some(c=>c.samples.some(p=>Math.abs(p.x)<1&&Math.abs(p.z)<1)))
})

test('Overflow fills a lower pond and continues to the ocean without an inland fork',()=>{
  const {run}=fixture(true)
  const {channels,lakes}=run([west])
  assert.equal(lakes.length,2)
  assert(lakes[1].surface<lakes[0].surface)
  assert(lakes[1].area<lakes[0].area)
  assert.equal(channels.filter(c=>c.samples.at(-1).h===0).length,1)
  assert(channels.every(c=>!c.delta))
})

test('Rebuilding a painted valley preserves its lake, restores the ground on erase and keeps saved strokes unchanged',t=>{
  const old=globalThis.document
  t.after(()=>{globalThis.document=old})
  const ctx=new Proxy({getImageData:()=>({data:[]})},{get:(o,k)=>o[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const land=terrain(new Scene()),map=generate(931,'blank')
  for(const c of brush(0,0,5))map.cells[key(...c)]=0
  for(const k of ['-1,-2','0,-2','1,-2','2,-2'])map.cells[k]=3
  // Enclose the marsh with hills and leave one low spillway to the south.
  for(const p of brush(0,0,2))if(p[1]>-2&&key(...p)!=='0,2')map.cells[key(...p)]=2
  for(const k of ['0,0','1,0','0,1'])map.cells[k]=6
  land.ground(map)
  const before=land.elevation(0,0)
  const source=[-.3,-3],preview=land.previewSpring(source,.32)
  assert(preview.length>1)
  assert.equal(land.lakes.length,0)
  const points=land.trace(source)
  assert.deepEqual(points[0],source)
  map.paths.push(stream(...points))
  const saved=JSON.stringify(map)
  land.paths(map.paths)
  assert.equal(land.lakes.length,1)
  assert.deepEqual(preview,land.channels.map(c=>c.samples.map(p=>[p.x,p.z])))
  const lake=land.lakes[0]
  assert.equal(land.elevation(0,0),lake.surface)
  assert.equal(land.elevation(.8,0),lake.surface)
  assert(land.onRiver(0,0))
  assert.equal(land.trace([0,0]),null)
  assert(land.channels.some(c=>c.samples.at(-1).h===0))
  assert.equal(JSON.stringify(map),saved)
  land.paths([])
  assert.equal(land.lakes.length,0)
  assert.equal(land.elevation(0,0),before)
  land.rebuild(validate(JSON.parse(saved)))
  assert.deepEqual(land.lakes,[lake])
})

test('A painted lake keeps its shoreline and the drawn sea outlet instead of flooding to the opposite spillway',async()=>{
  const {groundField}=await import('./dist/mesh-generation.js')
  const {solveRoutes}=await import('./dist/generation-core.js')
  const w=generate(2,'blank')
  for(const p of brush(0,0,3))w.cells[key(...p)]=0
  w.cells['0,0']=19
  const f=groundField()
  f.update(w)
  const basin=drainage(i=>f.base[i])
  const guide=[[0,.1],[.2,1],[1,2],[1.4,3],[2,4.8],[2.2,6]]
  const guided=basin.follow(guide)
  assert(guided&&guided.length>4)
  assert.deepEqual(guided,basin.follow(guide.toReversed()).reverse())
  for(const linear of [false,true])for(const reverse of [false,true]){
    const points=linear?guided:guide
    w.paths=[{type:'River',width:.32,linear,points:reverse?points.toReversed():points}]
    const {channels,water}=solveRoutes(w,[],f.base,320,basin,null)
    assert.equal(water.lakes.size,0)
    assert(channels.some(c=>c.samples[0].h<=.001&&c.samples[1].h>.001))
    assert(channels.some(c=>c.outlet&&c.samples[1].x>1&&c.samples[1].z>4))
    assert(channels.every(c=>c.samples.every(p=>p.z>-.1)))
  }
})

test('Two inland lakes retain their own banks after connecting them and erasing the sea outlet',()=>{
  const h=(x,z)=>Math.abs(x)>7||Math.abs(z)>7||Math.hypot(x-2,z)<.86||Math.hypot(x+2,z)<.86?0:.28
  const n=320,base=Float32Array.from({length:321**2},(_,k)=>h(k%321/5-32,Math.floor(k/321)/5-32))
  const basin=drainage(k=>base[k],n)
  const field=watershed(base,n,basin.ocean)
  const link=stream([-2,0],[-.3,.2],[2,0])
  const exit=stream([2,0],[3,1],[3,8])
  const inlet=stream([-4,-5],[-2,0])
  const saved=structuredClone([inlet,link,exit])
  for(const paths of [[inlet,link],[inlet,link,exit],[inlet,link]]){
    const water=reservoirs(field,{strokes:[]},[],[])
    const parts=rivers(paths,h,basin.ocean,71,[],water)
    assert.equal(water.lakes.size,0)
    assert(!parts.some(c=>c.delta&&c.path!==exit))
    assert(parts.some(c=>c.path===link&&c.samples[0].h>.1))
    assert.equal(parts.some(c=>c.outlet),paths.includes(exit))
    assert.deepEqual([inlet,link,exit],saved)
  }
  const route=basin.follow(link.points)
  assert(route&&route.length>3)
  assert(route.every(p=>!basin.ocean(...p)))
})

test('A drawn outlet replaces a river-fed lake spillway and erase restores it',()=>{
  const {run}=fixture()
  const original=run([west])
  const drawn=stream([0,0],[0,-3],[1,-10])
  const saved=structuredClone(drawn)
  for(const points of [drawn.points,drawn.points.toReversed()]){
    const exit={...drawn,points}
    const {lakes,channels}=run([west,exit])
    assert.deepEqual(lakes,original.lakes)
    assert(channels.some(c=>c.path===exit&&c.samples[1].z<=-9))
    assert(!channels.some(c=>c.samples.some(p=>p.x>1.1)))
    assert(!channels.some(c=>c.path===exit&&c.samples[0].z> -1.45))
  }
  assert.deepEqual(drawn,saved)
  assert.deepEqual(run([west]),original)
})
