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

test('Mesh patches preserve untouched cuts and rebuild after edits inside the river footprint',async()=>{
  const {meshCache}=await import('./dist/mesh-cache.js')
  const {shapeMesh}=await import('./dist/mesh-generation.js')
  const world=generate(931,'blank')
  world.paths=[{type:'River',linear:true,width:.32,points:[[-4,0],[13,0]]}]
  const base=map((x,z)=>Math.abs(z)>12||Math.abs(x)>12?0:.5-.02*x)
  const ground={base,arid:new Float32Array(base.length),dryColors:new Float32Array(base.length*3)}
  const routes=solveRoutes(world,[],base,n,drain(base))
  const update=meshCache()
  update(world,ground,routes,n,null)
  for(const [x,z,local] of [[-10,-10,true],[0,0,false],[11,11,true]]){
    const k=at(x,z)
    base[k]+=.08
    ground.dryColors[k*3]=.75
    ground.arid[k]=1
    const next=update(world,ground,routes,n,new Set([k]))
    assert.equal(!!next.local,local)
    assert.deepEqual(next.mesh,shapeMesh(world,ground,routes,n))
  }
})

test('Retained paving tracks both its sampled shoulders and snow-dependent cell types',async()=>{
  const {renderInputs}=await import('./dist/render-inputs.js')
  const base=map(()=>.5),world=generate(931,'blank')
  world.cells['0,0']=0
  const inputs=renderInputs({getY:k=>base[k]},n,()=>.5,world)
  inputs.sample(.1,.1)
  assert.equal(inputs.world.cells['0,0'],0)
  world.cells['5,5']=5
  base[at(12,12)]=1
  assert(inputs.matches(world))
  base[at(.5,.5)]=.8
  assert(!inputs.matches(world))
  base[at(.5,.5)]=.5
  world.cells['0,0']=5
  assert(!inputs.matches(world))
})

test('Road grade reuse respects local changes, water, color and removal',async()=>{
  const {gradeRoads}=await import('./dist/roadbed.js')
  const n=160,colors=new Float32Array(3*(n+1)**2).fill(.45),memo={}
  const strokes=[-6,6].map(x=>({width:.2,kind:'dirt',samples:[{x,z:-2},{x,z:2}]}))
  const run=(bump,water,cache)=>gradeRoads(colors,{strokes},
    (x,z)=>.9+.42*z+(x<0?bump:0),(x,z)=>water&&z>.7,[],n,cache)
  const first=run(0,false,memo)
  assert(first.cache.size>0)
  colors.fill(.8)
  const next=run(.15,true,memo)
  assert(memo.hits>0&&memo.hits<next.cache.size)
  assert.deepEqual(next,run(.15,true))
  const dry=run(.15,false,memo)
  assert.deepEqual(dry,run(.15,false))
  assert(memo.hits<dry.cache.size)
  assert.deepEqual(run(.15,false,memo),dry)
  assert.equal(memo.hits,dry.cache.size)
  strokes.length=0
  assert.equal(run(0,false,memo),undefined)
  assert.equal(memo.tiles,undefined)
})

test('A new town layout replants changed streets, road cuts, masks and parcels only',async()=>{
  const {vegetationCache}=await import('./dist/vegetation-cache.js')
  const cache=vegetationCache(),built=[]
  const batch={capture(fn){fn();return new Map()},append(){}}
  const points=[-15,-10,-5,0,5,10,15]
  function grow({lane,plot}){
    const zones={approaches:new Set([lane*7*1024]),plots:new Set([plot*7*1024]),roadside:new Set(),stops:[]}
    const visit=cache.begin(false,batch,zones)
    for(const x of points)visit(x,x,0,()=>built.push(x))
  }
  function surface(h,alpha){
    const pixels={scale:1,left:37,top:32,width:1,height:1,data:new Uint8ClampedArray([0,0,0,alpha])}
    const patch={n:64,div:1,cache:new Map([[32*64+32,0],[32*64+47,4]]),xyz:new Float32Array(24)}
    patch.xyz[1]=h
    return {pixels,patch}
  }
  grow({lane:-15,plot:-5})
  built.length=0
  cache.invalidate({centers:[],cover:[]},64,null,null,new Set())
  const a=surface(.42,0),b=surface(.45,255)
  cache.surface(a,b)
  grow({lane:-10,plot:10})
  assert.deepEqual(built,[-15,-10,-5,0,5,10])
})

