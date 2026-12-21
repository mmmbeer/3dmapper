import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,center,brush,hex,key,validate} from './dist/world.js'
import {paintCell,editCell} from './dist/layers.js'
import {segmentAt,localSegment,patchStrength,anchors} from './dist/segments.js'
import {habitat,plantAt,orchardGround} from './dist/habitat.js'
import {vegetation} from './dist/vegetation.js'
import {coverSamplers,dryGround,frozenGround} from './dist/climate.js'
import {sampleGrid} from './dist/generation-core.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution} from './dist/heightfield.js'
import {planPlaces} from './dist/settlements.js'
import {roadNetwork} from './dist/roads.js'

const flat=()=>.38,clear=()=>false
const trees=new Set(['oak','fir','pine','palm','canopy','snow','willow'])
const k='0,0'
function plain(id){
  const w=generate(69,'blank')
  for(const p of brush(0,0,3))w.cells[key(...p)]=id
  return w
}
function paint(w,id,index,remove=false){
  paintCell(w,k,editCell(w,k,id,remove,id===1||id===14?'Features':'Land',index))
}
function collect(w,extra={}){
  const parts=[]
  vegetation({w,height:flat,trail:clear,reserved:clear,allowed:()=>true,wetAt:()=>0,
    models:true,network:{nearest:clear},channels:[],...extra,
    place:(name,tint,x,y,z,width,height)=>parts.push({name,x,z,width,height,k:key(...hex(x,z))})})
  return parts
}
function mesh(field){
  const sample=data=>(x,z)=>sampleGrid(x,z,{getY:i=>data[i]},resolution)
  return {height:sample(field.base),cover:coverSamplers(field,sample)}
}
test('Repainting a forest updates trunks and soil, survives reload and reverses without drift',()=>{
  const w=plain(0),field=groundField()
  w.climate={equator:0,width:3}
  paint(w,1)
  field.update(w)
  const original=field.dryColors.slice(),read=mesh(field)
  const local=()=>collect(w,read).filter(t=>t.k===k)
  const before=local()
  assert(before.some(t=>t.name==='canopy'))
  paint(w,4)
  field.update(w,[[0,0]])
  const dry=local()
  assert(dry.some(t=>t.name==='thorn'))
  assert(!dry.some(t=>trees.has(t.name)))
  const middle=(160*321+160)*3
  assert(field.dryColors[middle]>field.dryColors[middle+1])
  const fresh=groundField(),copy=validate(structuredClone(w))
  fresh.update(copy)
  for(const name of Object.keys(field.fields))assert.deepEqual(field.fields[name],fresh.fields[name],name)
  assert.deepEqual(collect(copy,mesh(fresh)).filter(t=>t.k===k),dry)
  paint(w,0)
  field.update(w,[[0,0]])
  assert.deepEqual(field.dryColors,original)
  assert.deepEqual(local(),before)
})
test('Generated maps obey the ground at the trunk, even at wet, snowy and desert boundaries',()=>{
  const field=groundField()
  let desert=0,snow=0,other=0
  for(const [seed,mode] of [[931,'example'],[90,'island'],[202,'archipelago']]){
    const w=generate(seed,mode)
    w.climate={north:4,equator:1,width:4}
    const coast=field.update(w).coast,read=mesh(field)
    for(const {name,k,x,z} of collect(w,{...read,coast})){
      const id=w.cells[k]
      if(dryGround(id)){
        desert++
        if(trees.has(name)){
          assert.equal(name,'palm')
          assert(w.features?.[k]?.oasis)
        }
      }else if(frozenGround(id)&&trees.has(name)){
        snow++
        assert.equal(name,'snow')
      }else if(trees.has(name))other++
      if(trees.has(name))assert(read.height(x,z)<2.2)
    }
  }
  assert(desert>0&&snow>0&&other>0)
})
test('All seven painted segments grow species suited to the underlying soil',()=>{
  for(const [id,expected] of [[4,'thorn'],[5,'snow'],[21,'canopy'],[6,'willow']]){
    for(let i=0;i<7;i++){
      const w=plain(id)
      paint(w,1,i)
      const parts=collect(w).filter(p=>p.k===k&&localSegment(k,p.x,p.z)===i)
      assert(parts.some(t=>t.name===expected),id+' segment '+i)
      assert(parts.every(t=>!trees.has(t.name)||t.name===expected))
      if(id===4)assert(!collect(w,{models:false}).some(p=>p.name==='pine'||p.name==='rock'))
    }
  }
  for(let i=0;i<7;i++)assert.equal(patchStrength(1<<i,i,...anchors[i]),1)
  assert(patchStrength(2,1,.34,0)<.1)
  assert.equal(patchStrength(3,1,.34,0),1)
})
test('Oases and wet banks support palms while clearing a patch and cooling the climate suppress them',()=>{
  const w=plain(4)
  paint(w,14,0)
  const palms=()=>collect(w).filter(t=>t.name==='palm')
  assert(palms().length>0)
  paint(w,14,0,true)
  assert.equal(palms().length,0)
  paint(w,1)
  const bank=habitat(w,undefined,()=>.8)
  assert.equal(plantAt(bank(0,.3,0),.1,.7),'palm')
  paint(w,1,0,true)
  assert.equal(bank(0,.3,0),undefined)
  paint(w,14)
  assert(palms().length>0)
  w.climate={north:1}
  for(const {name} of collect(w,{height:()=>2.3}))assert(!trees.has(name))
  assert(!habitat(w,undefined,()=>1)(0,.4,-3)?.palms)
})
test('A continuous transition thins woods toward sand and replaces oak with conifers near snow',()=>{
  const w=plain(0)
  paint(w,1)
  function choices(dry,frost,y=.4){
    const site=habitat(w,{trees:()=>1,rain:()=>0,dry:()=>dry,frost:()=>frost},()=>0)(0,y,0,'stand')
    return Array.from({length:100},(_,i)=>plantAt(site,i/100,(i*37%100)/100)).filter(Boolean)
  }
  const count=d=>choices(d,0).filter(s=>s!=='scrub').length
  assert(count(0)>count(.2)&&count(.2)>count(.39)&&count(.39)>count(.49))
  assert(choices(0,0).includes('oak'))
  assert(choices(0,.5).every(s=>s==='conifer'||s==='tundra'))
  assert(choices(0,0,1.55).every(s=>s==='conifer'))
  assert.deepEqual(choices(0,0,2.3),[])
})
test('Orchard brushes and regions refuse sand and frozen soil, including after repainting',()=>{
  const loop=[[-1,-1],[1,-1],[1,1],[-1,1]]
  for(const id of [4,5,9,10,12,14]){
    const w=plain(id)
    assert(!orchardGround(w,center(0,0)))
    for(const item of [[0,0,'Orchard'],[-1,-1,'Orchard',loop]]){
      w.rural=[item]
      const plan=planPlaces(w,roadNetwork([]),flat,clear,clear)
      assert(!plan.fields.some(f=>f.trees.length))
    }
  }
})

