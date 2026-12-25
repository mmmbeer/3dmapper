import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {generate,validate,center} from './dist/world.js'
import {editCell,paintCell,rerollFeature,landform} from './dist/layers.js'
import {bedNames,onWater,onLand} from './dist/bed-brushes.js'
import {groups} from './dist/biomes.js'
import {toolState} from './dist/tool-state.js'
import {toolOptions} from './dist/palette-options.js'
import {optionPanel} from './dist/brush-options.js'
import {seafloorSites} from './dist/bed-scenery.js'
import {unpackModels} from './dist/models.js'
import {reefColonies} from './dist/reef-sites.js'
import {setup} from './worker-fixture.mjs'
import {createStroke} from './dist/edit-stroke.js'
import {segmentAt} from './dist/segments.js'
const k='0,0'
function apply(w,id,remove=false,index,level=2){
  const e=editCell(w,k,id,remove,'Features',index,id===3?level:0,0,{[id]:level})
  assert(!e.reason,e.reason)
  assert(paintCell(w,k,e))
}

test('Feature badges match the actual brushes on suitable land and every water base',()=>{
  const m=Object.assign(toolState({}),{category:'Features'})
  const html=toolOptions(m,{})
  for(const id of groups.Features){
    const card=html.split('data-biome="'+id+'"')[1].split('</button>')[0]
    assert.equal(card.includes('class="dry"'),onLand(id))
    assert.equal(card.includes('class="wet"'),onWater(id))
    const w=generate(312,'blank')
    for(const base of [7,18,19,20,id===14?4:id===54?2:0]){
      w.cells[k]=base
      assert.equal(!editCell(w,k,id,false,'Features').reason,[0,2,4].includes(base)?onLand(id):onWater(id),id+' on '+base)
    }
  }
  assert(onWater(42)&&onLand(42))
  assert.match(html,/Kelp forest/)
  assert.match(optionPanel(53,m),/Sparse.*Medium.*Dense/s)
  for(const category of ['Land','Coast','Features']){
    m.category=category
    const page=toolOptions(m,{})
    assert.match(page,/>Water<\/button>/)
    assert.doesNotMatch(page,/climateOpen|>Coast</)
  }
  const file=readFileSync('dist/index.html','utf8')
  assert.match(file,/id="name"[^]*?id="mapSettings"[^]*?id="saved"/)
  assert.doesNotMatch(file,/id="files"[^]*?id="mapSettings"[^]*?id="restore"/)
})

test('Submerged features stack, persist through changing depth and erase independently',()=>{
  const w=generate(72,'blank')
  for(const id of Object.keys(bedNames).map(Number)){
    apply(w,id,false,3)
    rerollFeature(w,k,id,3)
    assert.deepEqual(validate(structuredClone(w)),w)
  }
  const before=structuredClone(w.features[k])
  for(const id of [19,18,20,7]){
    assert(paintCell(w,k,editCell(w,k,id,false,'Coast')))
    assert.equal(landform(w,k),id)
    assert.deepEqual(w.features[k],before)
  }
  for(const id of Object.keys(bedNames).map(Number))apply(w,id,true,3)
  assert(!w.features[k])
  apply(w,53)
  assert(paintCell(w,k,editCell(w,k,51,false,'Features')))
  assert(paintCell(w,k,editCell(w,k,51,true,'Features')))
  assert(w.features[k].bed.kelp)
  const bad=structuredClone(w)
  bad.features[k].bed.kelp[1]=7
  assert.throws(()=>validate(bad))
  assert(paintCell(w,k,editCell(w,k,0,false,'Land')))
  assert(!w.features[k])
  validate(w)
})

test('Water reeds follow density and segment erasure, including on the automatic shelf',()=>{
  const w=generate(113,'blank')
  const sites=()=>seafloorSites(w,()=>.04,()=>false).get(k)
  const sizes=[]
  for(const level of [1,2,3]){
    apply(w,42,false,2,level)
    sizes.push(sites().length)
    assert(sites().every(p=>p.name==='reeds'&&segmentAt(p.x,p.z)===2))
  }
  assert(sizes[0]<sizes[1]&&sizes[1]<sizes[2])
  assert.equal(seafloorSites(w,()=>0,()=>false).size,0)
  assert.equal(seafloorSites(w,()=>.25,()=>true).size,0)
  apply(w,42)
  const before=sites()
  apply(w,42,true,0)
  assert.deepEqual(sites(),before.filter(p=>segmentAt(p.x,p.z)!==0))
  rerollFeature(w,k,42)
  assert.notDeepEqual(sites(),before.filter(p=>segmentAt(p.x,p.z)!==0))
  assert.equal(w.autoWater[k],7)
  validate(JSON.parse(JSON.stringify(w)))
  apply(w,42,true)
  assert.equal(w.cells[k],undefined)
  assert.equal(w.features[k],undefined)
})

