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
const arid=['acacia','yucca','thorn'],wetland=['cypress','mangrove','willow']
const rainforest=['kapok','featherPalm','jungleFig']
const trees=new Set([...rainforest,'acacia','yucca','mangrove','cypress','oak','fir','pine','palm','canopy','snow','willow'])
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
  assert(before.some(t=>rainforest.includes(t.name)))
  paint(w,4)
  field.update(w,[[0,0]])
  const dry=local()
  assert(dry.some(t=>t.name==='acacia'||t.name==='yucca'))
  assert(dry.every(t=>!trees.has(t.name)||arid.includes(t.name)))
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
          if(name==='palm')assert(w.features?.[k]?.oasis)
          else assert(arid.includes(name))
        }
      }else if(frozenGround(id)&&trees.has(name)){
        snow++
        assert.equal(name,'snow')
      }else if(trees.has(name))other++
      if(trees.has(name)&&read.height(x,z)>=2.2){
        assert.equal(id,3)
        assert(w.features[k].forest)
        assert.equal(name,'snow')
      }
    }
  }
  assert(desert>0&&snow>0&&other>0)
})
test('All seven painted segments grow species suited to the underlying soil',()=>{
  for(const [id,expected] of [[4,arid],[5,['snow']],[21,['canopy']],[6,wetland]]){
    for(let i=0;i<7;i++){
      const w=plain(id)
      paint(w,1,i)
      const parts=collect(w).filter(p=>p.k===k&&localSegment(k,p.x,p.z)===i)
      assert(parts.some(t=>expected.includes(t.name)),id+' segment '+i)
      assert(parts.every(t=>!trees.has(t.name)||expected.includes(t.name)))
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
  assert(tropical.length>80&&tropical.every(t=>rainforest.includes(t.name)))
  assert.deepEqual(new Set(tropical.map(t=>t.name)),new Set(rainforest))
  const heights=name=>tropical.filter(t=>t.name===name).map(t=>t.height)
  assert(Math.min(...heights('kapok'))>Math.max(...heights('jungleFig')))
  assert.deepEqual(collect(w,{models:false}).filter(t=>t.k===k&&rainforest.includes(t.name)),tropical)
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

test('Unpainted and painted dry and wet ground support distinct native trees',()=>{
  for(const [id,native] of [[4,arid],[6,wetland]]){
    const w=plain(id)
    for(const forest of [false,true]){
      if(forest)for(const p of brush(0,0,2))paintCell(w,key(...p),editCell(w,key(...p),1,false,'Features'))
      const names=collect(w).map(t=>t.name)
      for(const name of native)assert(names.includes(name),name)
      assert(names.every(name=>!trees.has(name)||native.includes(name)))
    }
  }
})

test('Native tree geometry includes foliage and wood on one reusable mesh per species',async()=>{
  const {biomeTrees}=await import('./dist/biome-trees.js')
  for(const name of ['acacia','yucca','cypress','mangrove',...rainforest]){
    const model=biomeTrees[name]
    model.computeBoundingBox()
    const {position,color}=model.attributes
    assert(position.array.every(Number.isFinite)&&color.array.every(Number.isFinite))
    assert.equal(position.count,color.count)
    assert(new Set(color.array).size>6)
    assert(model.boundingBox.min.y<=.02&&model.boundingBox.max.y>.76&&model.boundingBox.max.y<1.25)
  }
})

test('Lava field forest leaves dark basalt and adds snags only on painted, available ground',()=>{
  const w=plain(0),field=groundField()
  paint(w,32);field.update(w)
  const read=mesh(field),index=160*321+160
  const local=()=>collect(w,read).filter(p=>p.k===k)
  assert.equal(local().filter(t=>t.name==='snag').length,0)
  paint(w,1);field.update(w,[[0,0]])
  const snags=local().filter(t=>t.name==='snag')
  assert(snags.length>=18)
  assert(!local().some(t=>trees.has(t.name)))
  assert(field.lava[index]>200)
  assert(field.dryColors[3*index+1]<.12)
  assert.deepEqual(collect(w,{...read,allowed:()=>false}).filter(t=>t.name==='snag'),[])
  paint(w,1,undefined,true);field.update(w,[[0,0]])
  assert(!local().some(t=>t.name==='snag'))
  paint(w,1,2);field.update(w,[[0,0]])
  const patch=local().filter(t=>t.name==='snag')
  assert(patch.length>0&&patch.every(t=>localSegment(k,t.x,t.z)===2))
  paint(w,0);field.update(w,[[0,0]])
  assert(!field.lava.some(Boolean))
})
test('Painted alpine stands keep pines on steep slopes and snow crowns on high peaks',()=>{
  for(const mountain of ['land','feature','segment','arid']){
    const w=plain(mountain==='arid'?4:0)
    if(mountain==='land')paint(w,3)
    else paintCell(w,k,editCell(w,k,3,false,'Features',mountain==='segment'?2:undefined,4))
    paint(w,1,mountain==='segment'?2:undefined)
    for(const level of [1.4,2.85]){
      const signs=collect(w,{height:x=>level+.08*Math.sin(x*14)}).filter(t=>t.k===k&&trees.has(t.name))
      const target=mountain==='segment'?signs.filter(t=>localSegment(k,t.x,t.z)===2):signs
      assert(target.length>=2,mountain+' '+level)
      assert(target.every(t=>level>2?t.name==='snow':['pine','fir'].includes(t.name)))
    }
  }
})
test('Either forest brush preserves lava fields and mountain height settings',()=>{
  for(const id of [3,32]){
    const w=plain(0)
    paintCell(w,k,editCell(w,k,id,false,'Land',undefined,4))
    paintCell(w,k,editCell(w,k,1,false,'Land'))
    assert.equal(w.cells[k],id)
    assert(w.features[k].forest)
    if(id===3)assert.equal(w.features[k].heights.land,4)
    assert.deepEqual(validate(JSON.parse(JSON.stringify(w))),w)
  }
})

test('Lava stones are small, repeatable and stay on available basalt with or without scenery packs',()=>{
  const w=plain(0)
  paint(w,32)
  const stones=extra=>collect(w,extra).filter(p=>p.name==='crag'&&p.k===k)
  const initial=stones()
  assert(initial.length>=4)
  assert(initial.every(r=>r.width<=.076&&r.height<.082))
  assert(initial.some(r=>r.width<.031))
  assert.deepEqual(stones({models:false}),initial)
  assert.deepEqual(stones({allowed:()=>false}),[])
  assert.deepEqual(stones({height:()=>0}),[])
  assert(stones({allowed:x=>x>0}).every(r=>r.x>0))
  assert(collect(w).filter(p=>p.name==='crag').every(p=>p.k===k))
  paint(w,1)
  assert.deepEqual(stones(),initial)
  paint(w,0)
  assert.deepEqual(stones(),[])
})
