import {test} from 'node:test'
import assert from 'node:assert/strict'
import {center,hex,brush,generate,validate} from './dist/world.js'

test('Map coordinates return to the painted hex',()=>{
  for(let q=-18;q<=18;q++)for(let r=-20;r<=20;r++){
    const [x,z]=center(q,r)
    const [a,b]=hex(x+.2,z-.1)
    assert.ok(a===q && b===r)
  }
})
test('Brush includes all hexes in its rings and stays within the canvas',()=>{
  for(const [r,n] of [1,7,19,37,61].entries()){
    assert.equal(brush(0,0,r).length,n)
    for(const h of brush(9,19,r))assert.ok(center(...h).every(v=>Math.abs(v)<=30))
  }
})
test('Same seed generates the same landscape and the JSON round trip preserves strokes',()=>{
  for(const mode of ['example','blank','island']){
    const w=generate(931,mode)
    assert.deepEqual(validate(JSON.parse(JSON.stringify(w))),generate(931,mode))
  }
  assert.notDeepEqual(generate(931,'island').cells,generate(932,'island').cells)
  assert.equal(generate().paths.filter(p=>p.type==='River').length,3)
  assert.equal(generate().paths.filter(p=>p.type==='Road').length,4)
})
test('Invalid biomes and path coordinates are refused',()=>{
  const w=generate()
  w.cells['0,0']=22
  assert.throws(()=>validate(w))
  w.cells['0,0']=999
  assert.throws(()=>validate(w))
  w.cells['0,0']=2
  w.paths[1].points.push([0,Infinity])
  assert.throws(()=>validate(w))
})