test('Reeds cross the waterline at every depth with or without the scenery pack',async t=>{
  const {land,run,sent}=setup(t),w=generate(172,'blank')
  await run(()=>land.rebuild(w))
  const mesh=()=>land.mesh.parent.getObjectByName('Reed bed')
  apply(w,42)
  assert(land.paintBed(w))
  assert(mesh().count>0)
  const pack=new URL('./dist/landscape.bin',import.meta.url)
  const models=existsSync(pack)?unpackModels(new Uint8Array(readFileSync(pack)).buffer):null
  if(models)await run(()=>land.setModels(models))
  for(const id of [7,18,19,20]){
    if(id!==7){
      assert(paintCell(w,k,editCell(w,k,id,false,'Coast')))
      await run(()=>land.rebuild(w))
    }
    const m=mesh()
    if(models)assert.equal(m.geometry,models.reeds)
    else assert.equal(m.geometry.type,'CylinderGeometry')
    assert(m.count>0)
    for(let i=0;i<m.count;i++){
      const a=m.instanceMatrix.array,j=i*16
      // The optional model starts at its base. Fallback stalks center on their origin.
      const base=a[j+13]-(models?0:a[j+5]*.5)
      assert(base<0&&base+a[j+5]>.08)
    }
    const drop=land.mesh.geometry.attributes.floorDrop.array.slice(),calls=sent.length
    apply(w,42,true)
    assert(land.paintBed(w))
    assert(!mesh())
    assert.deepEqual(land.mesh.geometry.attributes.floorDrop.array,drop)
    apply(w,42)
    assert(land.paintBed(w))
    assert.equal(sent.length,calls)
  }
})

test('Coral tracks curved shorelines and thins toward the abyss and the tideline',()=>{
  const w=generate(22,'blank')
  w.cells[k]=20
  const densities=[.063,.13,.25,.48,.65,.79].map(()=>0)
  const distance=(x,z)=>.55+z+.66*x*x
  let coastal=0,random=0,count=0,plain=0
  for(let seed=0;seed<60;seed++){
    w.seed=seed
    for(const [i,d] of [.063,.13,.25,.48,.65,.79].entries())
      densities[i]+=reefColonies(w,k,()=>d,()=>false).length
    for(const p of reefColonies(w,k,()=>.25,()=>false,distance)){
      coastal+=Math.abs(distance(p.x,p.z)-.56);count++
    }
    for(const p of reefColonies(w,k,()=>.25,()=>false)){
      random+=Math.abs(distance(p.x,p.z)-.56);plain++
    }
  }
  assert.equal(densities[0]+densities[5],0)
  assert(densities[1]<densities[2]&&densities[2]>densities[3]&&densities[3]>densities[4],String(densities))
  assert(coastal/count<.67*random/plain,JSON.stringify({coastal:coastal/count,plain:random/plain}))
})

test('Kelp respects density, segment masks, shallow clearance and harbor exclusions',()=>{
  const w=generate(113,'blank')
  const sizes=[]
  for(const level of [1,2,3]){
    apply(w,53,false,2,level)
    const sites=seafloorSites(w,()=>.33,()=>false).get(k)
    sizes.push(sites.length)
    for(const p of sites){
      assert.equal(segmentAt(p.x,p.z),2)
      assert(p.height>0&&p.height<p.bed-.035)
    }
  }
  assert(sizes[0]<sizes[1]&&sizes[1]<sizes[2])
  apply(w,53)
  const forest=()=>seafloorSites(w,()=>.33,()=>false).get(k)
  const original=forest()
  assert(seafloorSites(w,()=>.78,()=>false).get(k).length<original.length)
  apply(w,53,true,0)
  assert.deepEqual(forest(),original.filter(p=>segmentAt(p.x,p.z)!==0))
  assert.equal(seafloorSites(w,()=>.05,()=>false).size,0)
  assert.equal(seafloorSites(w,()=>.35,()=>true).size,0)
})

