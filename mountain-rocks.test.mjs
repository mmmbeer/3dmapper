import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,brush,key} from './dist/world.js'
import {groundField} from './dist/mesh-generation.js'
import {sampleGrid} from './dist/generation-core.js'
import {resolution} from './dist/heightfield.js'
import {vegetation} from './dist/vegetation.js'

function rocks(w,height,models,coast){
  const out=[],clear=()=>false
  vegetation({w,height,models,coast,allowed:()=>true,trail:clear,reserved:clear,
    wetAt:()=>0,channels:[],network:{nearest:clear},
    place(name,tint,x,y,z,width){
      // Tiny colored crags are fallback meadow flowers.
      if(['ice','boulder','rockpile','cluster'].includes(name)||name==='crag'&&width>.033)
        out.push({name,x,y,z,width,ground:height(x,z)})
    }})
  return out
}

test('Coastal mountains keep shoreline outcrops and clear rocky and snowy faces',()=>{
  const w=generate(931,'blank')
  w.climate={north:1}
  for(const c of brush(0,0,4))w.cells[key(...c)]=3
  const field=groundField(),{coast}=field.update(w)
  const height=(x,z)=>sampleGrid(x,z,{getY:i=>field.base[i]},resolution)
  for(const models of [true,false]){
    // Shore outcrops can straddle a cliff. Check their actual placement
    // separately from the ordinary stones scattered by terrain brushes.
    const scattered=rocks(w,height,models)
    assert(scattered.every(r=>r.ground<.185))
    const all=rocks(w,height,models,coast)
    const shore=all.slice(scattered.length)
    assert(shore.length>0)
    assert(shore.every(r=>r.y<.3))
  }
})

test('Grassland, sand, submerged ground and gentle island beaches stay clear of boulders',()=>{
  const w=generate(56,'blank')
  for(const c of brush(0,0,5))w.cells[key(...c)]=0
  const edge={x:0,z:0,dx:1,dz:0,wet:true,strength:.6}
  const islets=[{x:1,z:0,radius:.3,angle:0,rocky:false,source:'0,0'}]
  for(const models of [true,false]){
    for(const y of [-.04,.04,.15,.29,.65])assert.equal(rocks(w,()=>y,models,{islets}).length,0)
    assert.equal(rocks(w,x=>.055-.12*x,models,{edges:[edge]}).length,0)
    assert.equal(rocks(w,x=>.055-x,models,{edges:[{...edge,bench:true}]}).length,0)
    assert(rocks(w,x=>.055-x,models,{edges:[edge]}).length>0)
    const rocky=[{...islets[0],rocky:true}]
    assert(rocks(w,()=>.1,models,{islets:rocky}).length>0)
  }
})
