import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {matrix} from './feature-matrix.mjs'
import {groups,landBrushes} from './dist/biomes.js'
test('All land and feature pairs through editor strokes, worker, road routing, village placement and reload',async t=>{
  const {land,run}=setup(t)
  globalThis.requestAnimationFrame=()=>1
  globalThis.cancelAnimationFrame=()=>{}
  document.getElementById=()=>({})
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame})
  const result=await matrix(land,run)
  assert.deepEqual(result.errors,[])
  const pairs=landBrushes.length*groups.Features.length
  assert.equal(result.allowed+result.rejected,pairs)
  assert.equal(result.roads,pairs)
  assert.equal(result.villages,pairs)
})