test('A single flat forest fills every segment with small overlapping crowns',()=>{
  const w=plain(0),field=groundField()
  paint(w,1)
  field.update(w)
  const read=mesh(field)
  for(let i=0;i<10;i++){
    w.seed=91+i
    field.update(w)
    const local=collect(w,read).filter(t=>t.k===k&&trees.has(t.name))
    assert(local.length>=75)
    assert(local.every(t=>t.height<.49&&t.width<.33))
    const count=Array(7).fill(0)
    for(const t of local)count[localSegment(k,t.x,t.z)]++
    assert(Math.min(...count)>=7)
    // Approximate canopy from the crown diameters. Counting alone would
    // miss a forest that bunched up on just one side of a slope.
    let total=0,covered=0
    for(let x=-.85;x<.87;x+=.05)for(let z=-1;z<=1;z+=.05){
      if(key(...hex(x,z))!==k)continue
      total++
      if(local.some(t=>(x-t.x)**2+(z-t.z)**2<(t.width/2)**2))covered++
    }
    assert(covered/total>.79)
  }
})
test('Clearing a path or a segment leaves all surviving forest trees in place',()=>{
  const w=plain(0)
  paint(w,1)
  const get=extra=>collect(w,extra).filter(t=>t.k===k&&trees.has(t.name))
  const before=get()
  const allowed=(x,z)=>Math.abs(x-.33*z)>.15
  const cut=get({allowed})
  assert(cut.length<before.length&&cut.length>55)
  assert.deepEqual(cut,before.filter(t=>allowed(t.x,t.z)))
  paint(w,1,2,true)
  assert.deepEqual(get(),before.filter(t=>localSegment(k,t.x,t.z)!==2))
  paint(w,1,2)
  assert.deepEqual(get(),before)
})
test('Generated and legacy forests use the same dense placement as painted trees',()=>{
  const w=plain(0)
  paint(w,1)
  const local=()=>collect(w).filter(t=>trees.has(t.name)&&t.k===k)
  const painted=local()
  delete w.features[k]
  w.cells[k]=1
  assert.deepEqual(local(),painted)
  w.cells[k]=10
  const snow=local()
  assert(snow.length>55&&snow.every(t=>t.name==='snow'))
  w.cells[k]=11
  const tropical=local()
  assert(tropical.length>80&&tropical.every(t=>t.name==='canopy'))
})