test('Retained street inputs survive a canopy edit and still detect a reroll or slope change',async()=>{
  const {layoutInputs}=await import('./dist/layout-inputs.js')
  const world={cells:{'0,0':0},features:{},variants:{}}
  const trees={...world,features:{'0,0':{forest:true}}}
  const heights=new Float32Array(65*65),sea=new Uint8Array(heights.length)
  const reads=layoutInputs(64)
  const town=reads.track(world)
  assert.equal(town.variants['0,0'],undefined)
  reads.sample(0,0)
  const streets=reads.checkpoint()
  assert.equal(town.features['0,0'],undefined)
  reads.finish()
  const matches=(tracker,next,inputs,terrain=heights)=>tracker.matches(world,next,sea,sea,{heights},{heights:terrain},inputs)
  assert(!matches(reads,trees))
  assert(matches(reads,trees,streets))
  const another=layoutInputs(64),retained=another.checkpoint(streets)
  assert(!matches(another,{...trees,variants:{'0,0':1}},retained))
  const hill=heights.slice()
  hill[32*65+32]=1
  assert(!matches(another,trees,retained,hill))
})

test('District reuse carries forward missed samples, local road grades and earlier ports',async()=>{
  const {districtCache}=await import('./dist/district-cache.js')
  const {layoutInputs}=await import('./dist/layout-inputs.js')
  const n=64,sites=[[0,0],[8,0],[16,0]],sea=new Uint8Array(65**2)
  const tile=32*n+40
  let prior
  function run(height,grade,variant){
    const entries=[],visited=[],world={variants:{a:variant}},reads=layoutInputs(n)
    const mesh={heights:new Float32Array(65**2)}
    mesh.heights[32*65+48]=height
    const patch={cache:new Map([[tile,0]]),xyz:new Float32Array(12),div:1}
    patch.xyz[1]=grade
    const cache=districtCache(n,reads,entries,prior,world,mesh,sea,patch)
    reads.record(cache)
    const tracked=reads.track(world),plan={lots:[],ports:[]}
    for(const [x,z] of cache.sites(sites,plan)){
      visited.push(x)
      cache.sample(x,z)
      if(!x&&tracked.variants.a)plan.ports.push({base:[1,0]})
      if(x!==16||height)plan.lots.push(x)
    }
    prior={entries,world,mesh,sea,patch}
    return {visited,plan}
  }
  assert.deepEqual(run(0,0,0).visited,[0,8,16])
  assert.deepEqual(run(0,0,0).visited,[])
  assert.deepEqual(run(0,1,0).visited,[8])
  const next=run(1,1,0)
  assert.deepEqual(next.visited,[16])
  assert.deepEqual(next.plan.lots,[0,8,16])
  assert.deepEqual(run(1,1,1).visited,[0,8,16])
  assert.deepEqual(run(1,1,1).visited,[])
})

test('Sparse soil updates cover adjacent dune normals and leave unchanged textures alone',async()=>{
  const {soilMap}=await import('./dist/ground-material.js')
  const {BufferAttribute}=await import('./dist/lib/three.module.min.js')
  const n=8,count=81
  const fields=Object.fromEntries(['marsh','glacial','snowfield','lava','drifts','arid','frost','treeCover','base']
    .map(name=>[name,new Float32Array(count)]))
  function build(){
    const normals=new BufferAttribute(new Float32Array(3*count),3)
    const soil=soilMap(fields,n,normals)
    soil.refresh()
    return {...soil,normals}
  }
  fields.drifts[40]=255
  const partial=build()
  const versions=[partial.map.version,partial.crust.version]
  fields.base[41]=1
  partial.refresh([41])
  assert.deepEqual([partial.map.version,partial.crust.version],versions)
  assert.deepEqual(partial.normals.array,build().normals.array)
  fields.treeCover[40]=.68
  fields.drifts[40]=0
  partial.refresh([40])
  const clean=build()
  assert.deepEqual(partial.normals.array,clean.normals.array)
  assert.deepEqual(partial.map.image.data,clean.map.image.data)
  assert.deepEqual(partial.crust.image.data,clean.crust.image.data)
})

