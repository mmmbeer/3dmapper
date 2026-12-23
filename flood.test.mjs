import test from 'node:test'
import assert from 'node:assert/strict'
import {watershed,restoreWatershed} from './dist/lakes.js'
import {repairFlood,floodPatch,applyFloodPatch} from './dist/flood.js'
import {drainage} from './dist/drainage.js'
import {routeCache} from './dist/route-cache.js'
import {generate} from './dist/world.js'
import {solveRoutes} from './dist/generation-core.js'

function grid(n,height){
  const s=n+1
  const at=(x,y)=>x+y*s
  const base=Float32Array.from({length:s*s},(_,k)=>{
    const x=k%s,y=Math.floor(k/s)
    return x&&y&&x<n&&y<n?height(x,y):0
  })
  const {sea}=drainage(k=>base[k],n)
  return {n,base,at,sea}
}

function compareEdits({n,base,sea}){
  const clean=()=>watershed(base,n,null,sea)
  let old=clean()
  return edits=>{
    const previous=base.slice(),saved=structuredClone(old.snapshot())
    const changed=new Set()
    for(const [k,h] of edits){base[k]=h;changed.add(k)}
    const result=repairFlood(old,base,previous,sea,changed)
    assert.deepEqual(old.snapshot(),saved)
    if(!result){assert.deepEqual(previous,base);return old}
    const {field,indices}=result
    const patch=structuredClone(floodPatch(old,field,indices))
    assert.deepEqual(field,clean().snapshot())
    assert.deepEqual(applyFloodPatch(saved,patch),field)
    old=restoreWatershed(base,n,field)
    return old
  }
}

test('Local floods merge and split pools, renumber later pools and undo an outlet cut',()=>{
  const g=grid(36,(x,y)=>y===17&&[15,17].includes(x)||x===6&&y===27?.2:.7)
  const {at}=g,edit=compareEdits(g)
  const merged=edit([[at(16,17),.2]])
  assert.equal(merged.pools.length,2)
  assert.equal(merged.pools[0].cells.length,3)
  const split=edit([[at(16,17),.7]])
  assert.equal(split.pools.length,3)
  const trench=Array.from({length:16},(_,i)=>[at(15,i+1),.12])
  const drained=edit(trench)
  assert(drained.level[at(15,17)]<.3)
  assert.deepEqual(edit(trench.map(([k])=>[k,.7])).snapshot(),split.snapshot())
})

test('Successive edits on flats, slopes and terraces match a fresh flood including equal-height paths',()=>{
  let seed=3
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const height=()=>.05+Math.floor(random()*10)/10
  for(const h of [()=>.5,x=>.5+x*.007,height,()=>random()+.1]){
    const g=grid(28,h),edit=compareEdits(g)
    const coord=()=>1+Math.floor(random()*27)
    for(let i=0;i<40;i++){
      edit(Array.from({length:1+i%7},()=>[g.at(coord(),coord()),height()]))
    }
  }
})

test('A local spillway edit updates active streams and a shoreline edit uses a full flood',()=>{
  const n=128,s=n+1
  const base=Float32Array.from({length:s*s},(_,k)=>{
    const x=k%s/2-32,z=Math.floor(k/s)/2-32
    if(Math.max(Math.abs(x),Math.abs(z))>=9)return 0
    if(Math.abs(x)<1.5&&Math.abs(z)<1.5)return .18
    if(x>=1.5&&z===0)return x===4?.48:.17-.01*x
    return .74+Math.hypot(x,z)*.01
  })
  const w=generate(931,'blank'),solve=routeCache()
  w.paths=[{type:'River',linear:true,width:.32,points:[[-4,0],[0,0]]}]
  function run(x,h,local){
    const k=64*s+64+2*x
    if(x)base[k]=h
    const {routes,localFlood}=solve(structuredClone(w),{base,vents:[]},n,x?new Set([k]):null,{base:true})
    assert.equal(!!localFlood,local)
    const fresh=solveRoutes(w,[],base,n,drainage(k=>base[k],n))
    assert.deepEqual(routes.field.snapshot(),fresh.field.snapshot())
    assert.deepEqual(routes.channels,fresh.channels)
    assert.deepEqual([...routes.water.lakes],[...fresh.water.lakes])
    return routes.water.lakes.size
  }
  assert.equal(run(0,0,false),1)
  assert.equal(run(-5,.91,true),1)
  assert.equal(run(4,.13,true),0)
  assert.equal(run(4,.48,true),1)
  assert.equal(run(9,.61,false),1)
})

test('An oversized upstream catchment abandons repair without modifying the accepted flood',()=>{
  const n=128,s=n+1,base=new Float32Array(s*s).fill(.3)
  base[0]=0
  const {sea}=drainage(k=>base[k],n)
  const old=watershed(base,n,null,sea),snapshot=structuredClone(old.snapshot())
  const previous=base.slice()
  base[1]=base[s]=.9
  assert.equal(repairFlood(old,base,previous,sea,new Set([1,s])),undefined)
  assert.deepEqual(old.snapshot(),snapshot)
})
