import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rivers,drainage,carve} from './dist/rivers.js'
import {generate,validate,hex,key} from './dist/world.js'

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
  assert(fork.length>=2)
  for(const c of fork){
    const end=c.samples.at(-1)
    assert.ok(coast(end.x,end.z))
    assert.ok(end.width<at(map,5).width)
    assert.ok(Math.abs(end.x)>.2)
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
    assert(branches.length>=2)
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
  const normal={...main,width:.32}
  assert(rivers([normal],grade,coast).some(c=>c.delta))
  const short={...normal,points:[[0,6],[0,9]]}
  assert(!rivers([short],grade,coast).some(c=>c.delta))
})

test('Sea outlets flare on the last bank and disperse only as far as open water',()=>{
  const shore=(x,z)=>coast(x,z)&&z<8.4
  const path={...main,width:.32}
  const channels=rivers([path],grade,shore)
  const mouths=channels.filter(c=>c.outlet)
  assert.equal(mouths.length,1+channels.filter(c=>c.delta).length)
  assert(mouths.length>1)
  for(const c of mouths){
    const tip=c.samples.at(-1),{dx,dz,reach}=c.outlet
    assert.equal(tip.estuary,1)
    assert(c.samples.at(-2).estuary<1)
    assert(shore(tip.x+dx*reach,tip.z+dz*reach))
    assert(!shore(tip.x+dx*(reach+.04),tip.z+dz*(reach+.04))||reach===.72)
  }
  assert(channels.flatMap(c=>c.samples).filter(p=>p.z<7).every(p=>!p.estuary))
  assert(!rivers([path],grade,()=>false).some(c=>c.outlet))
})

test('Delta channels avoid the full extent of a painted settlement on one bank',()=>{
  const town=[4,8,'Village',0,0,[[1.15,5],[5,5],[5,9],[1.15,9]]]
  const path=river([.866,0],[.866,9])
  assert(rivers([path],grade,coast).some(c=>c.delta&&c.samples.at(-1).x>1.15))
  const arms=rivers([path],grade,coast,931,[town]).filter(c=>c.delta)
  assert(arms.length>0)
  assert(arms.every(c=>c.samples.every(p=>p.x<1.15)))
})

test('Default rivers split on a real low coast with or without a distant upstream lake',async()=>{
  const {groundField}=await import('./dist/mesh-generation.js')
  const {solveRoutes}=await import('./dist/generation-core.js')
  const {brush,key}=await import('./dist/world.js')
  for(const seed of [0,1]){
    const w=generate(seed,'blank')
    for(const p of brush(0,0,8))if(p[1]<=0)w.cells[key(...p)]=0
    w.paths=[{type:'River',linear:true,width:.32,points:[[0,-8],[0,2]]}]
    const before=structuredClone(w.paths)
    const f=groundField()
    f.update(w)
    const {channels,water}=solveRoutes(w,[],f.base,320,drainage(i=>f.base[i]),null)
    assert.equal(water.lakes.size,seed===0?1:0)
    const arms=channels.filter(c=>c.delta)
    assert(arms.length>=2&&arms.some(c=>c.depth>1))
    assert(arms.every(c=>c.outlet&&c.samples.every(p=>p.width>=.032&&!water.wet(p.x,p.z))))
    const trunk=channels.filter(c=>!c.delta&&c.mouth)
    const tile=p=>key(...hex(p.x,p.z))
    const exit=tile(trunk[0].samples[0])
    assert(arms.every(c=>tile(c.samples[0])===exit))
    for(const c of arms)for(const p of c.samples){
      if(tile(p)!==exit)assert((w.cells[tile(p)]??7)===7||w.cells[tile(p)]===19)
    }
    assert.deepEqual(w.paths,before)
  }
})

test('The final land hex contains a seeded tree with secondary forks and conserved flow',()=>{
  const x=Math.sqrt(3)/2,stroke=river([x,0],[x,9])
  const shapes=new Set(),counts=new Set()
  for(let seed=920;seed<944;seed++){
    const result=rivers([stroke],grade,coast,seed)
    const original=rivers([stroke],grade,()=>false,seed)
    const arms=result.filter(c=>c.delta)
    const trunk=result.filter(c=>c.mouth)
    const end=trunk.at(-1).samples[1]
    assert(arms.length>=2)
    const same=(a,b)=>a.x===b.x&&a.z===b.z
    const cell=key(...hex(x,7.95))
    for(const c of arms){
      assert(c.samples.every(p=>key(...hex(p.x,p.z))===cell))
      const parent=c.depth===1?trunk:arms.filter(b=>b.depth===c.depth-1)
      assert(parent.some(b=>b.samples.some(p=>same(p,c.samples[0]))))
      assert(coast(c.samples.at(-1).x,c.samples.at(-1).z))
    }
    const before=original.find(c=>same(c.samples[1],end)).samples[1].flow
    const total=arms.reduce((sum,c)=>sum+c.samples.at(-1).flow,end.flow)
    assert(Math.abs(total-before)<1e-9)
    assert.deepEqual(result.filter(c=>c.samples[1].z<6.4),original.filter(c=>c.samples[1].z<6.4))
    shapes.add(arms.map(c=>c.samples[0].z).join(','))
    counts.add(arms.length)
  }
  assert(counts.size>1&&Math.max(...counts)>2)
  assert(shapes.size>16)
})
