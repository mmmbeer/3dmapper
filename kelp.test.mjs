import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from './dist/lib/three.module.min.js'
import {generate,validate} from './dist/world.js'
import {editCell,paintCell,rerollFeature} from './dist/layers.js'
import {bedScenery,seafloorSites} from './dist/bed-scenery.js'
import {forms,kelpGeometry} from './dist/kelp.js'
import {skyTint} from './dist/sunlight.js'

const k='0,0'
function garden(seed,level=3,segment){
  const w=generate(seed,'blank')
  paintCell(w,k,editCell(w,k,53,false,'Features',segment,0,0,{53:level}))
  return w
}
const sites=(w,depth)=>seafloorSites(w,()=>depth,()=>false).get(k)

test('Kelp silhouettes have solid roots, bounded crowns and at most 128 triangles each',()=>{
  const triangles=new Set()
  for(const [i,form] of forms.entries()){
    const g=kelpGeometry(i),a=g.attributes.position
    assert(g.index.count<=128*3,form.name)
    triangles.add(g.index.count)
    g.computeBoundingBox()
    assert.equal(g.boundingBox.min.y,0)
    assert.equal(g.boundingBox.max.y,1)
    assert(g.attributes.color.array.every(n=>n>0&&Number.isFinite(n)))
    const v=Array.from({length:a.count},(_,j)=>new T.Vector3().fromBufferAttribute(a,j))
    assert(v.every(p=>Math.hypot(p.x,p.z)<=1.00001))
    for(let j=0;j<g.index.count;j+=3){
      const [x,y,z]=Array.from(g.index.array.slice(j,j+3),i=>v[i])
      assert(new T.Triangle(x,y,z).getArea()>1e-8,form.name)
    }
  }
  assert(triangles.size>=4)
})

test('Kelp groups survive saving and reroll independently of neighboring hexes',()=>{
  const w=garden(132)
  paintCell(w,'1,0',editCell(w,'1,0',53,false,'Features'))
  const sample=m=>seafloorSites(m,()=>.39,()=>false)
  const before=sample(w)
  assert.deepEqual(sample(validate(JSON.parse(JSON.stringify(w)))),before)
  rerollFeature(w,k,53)
  const after=sample(w)
  assert.notDeepEqual(after.get(k),before.get(k))
  assert.deepEqual(after.get('1,0'),before.get('1,0'))
})

test('Mixed stands include taller forms at depth while retaining gaps and lower plants',()=>{
  function share(d){
    let high=0,total=0,close=0
    const seen=new Set()
    for(let seed=1;seed<=32;seed++){
      const all=sites(garden(seed),d)
      for(const p of all){
        seen.add(p.form)
        assert(forms[p.form].palette.includes(p.color))
        assert(p.height<d-.04&&p.height>0)
        assert(p.aspect>0&&p.aspect<=1)
        if(forms[p.form].height>.9)high++
        if(all.some(q=>q!==p&&Math.hypot(q.x-p.x,q.z-p.z)<.19))close++
        total++
      }
    }
    assert.equal(seen.size,forms.length)
    assert(close/total>.65)
    return high/total
  }
  assert(share(.72)>share(.21)+.25)
  for(const index of [0,3,undefined])for(const d of [.21,.42,.72]){
    const sizes=[1,2,3].map(level=>sites(garden(74,level,index),d).length)
    assert(sizes[0]<sizes[1]&&sizes[1]<sizes[2])
  }
})

test('Animated stands share a single light-aware material and one draw per form',()=>{
  const scene=new T.Scene(),layer=bedScenery(scene)
  const w=garden(192)
  const patches=seafloorSites(w,()=>.39,()=>false)
  layer.refresh(patches)
  const forest=scene.getObjectByName('Kelp forest')
  assert.equal(forest.children.length,new Set(patches.get(k).map(p=>p.form)).size)
  const material=forest.children[0].material
  let count=0,disposed=0
  for(const mesh of forest.children){
    assert(mesh.isInstancedMesh&&mesh.layers.isEnabled(1))
    assert.equal(mesh.material,material)
    assert.equal(mesh.material.depthWrite,false)
    mesh.addEventListener('dispose',()=>disposed++)
    count+=mesh.count
  }
  assert.equal(count,patches.get(k).length)
  const shader={...T.ShaderLib.phong,uniforms:{}}
  material.onBeforeCompile(shader)
  layer.update(5)
  assert.equal(shader.uniforms.currentTime.value,5)
  assert.equal(shader.uniforms.skyTint,skyTint)
  const batches=forest.children.length
  layer.refresh(new Map())
  assert.equal(disposed,batches)
  assert(!scene.getObjectByName('Kelp forest'))
})