test('Forest fringes cross the grid in clusters and neighboring stands share one canopy',()=>{
  const w=plain(0)
  paint(w,1)
  const trunks=()=>collect(w).filter(t=>trees.has(t.name))
  let shared=0,inner=0,outer=0,asymmetric=0
  for(let seed=71;seed<83;seed++){
    w.seed=seed
    const single=trunks()
    const fringe=single.filter(t=>t.k!==k)
    const sides=Array(6).fill(0)
    for(const t of fringe){
      assert(Math.hypot(t.x,t.z)<1.8)
      sides[segmentAt(t.x,t.z)-1]++
    }
    if(Math.max(...sides)-Math.min(...sides)>=4)asymmetric++
    outer+=fringe.length
    inner+=single.length-fringe.length
    w.features['1,0']={forest:true}
    const joined=trunks()
    const seam=joined.filter(t=>Math.abs(t.x-Math.sqrt(3)/2)<.12&&Math.abs(t.z)<.45)
    shared+=seam.length
    assert.equal(new Set(joined.map(t=>t.x+','+t.z)).size,joined.length)
    delete w.features['1,0']
    assert.deepEqual(trunks(),single)
  }
  assert(asymmetric>=8&&outer>12*10&&outer<inner*.6)
  assert(shared>12*5&&shared<12*12)
})
test('Clearing outer segments withdraws their fringe on adjacent grass',()=>{
  const w=plain(0)
  paint(w,1)
  const fringe=()=>collect(w).filter(t=>trees.has(t.name)&&t.k!==k)
  const original=fringe()
  assert(original.length>0)
  for(let i=1;i<=6;i++)paint(w,1,i,true)
  assert.deepEqual(fringe(),[])
  for(let i=1;i<=6;i++)paint(w,1,i)
  assert.deepEqual(fringe(),original)
})
test('A peak on a neighboring segment thins the exposed side of a forest across the face',()=>{
  const w=plain(0),field=groundField()
  paint(w,1)
  field.update(w)
  const read=mesh(field)
  const treesInStrip=()=>collect(w,read).filter(t=>trees.has(t.name)&&t.x>.72&&t.x<.865&&Math.abs(t.z)<.26)
  const before=treesInStrip()
  paintCell(w,'1,0',editCell(w,'1,0',3,false,'Features',4))
  field.update(w,[[1,0]])
  const after=treesInStrip()
  assert(before.length>0)
  assert(after.length<before.length||after.some(t=>!before.some(p=>p.x===t.x&&p.name===t.name&&p.height===t.height)))
  paintCell(w,'1,0',editCell(w,'1,0',3,true,'Features',4))
  field.update(w,[[1,0]])
  assert.deepEqual(treesInStrip(),before)
})