test('An unchanged lake flood survives a surface edit and expires when the spillway opens',()=>{
  const base=map((x,z)=>{
    if(Math.max(Math.abs(x),Math.abs(z))>=9)return -.1
    if(Math.abs(x)<1.5&&Math.abs(z)<1.5)return .18
    if(x>=1.5&&z===0)return x===4?.48:.17-.01*x
    return .74+Math.hypot(x,z)*.01
  })
  const {w,update}=fixture(base,[[-4,0],[0,0]])
  const before=update()
  assert.equal(before.water.lakes.size,1)
  w.features={'3,0':{forest:true}}
  const after=update([5,0,base[at(5,0)]])
  assert.equal(after.field,before.field)
  assert.equal(after.channels,before.channels)
  const drained=update([4,0,.13])
  assert.notEqual(drained.field,before.field)
  assert.equal(drained.water.lakes.size,0)
})

test('Distant mesh patches preserve graded towns, lake rims and bridge landings',async()=>{
  const {meshCache}=await import('./dist/mesh-cache.js')
  const {shapeMesh}=await import('./dist/mesh-generation.js')
  const world=generate(931,'blank')
  world.paths=[{type:'River',linear:true,width:.32,points:[[-4,0],[0,0]]}]
  world.villages=[[6,6,'Town',false,0,null,{level:.55}]]
  world.paths.push({type:'Road',kind:'dirt',width:.3,points:[[-3,-4],[-3,4]]})
  const base=map((x,z)=>{
    if(Math.max(Math.abs(x),Math.abs(z))>=9)return -.1
    if(Math.abs(x)<1.5&&Math.abs(z)<1.5)return .18
    if(x>=1.5&&z===0)return x===4?.48:.17-.01*x
    return .74+Math.hypot(x,z)*.01
  })
  const ground={base,arid:map(()=>0),dryColors:new Float32Array(base.length*3)}
  const update=meshCache()
  const routes=solveRoutes(world,[],base,n,drain(base))
  assert(routes.water.lakes.size)
  const initial=update(world,ground,routes,n,null)
  assert(initial.mesh.bridges.length)
  for(const [x,z,local] of [[-8,-8,true],[6,6,false],[0,1.5,false],[-7,-7,true]]){
    const k=at(x,z)
    ground.dryColors[k*3]=.6
    const result=update(world,ground,routes,n,new Set([k]))
    assert.equal(!!result.local,local)
    assert.deepEqual(result.mesh,shapeMesh(world,ground,routes,n))
  }
})

test('Farm reuse rechecks streets, soil, missed heights, fine grades and replayed samples',async()=>{
  const {districtCache}=await import('./dist/district-cache.js')
  const {farmCache}=await import('./dist/farm-cache.js')
  const {layoutInputs}=await import('./dist/layout-inputs.js')
  let prior
  function run(h=0,tree=false,street=0,grade=0){
    const world={features:{a:{tree}}},mesh={heights:map(()=>h)},sea=new Uint8Array(stride**2)
    const patch={cache:new Map([[64*n+64,0]]),xyz:new Float32Array(12),div:1}
    patch.xyz[1]=grade
    const reads=layoutInputs(n),record=districtCache(n,reads,[],prior,world,mesh,sea,patch)
    reads.record(record)
    const farms=farmCache(record,prior?.farms)
    record.release()
    const plan={lots:[],lanes:[[[street,0],[0,1]]],boundaries:[],ports:[],tracks:[],landmarks:[],fields:[],farms:[]}
    const district={index:0,tracks:[],fields:[]}
    const result=farms.begin(plan,district,[0,0],2,()=>true)
    if(!result.reused){
      const tracked=reads.track(world)
      record.sample(0,0)
      if(!tracked.features.a.tree&&h)district.fields.push({p:[0,0]})
      result.save()
    }else{
      const replay=reads.checkpoint()
      assert(replay.keys.features.has('a'))
      assert(replay.used[at(0,0)])
    }
    prior={world,mesh,sea,patch,farms}
    return !!result.reused
  }
  assert(!run())
  assert(run())
  assert(!run(.5))
  assert(run(.5))
  assert(!run(.5,true))
  assert(!run(.5,true,.1))
  assert(!run(.5,true,.1,.4))
  assert(run(.5,true,.1,.4))
})