test('Underwater strokes change rendered relief and instances without raising land or rebuilding roads',async t=>{
  const {land,run,sent}=setup(t),map=generate(172,'blank')
  map.cells[k]=7
  await run(()=>land.rebuild(map))
  const session={map},mode=Object.assign(toolState(session),{category:'Features'})
  const store={snapshot:()=>JSON.stringify(map),commit(){}}
  globalThis.requestAnimationFrame=()=>1
  globalThis.cancelAnimationFrame=()=>{}
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame})
  const draw=createStroke(session,mode,{land,redraw(){}},{clear(){}},store,{style:{}})
  function stroke(id,remove=false){
    mode.biome=id;mode.removeFeature=remove
    session.drag={before:store.snapshot()}
    draw.stroke(center(0,0));draw.finish()
  }
  const calls=sent.length,attr=land.mesh.geometry.attributes
  const original=attr.floorDrop.array.slice(),base=attr.position.array.slice()
  for(const id of [2,3,35,36,37,38,39]){
    stroke(id)
    const change=[]
    attr.floorDrop.array.forEach((d,i)=>{if(d!==original[i])change.push(original[i]-d)})
    assert(change.length>4&&change.every(Number.isFinite),id+' relief')
    if(id===36||id===38)assert(Math.min(...change)<-.04)
    if(id!==36)assert(Math.max(...change)>.035)
    assert.deepEqual(attr.position.array,base)
    assert.equal(land.elevation(0,0),0)
    stroke(id,true)
    assert.deepEqual(attr.floorDrop.array,original)
  }
  for(const id of [3,48,49,53])stroke(id)
  const group=land.mesh.parent.getObjectByName('Seafloor features')
  assert.equal(group.children.length,3)
  for(const {name,x,z,height,bed} of land.reefHabitat.floor.get(k)){
    assert.equal(land.reefHabitat.depth(x,z),bed)
    assert(height<bed-.035,name)
  }
  assert.equal(sent.length,calls)
  const saved=validate(JSON.parse(store.snapshot())),floor=attr.floorDrop.array.slice()
  await run(()=>land.rebuild(saved))
  assert.deepEqual(attr.floorDrop.array,floor)
})

test('Seabed reuses the wave shoreline and a seamless mipmapped material across edits',async t=>{
  const {land,run}=setup(t),map=generate(318,'blank')
  map.cells[k]=16
  await run(()=>land.rebuild(map))
  const {mesh}=land
  const shore=mesh.geometry.attributes.bedCoast
  assert.equal(shore,mesh.parent.getObjectByName('Ocean and lake surfaces').geometry.attributes.shore)
  const stone=()=>shore.array.some((v,i)=>i%4===3&&v>16000)
  assert(stone())
  const T=await import('./dist/lib/three.module.min.js')
  function sample(){
    const shader={...T.ShaderLib.phong,uniforms:{}}
    mesh.material.onBeforeCompile(shader)
    return shader.uniforms.sediment.value
  }
  const tex=sample()
  assert.equal(tex.wrapS,T.RepeatWrapping)
  assert.equal(tex.wrapT,T.RepeatWrapping)
  assert(tex.generateMipmaps)
  const {data,width,height}=tex.image
  for(let c=0;c<4;c++){
    let seam=0,inside=0
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4+c
      const step=Math.abs(data[i]-data[i+(x===width-1?1-width:1)*4])
      if(x===width-1)seam+=step
      else inside+=step
    }
    assert(inside>0&&seam<inside*1.6/(width-1),'wrapped channel '+c)
  }
  map.cells[k]=31
  await run(()=>land.rebuild(map))
  assert(!stone())
  assert.equal(sample(),tex)
})

test('Sand follows raised drifts and fades on their flanks without leaving a footprint after erasure',async t=>{
  const {land,run}=setup(t),map=generate(150,'blank')
  map.cells[k]=19
  await run(()=>land.rebuild(map))
  const {floorSand,floorDrop}=land.mesh.geometry.attributes
  const baseline=floorDrop.array.slice()
  apply(map,39)
  assert(land.paintBed(map))
  let crests=0,flanks=0
  floorSand.array.forEach((sand,i)=>{
    const rise=baseline[i]-floorDrop.array[i]
    if(sand>.35){assert(rise>.004);crests++}
    if(sand>0&&sand<.1)flanks++
    if(rise<.0001)assert(sand<.1)
  })
  assert(crests&&flanks)
  apply(map,39,true)
  assert(land.paintBed(map))
  assert(!floorSand.array.some(Boolean))
  assert.deepEqual(floorDrop.array,baseline)
})
