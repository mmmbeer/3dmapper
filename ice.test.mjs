import test from 'node:test'
import assert from 'node:assert/strict'
import {groups,brushNames,iceId,isWater,siteFloor} from './dist/biomes.js'
import {brush,key,generate,validate} from './dist/world.js'
import {editCell,paintCell,rerollFeature} from './dist/layers.js'
import {icebergs,bergCounts,bergKinds} from './dist/icebergs.js'
import {roadNetwork,roadPlanner} from './dist/roads.js'
import {tilesAlong} from './dist/paving.js'
import {placement} from './dist/placement.js'
import {sampleGrid} from './dist/generation-core.js'
import {resolution} from './dist/heightfield.js'
import {groundField} from './dist/mesh-generation.js'
import {setup} from './worker-fixture.mjs'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {regionalMap} from './dist/regional-map.js'
import {illustrate,pigments} from './dist/engraving.js'
import {inkColors} from './dist/black-ink.js'

const cell='0,0'
function paint(w,k,id,category,opts,remove=false){
  const edit=editCell(w,k,id,remove,category,undefined,0,0,{51:opts})
  assert(paintCell(w,k,edit),edit.reason)
}
test('Snow stays at plain elevation across scales until a hill or peak is painted',()=>{
  const g=groundField(),w=generate(42,'blank')
  for(const c of brush(0,0,3))w.cells[key(...c)]=5
  for(const miles of [1,60,120,500]){
    w.hexMiles=miles
    g.update(w)
    assert(Math.max(...g.base)<.53)
    for(const id of [2,3]){
      paint(w,cell,id,'Features')
      g.update(w,[[0,0]])
      const high=Math.max(...g.base),k=g.base.indexOf(high)
      assert(high>.54)
      assert(g.dryColors[k*3+2]>.78&&g.dryColors[k*3]>.57)
      paint(w,cell,id,'Features',undefined,true)
      g.update(w,[[0,0]])
      assert(Math.max(...g.base)<.53)
    }
  }
})
test('Iceberg shapes, quantities and clearance survive a round trip',()=>{
  for(const kind of bergKinds.keys())for(const count of bergCounts){
    const w=generate(163,'blank')
    w.cells[cell]=18
    paint(w,cell,51,'Coast',{kind,count})
    const list=icebergs(w,()=>0)
    assert.equal(list.length,count)
    if(kind)assert(list.every(b=>b.shape===kind))
    else assert.equal(new Set(list.map(b=>b.shape)).size,Math.min(4,count))
    for(const [i,b] of list.entries()){
      assert(Math.hypot(b.x,b.z)+b.size<=.84)
      for(const a of list.slice(0,i))assert(Math.hypot(a.x-b.x,a.z-b.z)>a.size+b.size)
    }
    assert.deepEqual(icebergs(w,()=>1),[])
    assert.deepEqual(icebergs(validate(JSON.parse(JSON.stringify(w))),()=>0),list)
    rerollFeature(w,cell,51)
    assert.notDeepEqual(icebergs(w,()=>0),list)
    paint(w,cell,51,'Features',undefined,true)
    assert.equal(w.cells[cell],18)
    assert(!w.features[cell])
  }
})
test('Icebergs follow the shelf and stay off land. Erase restores implicit water.',()=>{
  const w=generate(13,'blank')
  paint(w,cell,51,'Features')
  assert.equal(w.cells[cell],7)
  paint(w,'1,0',5,'Land')
  assert.equal(w.cells[cell],19)
  assert.equal(w.features[cell].icebergs.count,3)
  assert(editCell(w,'1,0',51).reason)
  paint(w,'1,0',7,'Erase')
  assert.equal(w.cells[cell],7)
  validate(w)
  paint(w,cell,7,'Erase')
  assert(!w.features[cell]&&!Object.hasOwn(w.cells,cell))
  paint(w,cell,51,'Coast')
  rerollFeature(w,cell,51)
  paint(w,cell,30,'Land')
  validate(w)
  assert(!w.features[cell])
  for(const icebergs of [{kind:2,count:99},{kind:14,count:1},{kind:0,count:-1}]){
    assert.throws(()=>validate({...w,cells:{[cell]:7},features:{[cell]:{icebergs}}}))
  }
})
test('Worker and both export styles distinguish flat snow, snowy relief, glaciers and floating ice',async t=>{
  const {land,run}=setup(t),cam=new PerspectiveCamera(32,1.6,.2,350),w=generate(42,'blank')
  cam.position.set(0,10,10);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const plate=()=>regionalMap(w,{land,cam,W:1200,H:750})
  for(const p of brush(0,0,1))w.cells[key(...p)]=5
  await run(()=>land.rebuild(w))
  const bare=plate()
  assert(bare.marks.some(m=>m.type==='snowdrift'))
  assert(!bare.marks.some(m=>['hill','peak','ice','glacier'].includes(m.type)))
  paint(w,cell,30,'Land')
  paint(w,'-1,0',2,'Features')
  paint(w,'1,0',3,'Features')
  paint(w,'-2,1',iceId,'Coast')
  paint(w,'0,2',51,'Coast',{kind:1,count:3})
  await run(()=>land.rebuild(w))
  const m=plate()
  assert(m.wash.some(p=>p.shade==='glacier'))
  assert(m.marks.some(p=>p.type==='glacier'))
  assert.equal(m.marks.filter(p=>p.type==='seaIce').length,1)
  assert(m.marks.some(p=>p.type==='hill'&&p.snow))
  assert(m.marks.some(p=>p.type==='peak'&&p.snow))
  assert.equal(m.marks.filter(p=>p.type==='iceberg'&&p.shape===1).length,3)
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  ctx.createLinearGradient=ctx.createRadialGradient=()=>({addColorStop(){}})
  ctx.createImageData=(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
  illustrate(canvas,m,pigments,{frame:false})
  illustrate(canvas,m,inkColors,{style:'ink',frame:false})
})

test('Ice uses the ocean clock, depth and exposure without rewriting instance transforms',async t=>{
  const {land,run}=setup(t),world=generate(35,'blank')
  for(let i=0;i<4;i++)paint(world,(i-2)+',0',51,'Coast',{kind:i+1,count:3})
  await run(()=>land.rebuild(world))
  const scene=land.mesh.parent
  const water=scene.getObjectByName('Ocean and lake surfaces')
  const meshes=()=>{
    const list=[]
    scene.traverse(m=>{if(m.name==='Floating ice'||m.name==='Submerged ice')list.push(m)})
    return list
  }
  const list=meshes()
  assert.equal(list.length,8)
  const before=list.map(m=>m.instanceMatrix.array.slice())
  land.motion.update(7.35)
  for(const [i,m] of list.entries()){
    assert.equal(m.count,3)
    assert(m.layers.isEnabled(1)&&!m.layers.isEnabled(0))
    assert(m.material.transparent&&!m.material.depthWrite&&m.material.depthTest)
    assert.equal(m.material.uniforms.seconds,water.material.uniforms.seconds)
    assert.equal(m.material.uniforms.ripples,water.material.uniforms.ripples)
    assert.equal(m.material.uniforms.seconds.value,7.35)
    assert.deepEqual(m.instanceMatrix.array,before[i])
    const {localSea,localShore,position}=m.geometry.attributes
    assert(localSea.getW(0)>.2&&localSea.getX(0)>.95)
    assert.equal(localShore.getW(0),1)
    const {start,count}=m.geometry.drawRange,under=m.name==='Submerged ice'
    assert(under?m.renderOrder<water.renderOrder:m.renderOrder>water.renderOrder)
    const ys=Array.from({length:count},(_,j)=>position.getY(start+j))
    assert(under?Math.max(...ys)===0&&Math.min(...ys)<-.5:Math.min(...ys)===0&&Math.max(...ys)>.8)
  }
  const first=list[0].geometry.attributes.localSea
  const offshore=first.getW(0),matrix=list[0].instanceMatrix.array
  paint(world,'-2,0',19,'Coast')
  assert(land.paintDepth(world,[[-2,0]]))
  assert(first.getW(0)<offshore-.10)
  assert(Math.abs(first.getW(0)-land.reefHabitat.depth(matrix[12],matrix[14]))<1e-5)
  for(let i=0;i<4;i++)paint(world,(i-2)+',0',51,'Coast',undefined,true)
  await run(()=>land.rebuild(world))
  assert.equal(meshes().length,0)
})

test('Coast Ice replaces floating ice, saves as solid ground and erases back to open water',()=>{
  const w=generate(705,'blank')
  assert(groups.Coast.includes(iceId)&&!groups.Features.includes(iceId))
  assert.equal(brushNames[iceId],'Ice')
  assert(!isWater(iceId))
  paint(w,cell,51,'Coast')
  paint(w,cell,iceId,'Coast')
  assert(!w.features[cell])
  assert.equal(w.cells['1,0'],19)
  for(const id of [1,22,41,51])assert(editCell(w,cell,id,false,'Features').reason)
  const loaded=validate(JSON.parse(JSON.stringify(w)))
  assert.equal(loaded.cells[cell],iceId)
  paint(loaded,cell,7,'Erase')
  assert.deepEqual(loaded.cells,{})
  paint(w,cell,18,'Coast')
  paint(w,cell,51,'Coast')
  assert.equal(w.cells[cell],18)
  validate(w)
})

test('Sea ice stays low, unbroken and frozen across joins and incremental coast edits',()=>{
  const g=groundField(),w=generate(42,'blank'),mid=(g.base.length-1)/2
  paint(w,cell,iceId,'Coast')
  g.update(w)
  assert(Math.max(...g.base)<siteFloor)
  assert(g.base[mid]>.05&&g.depthBelow[mid]<0)
  assert.equal(g.frost[mid],255)
  assert.equal(g.glacial[mid],255)
  assert.equal(g.treeCover[mid],0)
  for(const [k,id] of [['-1,0',30],['1,0',iceId],['2,0',5]]){
    paint(w,k,id,id===iceId?'Coast':'Land')
    g.update(w,[k.split(',').map(Number)])
  }
  for(let k=mid;k<=mid+9;k++){
    assert(g.base[k]>.05&&g.base[k]<siteFloor)
    assert(g.dryColors[3*k+2]>g.dryColors[3*k])
  }
  const clean=groundField()
  clean.update(w)
  assert.deepEqual(g.base,clean.base)
  assert.deepEqual(g.glacial,clean.glacial)
  paint(w,cell,7,'Coast')
  g.update(w,[[0,0]])
  assert(g.depthBelow[mid]>0&&g.base[mid]===0)
  assert(g.base[mid+9]>.05)
})

test('An ice crossing carries snow-covered roads until a water channel reopens',()=>{
  const w=generate(42,'blank'),g=groundField()
  for(let i=-2;i<=2;i++)w.cells[i+',0']=Math.abs(i)===2?5:iceId
  g.update(w)
  const field={getY:k=>g.base[k]}
  const elevation=(x,z)=>sampleGrid(x,z,field,resolution),onRiver=()=>false
  const cross=()=>roadPlanner(w,elevation).route([-3,0],[3,0],'stone')
  const points=cross()
  assert(points)
  const road=roadNetwork([{kind:'stone',type:'Road',width:.25,linear:true,points}]).strokes[0]
  const paving=tilesAlong(road,w,elevation,onRiver,[])
  assert(paving.length&&paving.every(t=>t.kind==='snow'))
  assert(placement(w,{elevation,onRiver},[0,0],'Village',false).reason)
  paint(w,cell,7,'Coast')
  g.update(w,[[0,0]])
  assert.equal(cross(),null)
})

test('Generated islands inherit snow or ice across shore edits and both map styles',async t=>{
  const {land,run}=setup(t),cam=new PerspectiveCamera(32,1.6,.2,350)
  cam.position.set(1,6,6);cam.lookAt(1,0,-.5);cam.updateMatrixWorld()
  const w=generate(123,'blank')
  w.cells={'0,0':0,'-1,0':0,'-2,0':0}
  await run(()=>land.rebuild(w))
  const tips=()=>land.cartography().islets.filter(part=>part.source===cell)
  const original=tips()
  assert.equal(original.length,2)
  const colors=()=>land.cartography().fields.dryColors.slice()
  const before=colors()
  for(const [id,backing,cap] of [[5,0,'snow'],[iceId,0,'ice'],[30,2,'ice'],[5,2,'snow'],[10,2,'snow'],[0,0,undefined]]){
    w.cells[cell]=id;w.cells['-1,0']=backing
    await run(()=>land.rebuild(w,[[0,0],[-1,0]]))
    const parts=tips(),{fields,n}=land.cartography()
    assert.deepEqual(parts.map(p=>[p.x,p.z]),original.map(p=>[p.x,p.z]))
    assert(parts.every(p=>p.cap===cap&&p.rocky===!!backing))
    if(!cap)continue
    const m=regionalMap(w,{land,cam,W:1200,H:750})
    for(const {x,z,radius,width} of parts){
      const i=Math.round(n*(x/64+.5)),j=Math.round(n*(z/64+.5))
      let count=0
      for(let a=i-3;a<=i+3;a++)for(let b=j-3;b<=j+3;b++){
        const k=b*(n+1)+a
        if(!fields.base[k]||Math.hypot((a/n-.5)*64-x,(b/n-.5)*64-z)>radius*1.1)continue
        const [r,g,blue]=fields.dryColors.subarray(3*k,3*k+3)
        assert(blue>g&&g>r)
        assert.equal(fields.frost[k],255)
        assert.equal(fields.snowfield[k],cap==='snow'?255:0)
        assert.equal(fields.glacial[k],cap==='ice'?255:0)
        count++
      }
      assert(count>=3)
      const mark=m.marks.find(p=>p.type===(cap==='snow'?'snowdrift':'seaIce')&&Math.abs(p.size-p.scale*width)<.001)
      assert(mark)
      assert(m.wash.some(p=>p.x===mark.x&&p.y===mark.y&&p.shade===(cap==='snow'?'snow':'glacier')))
    }
  }
  assert.deepEqual(colors(),before)
})
