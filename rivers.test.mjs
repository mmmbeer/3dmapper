import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rivers,drainage,carve} from './dist/rivers.js'
import {generate,validate} from './dist/world.js'

const river=(...points)=>({type:'River',width:.48,points})
const grade=(x,z)=>Math.max(0,Math.min(.32+(8-z)*.008,(8-z)*.7)+Math.max(0,2-z))
const coast=(x,z)=>z>=8
const main=river([0,0],[0,9])
const branch=river([-5,1],[-.17,3])
const at=(lines,z)=>lines.filter(c=>c.path===main&&!c.delta).flatMap(c=>c.samples).sort((a,b)=>Math.abs(a.z-z)-Math.abs(b.z-z))[0]
test('Joining rivers add flow only below the confluence, independent of drawing direction and order',()=>{
  const one=rivers([main],grade,coast)
  const two=rivers([main,branch],grade,coast)
  const reversed=rivers([river(...branch.points.toReversed()),main],grade,coast)
  assert.ok(at(one,0).width<.1)
  assert.ok(at(one,2).width>at(one,0).width*2)
  assert.equal(at(two,2).width,at(one,2).width)
  assert.ok(at(two,4).width>at(one,4).width*1.2)
  assert.ok(Math.abs(at(two,4).width-at(reversed,4).width)<.01)
  assert.ok(at(two,4).flow>at(one,4).flow)
  assert.deepEqual(rivers([main],grade,coast),one)
})
test('Crossing a channel or extending an existing sketch preserves a connected river',()=>{
  const crossing=river([-4,1],[1,4])
  const joined=rivers([main,crossing],grade,coast)
  assert.ok(at(joined,4.5).width>at(rivers([main],grade,coast),4.5).width)
  const parts=rivers([river([0,0],[0,3]),river([0,9],[0,3])],grade,coast)
  assert.ok(parts.every(c=>c.delta||c.samples[0].z<=c.samples[1].z))
  assert.ok(parts.some(c=>c.samples[0].z>3&&c.samples[0].width>.3))
})
test('Flat coastal mouths divide into narrower channels that actually reach the sea',()=>{
  const map=rivers([main],grade,coast)
  const fork=map.filter(c=>c.delta)
  assert.equal(fork.length,2)
  for(const c of fork){
    const end=c.samples.at(-1)
    assert.ok(coast(end.x,end.z))
    assert.ok(end.width<at(map,5).width)
    assert.ok(Math.abs(end.x)>.78)
    assert.ok(c.samples.every(p=>Number.isFinite(p.flow)&&p.flow>0))
  }
  assert.ok(rivers([river([0,0],[0,7.77])],grade,coast).some(c=>c.delta))
  assert.deepEqual(map,rivers([main],grade,coast))
})
test('Steep shores, isolated lakes, headwater trickles and inland strokes do not grow deltas',()=>{
  const steep=(x,z)=>Math.max(0,8-z)
  const small={...main,width:.13}
  for(const c of [rivers([main],steep,coast),rivers([main],grade,()=>false),rivers([small],grade,coast),rivers([river([0,0],[0,6])],grade,coast)])assert.ok(!c.some(x=>x.delta))
})
test('Ocean connectivity, tracing to water and tracing to an existing channel',()=>{
  const n=64,w=n+1, height=i=>{
    const x=i%w-32,z=Math.floor(i/w)-32
    return x===-15&&z===1?0:Math.max(0,8-z)*.06
  }
  const {trace,ocean}=drainage(height,n)
  assert.equal(ocean(-15,1),false)
  assert.equal(ocean(0,9),true)
  assert.ok(trace([0,0]).at(-1)[1]>=8)
  assert.deepEqual(trace([0,0],[{samples:[{x:0,z:4,h:.24}]}]).at(-1),[0,4])
  assert.equal(trace([2,9]),null)
})
test('Carving lowers the streambed, preserves remote ground and never compounds',()=>{
  const channels=rivers([main,branch],grade,coast)
  const base=Float32Array.from({length:321*321},(_,i)=>grade(i%321/5-32,Math.floor(i/321)/5-32))
  const heights=base.slice(),pos={getY:i=>heights[i],setY:(i,h)=>heights[i]=h}
  carve(channels,base,pos)
  const k=180*321+160
  assert.ok(heights[k]<base[k]);assert.equal(heights[k+13],base[k+13])
  const once=heights.slice()
  carve(channels,base,pos)
  assert.deepEqual(heights,once)
})
test('Derived branches and flow never mutate an editable map',()=>{
  const w=generate(),before=JSON.stringify(w)
  rivers(w.paths,grade,coast,w.seed,w.villages)
  assert.equal(JSON.stringify(validate(w)),before)
})

test('Delta channels taper and conserve the original discharge even at high flow',()=>{
  for(const width of [.36,.65,1.4]){
    const stroke={...main,width}
    const result=rivers([stroke],grade,coast)
    const unsplit=rivers([stroke],grade,()=>false)
    const branches=result.filter(c=>c.delta)
    const trunk=result.filter(c=>c.mouth)
    assert.equal(branches.length,2)
    const upstream=trunk[0].samples[0],mouth=trunk.at(-1).samples.at(-1)
    assert(mouth.width<upstream.width*.72)
    let total=mouth.flow
    for(const c of branches){
      const [start]=c.samples,end=c.samples.at(-1)
      assert(start.width<upstream.width*.46)
      assert(end.width<start.width*.82&&end.width<.13)
      total+=end.flow
    }
    const reference=unsplit.flatMap(c=>c.samples).find(p=>p.z===mouth.z)
    assert(Math.abs(total-reference.flow)<1e-8)
    assert(result.flatMap(c=>c.samples).every(p=>Number.isFinite(p.width)&&p.width>0))
  }
})

test('Delta branches stay on their own bank from the fork, including the first bend',()=>{
  for(let seed=916;seed<946;seed++){
    const result=rivers([main],grade,coast,seed)
    for(const {samples} of result.filter(c=>c.delta)){
      const side=Math.sign(samples.at(-1).x)
      assert(samples.slice(1).every(p=>side*p.x>0))
    }
  }
  const small={...main,width:.32}
  assert(!rivers([small],grade,coast).some(c=>c.delta))
})
