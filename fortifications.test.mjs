import test from 'node:test'
import assert from 'node:assert/strict'
import {fortify} from './dist/fortifications.js'
import {roadNetwork} from './dist/roads.js'
import {distance} from './dist/landmarks.js'
import {details} from './dist/details.js'

const square=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]
function build(points,streets=[],width=.25){
  const plan={walls:[],gates:[],lots:[]}
  const net=roadNetwork([{type:'Road',linear:true,points,width}])
  fortify(square,streets,net,plan,()=>true)
  return plan
}
test('An angled through road gets two compact gates and continuous returns to the castle walls',()=>{
  for(const slope of [0,.25,.75,.96,1,1.75,3]){
    const plan=build([[-1,-slope],[1,slope]])
    assert.equal(plan.gates.length,2)
    assert.equal(plan.walls.filter(w=>w.gate).length,4)
    for(const {p,q} of plan.gates){
      assert(distance(p,q)<.17)
      assert(Math.abs(q[0]-p[0]+slope*(q[1]-p[1]))<1e-6)
      assert(Math.abs((q[0]+p[0])*slope-q[1]-p[1])<1e-6)
    }
    const ends=[...plan.walls.filter(w=>w.q),...plan.gates].flatMap(w=>[w.p,w.q])
    for(const v of ends)assert.equal(ends.filter(p=>distance(v,p)<.002).length,2)
  }
})
test('A road alongside the wall and an interior cul-de-sac keep the ramparts intact',()=>{
  const plan=build([[-1,.54],[1,.54]],[[[0,0],[0,.48]]])
  assert.equal(plan.gates.length,0)
  assert(plan.walls.some(w=>w.q&&Math.abs(w.p[0])<.04&&w.p[1]>.4))
  assert(plan.walls.every(w=>w.p[1]<.484))
})
test('Nearby lanes share one compact entrance. Separated approaches keep the curtain wall between them',()=>{
  const lane=z=>[[.1,z],[.7,z]]
  const side=lane(.05)
  const plan=build([[-1,0],[1,0]],[side,lane(.32)])
  assert(side.some(p=>distance(p,[.5,0])<1e-6))
  assert.equal(plan.gates.length,3)
  assert(plan.gates.every(g=>distance(g.p,g.q)<.17))
  assert(plan.walls.some(w=>w.q&&w.p[0]>.49&&w.p[1]>.12&&w.p[1]<.22))
  const calls=[]
  details(plan,()=>.43,(...args)=>calls.push(args),[],{wall:true})
  assert.equal(calls.filter(([name])=>name==='wall').length,3)
})
