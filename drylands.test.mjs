import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,brush,key,center,reroll,validate} from './dist/world.js'
import {groundField,lattice} from './dist/mesh-generation.js'
import {resolution} from './dist/heightfield.js'
import {sampleGrid} from './dist/generation-core.js'
import {editCell,paintCell} from './dist/layers.js'

const origin='0,0'
const neighbors=brush(0,0,1).filter(([q,r])=>q||r)
function field(id){
  const w=generate(231,'blank'),g=groundField()
  if(id!==7)for(const c of brush(0,0,3))w.cells[key(...c)]=id
  const grid=lattice(g.base,resolution)
  const height=(x,z)=>sampleGrid(x,z,grid,resolution)
  return {w,g,height}
}

test('Plateau cliffs face lower land and sea but disappear between adjoining tiles',()=>{
  for(const low of [4,7]){
    const {w,g,height}=field(low)
    paintCell(w,origin,editCell(w,origin,28,false,'Land'))
    g.update(w)
    const level=height(0,0)
    assert(level>1)
    for(const c of neighbors){
      const [x,z]=center(...c)
      assert(Math.abs(height(.33*x,.33*z)-level)<.02)
      assert(height(.62*x,.62*z)<level-.55)
    }
    for(const c of neighbors){
      const k=key(...c)
      paintCell(w,k,editCell(w,k,28,false,'Land'))
      reroll(w,k)
      g.update(w,[c])
      const [x,z]=center(...c)
      for(let i=0;i<=20;i++)assert(Math.abs(height(x*i/20,z*i/20)-level)<1e-6)
    }
    const fresh=groundField()
    fresh.update(validate(JSON.parse(JSON.stringify(w))))
    assert.deepEqual(g.base,fresh.base)
    assert.deepEqual(g.dryColors,fresh.dryColors)
    paintCell(w,origin,editCell(w,origin,low,false,low===7?'Coast':'Land'))
    g.update(w,[[0,0]])
    assert(height(0,0)<level-.55)
  }
})

test('Adjacent mountains rise from a level plateau without a valley at the join',()=>{
  const {w,g,height}=field(0)
  w.cells[origin]=28
  for(const c of neighbors)w.cells[key(...c)]=3
  g.update(w)
  const level=height(0,0)
  for(const c of neighbors){
    const [x,z]=center(...c)
    assert(Math.abs(height(x*.33,z*.33)-level)<1e-6)
    for(let i=5;i<=10;i++)assert(height(x*i/10,z*i/10)>=level-.02)
    assert(height(x,z)>level+.45)
  }
})

for(const id of [27,33])test((id===27?'Badlands':'Salt flats')+' rerolls change local geometry and color and survive reload',()=>{
  const {w,g,height}=field(id)
  g.update(w)
  const before=height(1.73,0)
  for(let i=1;i<=8;i++){
    const prev=g.base.slice(),colors=g.dryColors.slice()
    reroll(w,origin)
    g.update(w,[[0,0]])
    const delta=g.base.filter((h,k)=>Math.abs(h-prev[k])>(id===27?.12:.028))
    assert(delta.length>=8,'changed vertices on roll '+i+': '+delta.length)
    assert(g.dryColors.filter((v,k)=>Math.abs(v-colors[k])>.06).length>=8)
    assert.equal(height(1.73,0),before)
    if(id===33)assert(Math.max(...delta)-Math.min(...delta)<.16)
  }
  const fresh=groundField()
  fresh.update(validate(JSON.parse(JSON.stringify(w))))
  assert.deepEqual(g.base,fresh.base)
  assert.deepEqual(g.dryColors,fresh.dryColors)
})

test('Cliffs cut exposed corners and span the notches between plateau tiles',()=>{
  const {w,g,height}=field(4)
  w.cells[origin]=28
  g.update(w)
  // The six vertices of a single hex are one unit from its center.
  // A taller surface at the same radius in every direction would
  // reproduce the same outline on every corner.
  const ring=r=>neighbors.map((_,i)=>height(r*Math.sin(i*Math.PI/3),r*Math.cos(i*Math.PI/3)))
  const corners=ring(.85)
  assert(corners.filter(h=>h<.85).length>=3)
  assert(Math.max(...corners)-Math.min(...corners)>.2)
  // A seven-hex brush has inward corners two units from the center.
  // The rim should carry the top past them without leveling the next hex.
  for(const c of neighbors)w.cells[key(...c)]=28
  g.update(w,neighbors)
  assert(ring(2.04).every(h=>h>1))
  assert(ring(2.55).every(h=>h<.7))
  const fresh=groundField()
  fresh.update(w)
  assert.deepEqual(g.base,fresh.base)
  assert.deepEqual(g.dryColors,fresh.dryColors)
})
