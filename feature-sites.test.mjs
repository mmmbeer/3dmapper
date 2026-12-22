import test from 'node:test'
import assert from 'node:assert/strict'
import {landBrushes} from './dist/biomes.js'
import {editCell,paintCell,rerollFeature} from './dist/layers.js'
import {brush,center,generate,key,validate} from './dist/world.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution} from './dist/heightfield.js'
import {segmentAt,anchors} from './dist/segments.js'
import {landscapeScenery} from './dist/landscape-scenery.js'
import {reliefBrushes} from './dist/landscape-terrain.js'
import {onCrater} from './dist/feature-clearance.js'

function apply(map,k,id,category='Features',index,level=2){
  const edit=editCell(map,k,id,false,category,index,0,0,{[id]:level})
  assert(!edit.reason,edit.reason)
  paintCell(map,k,edit)
}

test('A pond covers a complete, level triangle on every soil, size and segment before and after rerolling',()=>{
  const w=generate(487,'blank'),g=groundField(),n=resolution,s=n+1,step=64/n
  const cells=landBrushes.map((id,i)=>{
    const r=Math.floor(i/7)*5-7,q=4*(i%7-3)-Math.floor(r/2),k=key(q,r)
    for(const c of brush(q,r,2))w.cells[key(...c)]=0
    apply(w,k,id,'Land')
    return {k,q,r,id}
  })
  g.update(w)
  for(const level of [1,2,3])for(const index of [undefined,0,1,2,3,4,5,6]){
    for(const {k} of cells)apply(w,k,40,'Features',index,level)
    for(const reroll of [false,true]){
      if(reroll)for(const {k} of cells)rerollFeature(w,k,40,index)
      g.update(w,cells.map(c=>[c.q,c.r]))
      for(const {k,id,q,r} of cells){
        const [x,z]=center(q,r),[a,b]=anchors[index??0]
        const wet=new Set()
        for(let i=Math.round(x/step)-5;i<=Math.round(x/step)+5;i++)
        for(let j=Math.round(z/step)-5;j<=Math.round(z/step)+5;j++){
          const t=(j+n/2)*s+i+n/2
          if(!g.pond[t])continue
          if(index!==undefined)assert.equal(segmentAt(i*step-x,j*step-z),index)
          assert(g.depthBelow[t]>.02)
          wet.add(t)
        }
        const levelFace=[...wet].some(t=>[-1,1].some(d=>wet.has(t+d)&&wet.has(t+s*d)&&
          g.base[t]===g.base[t+d]&&g.base[t]===g.base[t+s*d]))
        assert(levelFace,JSON.stringify({id,index,level,reroll,x:x+a,z:z+b}))
        if(reroll)assert(paintCell(w,k,editCell(w,k,40,true,'Features',index)))
      }
    }
  }
})

test('An unsuitable layer survives repaint and reload without wet soil or stray meshes',()=>{
  const w=generate(72,'blank'),k='0,0'
  apply(w,k,0,'Land')
  apply(w,k,41)
  apply(w,k,48)
  rerollFeature(w,k,41)
  const before=structuredClone(w.features[k])
  for(const base of [5,30,32]){
    apply(w,k,base,'Land')
    const saved=validate(JSON.parse(JSON.stringify(w)))
    assert.deepEqual(saved.features[k],before)
    assert.deepEqual(reliefBrushes(saved.features[k],0,0,72,base,.2).map(p=>p.name),['boulders'])
    const parts=[]
    landscapeScenery(saved.features[k].landscape,saved,k,0,0,()=>.3,()=>true,true,(...args)=>parts.push(args),1)
    assert(parts.length&&parts.every(([name])=>['boulder','rockpile','cluster'].includes(name)))
    for(let i=0;i<7;i++)assert(editCell(saved,k,41,false,'Features',i).reason)
    assert(paintCell(saved,k,editCell(saved,k,41,true,'Features')))
    assert(!saved.features[k].variations)
    validate(saved)
  }
  apply(w,k,12,'Land')
  assert(editCell(w,k,41).same)
  assert.deepEqual(w.features[k],before)
})

test('New water and craters respect existing roads and towns without blocking the opposite segment',()=>{
  const w=generate(19,'blank'),k='0,0'
  apply(w,k,4,'Land')
  for(const packed of [true,false]){
    w.paths=packed?[{type:'Road',kind:'trail',width:.15,points:[[0,-3],[0,3]]}]:[]
    w.villages=packed?[]:[[0,0,'Village',false]]
    for(const id of [40,14,22]){
      assert(editCell(w,k,id).reason)
      if(id!==22)assert(!editCell(w,k,id,false,'Features',1,0,0,{40:1}).reason)
    }
    assert(!onCrater(w,0,0))
  }
})
