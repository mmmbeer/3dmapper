import {test} from 'node:test'
import assert from 'node:assert/strict'
import {carve,rivers,drainage} from './dist/rivers.js'
import {reservoirs,watershed} from './dist/lakes.js'

test('A drawn channel crossing a ridge cannot excavate the upstream low point through it',()=>{
  const n=320,step=64/n
  const h=(x,z)=>.46-.018*x+1.75*Math.max(0,1-Math.abs(x))+Math.min(.4,Math.abs(z)*.6)
  const base=Float64Array.from({length:(n+1)**2},(_,k)=>h(k%321*step-32,Math.floor(k/321)*step-32))
  for(const linear of [false,true]){
    const path={type:'River',width:.32,points:[[-4,0],[0,0],[4,0]],linear}
    const channels=rivers([path],h,()=>false)
    const heights=base.slice()
    carve(channels,base,{getY:k=>heights[k],setY:(k,y)=>heights[k]=y},n)
    const summit=160*321+160
    assert(heights[summit]<base[summit])
    assert(heights.every((v,k)=>v>=base[k]-.10))
    assert.equal(heights[summit+321*3],base[summit+321*3])
  }
})

function hollow(radius,depth){
  const n=320
  const h=(x,z)=>{
    const r=Math.max(Math.abs(x),Math.abs(z))
    if(r>10)return 0
    if(r<radius)return .5-depth
    return .5
  }
  const base=Float64Array.from({length:(n+1)**2},(_,k)=>h(k%321/5-32,Math.floor(k/321)/5-32))
  const {ocean}=drainage(i=>base[i],n)
  const field=watershed(base,n,ocean)
  const water=reservoirs(field,{strokes:[]},[],[])
  return {water,field,h,ocean}
}
test('A shallow hollow or a broad flat basin cannot swallow a drawn river',()=>{
  for(const [radius,depth] of [[.8,.025],[4,.12]]){
    const {water,h,ocean}=hollow(radius,depth)
    const path={type:'River',linear:true,width:.32,points:[[-8,0],[0,0],[9,0]]}
    const channels=rivers([path],h,ocean,931,[],water)
    assert.equal(water.lakes.size,0)
    assert(channels.some(c=>c.samples.at(-1).x>8.9))
  }
})
test('Lake targets and committed channels agree on flow. A grazing reach leaves the rim dry',()=>{
  const {water,field}=hollow(.9,.09)
  assert(!water.basinAt(0,0,.495,.32))
  assert(!water.basinAt(0,0,.41,.12))
  assert(water.basinAt(0,0,.41,.32))
  const sinks=new Map()
  water.targets(sinks,field.index(-4,0),.12)
  assert.equal(sinks.size,0)
  field.base[field.index(-4,0)]=.85
  water.targets(sinks,field.index(-4,0),.12)
  assert.equal(sinks.size,0)
  water.targets(sinks,field.index(-4,0),.32)
  assert(sinks.size>0)
})
