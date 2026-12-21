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