test('Canopy recoloring preserves river cuts but changing arid banks recomputes the tint',async()=>{
  const {meshCache}=await import('./dist/mesh-cache.js')
  const {shapeMesh}=await import('./dist/mesh-generation.js')
  const world=generate(931,'blank')
  world.paths=[{type:'River',linear:true,width:.32,points:[[-4,0],[13,0]]}]
  const base=map((x,z)=>Math.abs(z)>12||Math.abs(x)>12?0:.5-.02*x)
  const ground={base,arid:map(()=>0),dryColors:new Float32Array(base.length*3)}
  const routes=solveRoutes(world,[],base,n,drain(base))
  const update=meshCache(),k=at(0,0)
  const original=update(world,ground,routes,n,null).mesh
  assert(original.heights[k]<base[k])
  for(const [dry,repaint] of [[0,true],[1,false],[0,false],[0,true]]){
    ground.dryColors[3*k]+=.1
    ground.arid[k]=dry
    const result=update(world,ground,routes,n,new Set([k]),true)
    assert.equal(!!result.repaint,repaint)
    assert.deepEqual(result.mesh,shapeMesh(world,ground,routes,n))
  }
})

test('Lake mask reuse checks the wet cells, contour depths and all six shoreline neighbors',async()=>{
  const {sameLakeMask}=await import('./dist/layout-inputs.js')
  const k=at(0,0),pool={id:2,cells:[k,k+1],surface:.4,depth:.15}
  const routes=(lake)=>({field:{stride},water:{lakes:new Set(lake?[lake]:[])}})
  const old=routes(pool),renumbered=routes({...pool,id:4})
  const far=new Set([at(5,0)])
  assert(sameLakeMask(old,renumbered,far,false))
  for(const offset of [0,-stride,1-stride,-1,1,stride-1,stride]){
    const rim=new Set([k+offset])
    assert(!sameLakeMask(old,renumbered,rim,false))
    assert(sameLakeMask(old,renumbered,rim,true))
  }
  for(const change of [{surface:.42},{depth:.17},{cells:[k,k+2]}])
    assert(!sameLakeMask(old,routes({...pool,...change}),far,true))
  assert(!sameLakeMask(old,routes(),far,false))
  assert(!sameLakeMask(routes(),old,far,false))
  assert(!sameLakeMask(old,old,null,false))
})

test('Distant changes to masks, bridges and lake cells retain the forest between them',async()=>{
  const {vegetationCache}=await import('./dist/vegetation-cache.js')
  const cache=vegetationCache(),built=[]
  const batch={capture(fn){fn();return new Map()},append(){}}
  function grow(){
    const visit=cache.begin(false,batch)
    for(const x of [-20,-10,0,10,20])visit(x,x,0,()=>built.push(x))
  }
  function mask(left){
    const data=new Uint8ClampedArray(480*4)
    return {pixels:{data,left,top:320,width:480,height:1,scale:10}}
  }
  grow()
  built.length=0
  cache.invalidate({centers:[],cover:[]},320,null,null,new Set())
  const a=mask(80),b=mask(90)
  a.pixels.data[4*40+3]=255
  b.pixels.data[4*430+3]=16
  b.pixels.data[4*230+3]=15
  cache.crossings([{x:-10,z:0,len:2,width:.12}],[{cells:[1]}],{point:()=>[10,0],step:.2})
  cache.surface(a,b)
  grow()
  assert.deepEqual(built,[-20,-10,10,20])

  // Even with identical route pixels, lava and a raised outlet can move.
  built.length=0
  cache.invalidate({centers:[],cover:[]},320,null,null,new Set())
  cache.surface({...b,flows:[[{x:-10,z:0}]]},
    {...b,flows:[[{x:10,z:0,contact:{x:10.2,z:0}}]]})
  grow()
  assert.deepEqual(built,[-10,10])
})
