import test from 'node:test'
import assert from 'node:assert/strict'
import {brush,center,key,generate,validate} from './dist/world.js'
import {paintCell,editCell} from './dist/layers.js'
import {forestField} from './dist/forest.js'
import {groundField} from './dist/mesh-generation.js'
import {sampleGrid} from './dist/generation-core.js'
import {resolution} from './dist/heightfield.js'

function world(base){
  const w=generate(82,'blank')
  for(const p of brush(0,0,4))w.cells[key(...p)]=base
  return w
}
function paint(w,k,id,index,remove=false){
  assert(paintCell(w,k,editCell(w,k,id,remove,'Features',index)))
}
const faces=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]]
const elevation=field=>(x,z)=>sampleGrid(x,z,{getY:i=>field.base[i]},resolution)
test('Facing segments and whole brushes share hills, ridges and oasis water in all directions',()=>{
  for(const tool of [2,3,14]){
    const w=world(tool===14?4:0),field=groundField(),height=elevation(field)
    field.update(w)
    for(const [j,p] of faces.entries()){
      const [x,z]=center(...p),k=key(...p)
      const before=height(x/2,z/2)
      for(const a of [j+1,undefined])for(const b of [(j+3)%6+1,undefined]){
        paint(w,'0,0',tool,a)
        paint(w,k,tool,b)
        field.update(w,[[0,0],p])
        if(tool===14){
          const start=a?.61/Math.sqrt(3):0,end=b?1-.61/Math.sqrt(3):1
          for(let i=0;i<=30;i++){
            const t=start+i/30*(end-start)
            assert(height(x*t,z*t)<.01)
          }
        }else assert(height(x/2,z/2)>before+(tool===2?.07:.19))
        paint(w,'0,0',tool,a,true)
        paint(w,k,tool,b,true)
        field.update(w,[[0,0],p])
        assert.equal(height(x/2,z/2),before)
      }
    }
  }
})
test('A painted foothill joins a peak from the facing side only and survives incremental edits',()=>{
  const w=world(0),field=groundField(),height=elevation(field)
  paint(w,'0,0',2,1)
  field.update(w)
  const before=height(.86,0)
  paint(w,'1,0',3,1)
  field.update(w,[[1,0]])
  assert.equal(height(.86,0),before)
  paint(w,'1,0',3,4)
  field.update(w,[[1,0]])
  assert(height(.86,0)>before+.08)
  const saved=validate(JSON.parse(JSON.stringify(w)))
  saved.cells=Object.fromEntries(Object.entries(saved.cells).reverse())
  const fresh=groundField()
  fresh.update(saved)
  for(const k of Object.keys(field.fields))assert.deepEqual(field.fields[k],fresh.fields[k],k)
})
test('Grove and whole forest paint reinforce the shared edge without reaching across a blank segment',()=>{
  for(const [i,p] of faces.entries()){
    const [x,z]=center(...p)
    for(const size of [undefined,i+1]){
      const w=world(0)
      paint(w,'0,0',1,size)
      paint(w,key(...p),1,(i+3)%6+1)
      const field=forestField(w)
      assert(field.density(x/2,z/2)>.63)
      assert.equal(field.density(x*1.3,z*1.3),0)
    }
  }
})
