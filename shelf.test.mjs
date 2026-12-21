import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate,brush,key} from './dist/world.js'
import {paintCell,editCell} from './dist/layers.js'
import {isLand,fillShelf} from './dist/shelf.js'
import {groundField} from './dist/mesh-generation.js'
import {editHistory} from './dist/history.js'

const paint=(w,k,id,category)=>paintCell(w,k,editCell(w,k,id,false,category))
const erase=(w,k)=>paint(w,k,7,'Erase')
test('Every adjacent water tile defaults to shallow around generated land and islands',()=>{
  for(const type of ['example','island','archipelago']){
    const w=generate(106,type)
    for(const k of Object.keys(w.cells)){
      if(!isLand(w,k))continue
      for(const p of brush(...k.split(',').map(Number),1)){
        const neighbor=key(...p)
        if(!isLand(w,neighbor))assert.equal(w.cells[neighbor],19)
      }
    }
  }
})
test('Manual depth, plain water, shallow and coral persist through repaint, save, undo and redo',()=>{
  const w=generate(10,'blank'),h=editHistory()
  const choices={'1,0':7,'0,1':18,'-1,1':20}
  for(const [k,id] of Object.entries(choices))assert(paint(w,k,id))
  paint(w,'0,0',0)
  for(const k of ['-1,0','0,-1','1,-1'])assert.equal(w.cells[k],19)
  assert(paint(w,'-1,0',19))
  const before=JSON.stringify(w)
  erase(w,'0,0')
  const after=JSON.stringify(w)
  h.commit(before,after)
  assert.deepEqual(h.step(false,after),JSON.parse(before))
  const restored=h.step(true,before)
  assert.deepEqual(restored.cells,{...choices,'-1,0':19})
  paint(restored,'0,0',17)
  for(const [k,id] of Object.entries(choices))assert.equal(restored.cells[k],id)
  erase(restored,'0,1')
  assert.equal(restored.cells['0,1'],19)
  assert.equal(restored.autoWater['0,1'],7)
  assert.throws(()=>validate({...w,autoWater:{'0,1':1}}))
})
test('Shared shelves follow the last land neighbor and restore generated offshore depth',()=>{
  const w=generate(77,'blank')
  w.cells['1,0']=18
  w.autoWater={'1,0':18}
  paint(w,'0,0',0)
  paint(w,'2,0',2,'Land')
  assert.equal(w.cells['1,0'],19)
  erase(w,'0,0')
  assert.equal(w.cells['1,0'],19)
  erase(w,'2,0')
  assert.equal(w.cells['1,0'],18)
  assert.deepEqual(w.autoWater,{'1,0':18})
  delete w.autoWater
  paint(w,'0,0',0)
  assert.equal(w.cells['1,0'],18,'legacy stored depth must survive')
})
test('Changing land refreshes the whole automatic shelf in incremental and rebuilt meshes',()=>{
  const w=generate(71,'blank'),field=groundField()
  field.update(w)
  for(const id of [0,7]){
    if(id===7)erase(w,'0,0')
    else paint(w,'0,0',id)
    field.update(w,[[0,0]])
    const fresh=groundField()
    fresh.update(w)
    for(const name of Object.keys(field.fields))assert.deepEqual(field.fields[name],fresh.fields[name],name)
  }
})

test('Legacy imports fill only missing water and preserve all existing depths',()=>{
  const w=generate(8,'blank')
  w.cells={'0,0':0,'1,0':7,'-1,0':18,'0,1':20,'0,-1':19}
  const original={...w.cells}
  fillShelf(validate(w))
  assert.deepEqual(w.cells,{...original,'1,-1':19,'-1,1':19})
  assert.deepEqual(w.autoWater,{'1,-1':7,'-1,1':7})
})
