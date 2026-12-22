import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from './dist/lib/three.module.min.js'
import {brush,generate,grids,gridCount,inGrid,key,setGrid,validate} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {groundChange} from './dist/history-change.js'
import {outputSize,sizeError,exportView} from './dist/export-view.js'
import {hexLines} from './dist/print-scale.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution as n} from './dist/heightfield.js'

test('Grid presets bound painting, shelf, file loads and printed edges, preserving the standard grid',()=>{
  assert.equal(gridCount('standard'),1415)
  assert.deepEqual(generate(2,'island','standard'),generate(2,'island'))
  const lines=w=>hexLines((x,z)=>({x:x+32,y:z+32,visible:true}),64,64,w)
  for(const gridSize of Object.keys(grids)){
    const w=generate(79,'blank',gridSize)
    const cells=brush(0,0,50,w)
    assert.equal(cells.length,gridCount(gridSize))
    assert(cells.length<=1415)
    const widths=cells.map(([q,r])=>brush(q,r,1,w).length-1)
    assert.equal(lines(w).length,6*cells.length-widths.reduce((a,b)=>a+b)/2)
    for(const [i,[q,r]] of cells.entries())if(widths[i]<6){
      const k=key(q,r)
      paintCell(w,k,editCell(w,k,3,false,'Land'))
    }
    validate(w)
    for(const kind of ['island','archipelago']){
      const sample=generate(135,kind,gridSize)
      assert.deepEqual(validate(JSON.parse(JSON.stringify(sample))),sample)
    }
  }
  const w=generate(78,'blank','pocket')
  assert(editCell(w,'8,0',3,false,'Land').reason)
  assert.throws(()=>validate({...w,cells:{'8,0':3}}))
  for(const gridSize of ['huge','__proto__',null,[]])assert.throws(()=>validate({...w,gridSize}))
})

test('Shrinking is non-destructive and expanding unlocks real brush locations',()=>{
  const w=generate(3,'blank')
  w.cells['10,0']=3
  const original=structuredClone(w)
  assert(!setGrid(w,'pocket'))
  assert.deepEqual(w,original)
  assert(setGrid(w,'medium'))
  assert.equal(groundChange(original,w).layer,'world')
  assert(!inGrid(w,16,0))
  assert(setGrid(w,'standard'))
  assert(inGrid(w,16,0))
  assert.equal(w.cells['10,0'],3)
  for(const item of [{paths:[{points:[[9,0]]}]},{villages:[[9,0]]},{labels:[{x:9,z:0}]},{rural:[[9,0,'Farm']]},{moves:{'w:1':[9,0]}}]){
    assert(!setGrid({...generate(3,'blank'),...item},'pocket'))
  }
})

test('Export sizes are bounded before allocating a canvas',()=>{
  for(const [w,h] of [[1,1],[2000,800],[99999,99999],[8000,300],[375,840]]){
    for(const mode of [true,false])assert.equal(sizeError(...outputSize(w,h,mode)),'')
  }
  assert.equal(sizeError(4096,2400),'')
  for(const [w,h] of [[0,480],[NaN,2000],[1920,480.5],[4200,3200],[4096,4096],[3600,256]])assert(sizeError(w,h))
})

test('Export framing includes distant shores at any bearing, protects the editor camera and handles empty maps',()=>{
  const world=generate(15,'blank')
  Object.assign(world.cells,{'15,0':3,'-14,0':0,'0,17':3,'1,-18':0})
  const field=groundField()
  field.update(world)
  const land={cartography:()=>({fields:field.fields,n})}
  const cam=new PerspectiveCamera(32,1.5,.2,350)
  cam.setViewOffset(1200,800,-100,-14,1200,800)
  cam.position.set(15,7,24)
  cam.lookAt(1,0,-2)
  cam.updateMatrixWorld()
  const before=cam.toJSON()
  const current=exportView({cam,land},world,{width:1200,height:800})
  assert.deepEqual(current.cam.projectionMatrix,cam.projectionMatrix)
  for(const topDown of [false,true])for(const [width,height] of [[2500,800],[800,2500],[1600,1600]]){
    const result=exportView({cam,land},world,{width,height,topDown,fit:true})
    if(topDown)assert(result.cam.getWorldDirection(new Vector3()).y<-.999999)
    const p=new Vector3()
    field.base.forEach((h,k)=>{
      if(h<=0)return
      for(const y of [0,h]){
        p.set(k%(n+1)*64/n-32,y,Math.floor(k/(n+1))*64/n-32).project(result.cam)
        assert(Math.abs(p.x)<.9&&Math.abs(p.y)<.9&&Math.abs(p.z)<1)
      }
    })
  }
  assert.deepEqual(cam.toJSON(),before)
  field.base.fill(0)
  const empty=exportView({cam,land},world,{width:960,height:540,topDown:true,fit:true})
  assert(empty.cam.position.toArray().every(Number.isFinite))
})
