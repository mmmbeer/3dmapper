import {placement} from './dist/placement.js'
import {proposeTown} from './dist/town-region.js'
import {editCell,paintCell} from './dist/layers.js'
import {farmCache} from './dist/farm-cache.js'
import {distance} from './dist/landmarks.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {Scene} from './dist/lib/three.module.min.js'
import {terrain} from './dist/terrain.js'
import {generate,brush,key} from './dist/world.js'
import {generationQueue} from './dist/generation-queue.js'
import {historyChange} from './dist/history-change.js'

test('Only the latest request runs after a busy worker, including across cancellation',()=>{
  const sent=[],applied=[]
  const worker={postMessage:data=>sent.push(data),terminate(){}}
  const jobs=generationQueue(worker,assert.fail)
  const send=id=>jobs.run(id,v=>applied.push(v))
  send(1);send(2);send(3)
  assert.deepEqual(sent,[1])
  worker.onmessage({data:'old'})
  assert.deepEqual(sent,[1,3])
  worker.onmessage({data:'current'})
  send(4);send(5);jobs.cancel()
  worker.onmessage({data:'cancelled'})
  assert.deepEqual(sent,[1,3,4])
  assert.deepEqual(applied,['current'])
  jobs.stop()
})
test('A failed worker stops once and rejects late results',()=>{
  let stopped=0,failures=0
  const worker={postMessage(){throw Error('cannot clone')},terminate(){stopped++}}
  const jobs=generationQueue(worker,()=>failures++)
  jobs.run({},assert.fail)
  worker.onerror()
  worker.onmessage({data:'late'})
  assert.equal(stopped,1)
  assert.equal(failures,1)
})
test('History distinguishes layers and keeps references for untouched routes and farms',()=>{
  const map=generate()
  map.rural=[[0,0,'Field']]
  const copy=()=>structuredClone(map)
  const rename=copy()
  rename.name='North'
  assert.equal(historyChange(map,rename).layer,'metadata')
  assert.equal(rename.paths,map.paths)
  assert.equal(rename.rural,map.rural)
  assert.equal(historyChange(map,{...copy(),moves:{'w:0,0':[0,0]}}).layer,'places')
  assert.equal(historyChange(map,{...copy(),villages:[]}).layer,'routes')
  assert.equal(historyChange(map,{...copy(),paths:[]}).layer,'routes')
  assert.equal(historyChange(map,{...copy(),seed:1}).layer,'world')
  assert.equal(historyChange(map,{...copy(),climate:{north:4}}).layer,'world')
  const painted=copy()
  painted.variants={'1,-2':3}
  painted.features={...painted.features,'1,-2':{forest:true}}
  assert.deepEqual(historyChange(map,painted),{layer:'ground',cells:[[1,-2]]})
})

function instances(land){
  const arrays=[]
  land.mesh.parent.traverse(node=>{
    if(node.isInstancedMesh)arrays.push([node.count,node.instanceMatrix.array,node.instanceColor?.array])
  })
  return arrays
}
function compare(land,world){
  const reference=terrain(new Scene())
  reference.rebuild(world)
  assert.deepEqual(land.snapshot().array,reference.snapshot().array)
  assert.deepEqual(land.mesh.geometry.attributes.color.array,reference.mesh.geometry.attributes.color.array)
  const water=map=>map.mesh.parent.getObjectByName('Ocean and lake surfaces').geometry.attributes
  for(const field of ['depthBelow','connected','pool','exposure','shore']){
    assert.deepEqual(water(land)[field].array,water(reference)[field].array)
  }
  assert.deepEqual(land.channels,reference.channels)
  assert.deepEqual(land.lakes,reference.lakes)
  assert.deepEqual(land.bridges,reference.bridges)
  assert.deepEqual(land.plan,reference.plan)
  assert.deepEqual(land.flows,reference.flows)
  assert.deepEqual(instances(land),instances(reference))
  for(const c of land.channels)assert(world.paths.includes(c.path))
  for(const r of land.network.strokes)assert(world.paths.includes(r.path))
  for(const f of land.plan.rural)assert(world.rural.includes(f.item))
}

test('Worker plans and graded roads match synchronous generation and reuse unchanged district data',async t=>{
  const {land,run,sent}=setup(t)
  const map=generate()
  await run(()=>land.rebuild(map))
  compare(land,map)
  const {network,channels}=land
  map.rural=[[0,0,'Field'],[1,1,'Farm']]
  await run(()=>land.refreshPlaces())
  assert.equal(land.network,network)
  assert.equal(land.channels,channels)
  assert.equal(land.plan.rural.length,2)
  compare(land,map)
  const next=structuredClone(map)
  next.paths=next.paths.filter(p=>p.type==='River')
  await run(()=>land.replay(next,historyChange(map,next)))
  compare(land,next)
  assert.deepEqual(sent,[
    ['routes',true,false],['places',false,true],['places',false,false],
    ['routes',false,false],['places',false,true]
  ])
})

test('Rapid history playback keeps the newest lake, heights, color and editable strokes',async t=>{
  const {land,run}=setup(t)
  const map=generate(931,'blank')
  for(const cell of brush(0,0,5))map.cells[key(...cell)]=0
  for(const k of ['-1,-2','0,-2','1,-2','2,-2'])map.cells[k]=3
  // Enclose the marsh with hills and leave one low spillway to the south.
  for(const p of brush(0,0,2))if(p[1]>-2&&key(...p)!=='0,2')map.cells[key(...p)]=2
  for(const k of ['0,0','1,0','0,1'])map.cells[k]=6
  land.ground(map)
  map.paths.push({type:'River',width:.32,linear:true,points:land.trace([-.3,-3])})
  const other=structuredClone(map)
  other.cells['-3,0']=3
  await run(()=>{
    land.paths(map.paths)
    land.replay(other,historyChange(map,other))
    land.replay(map,historyChange(other,map))
  })
  assert.equal(land.lakes.length,1)
  assert(land.onRiver(0,0))
  compare(land,map)
  await run(()=>land.replay(other,historyChange(map,other)))
  compare(land,other)
})

test('A changed neighbor invalidates nearby farms without rebuilding a distant district',()=>{
  const cache=farmCache()
  const site=[0,0],near=p=>distance(p,site)<3.2
  const plan=()=>({tracks:[],landmarks:[],rural:[],fields:[],farms:[]})
  const district=()=>({index:0,fields:[],tracks:[]})
  const run=(p,d=district())=>cache.begin(p,d,site,2,near)
  const d=district(),first=run(plan(),d)
  const field={p:[1,0]}
  d.fields.push(field)
  first.save()
  const far=plan()
  far.landmarks.push({p:[10,10],r:.12})
  assert(run(far).reused)
  assert.equal(far.fields[0],field)
  const local=plan()
  local.landmarks.push({p:[1.2,1.2],r:.12})
  assert(!run(local).reused)
  run(plan()).save()
  const house=plan()
  house.farms.push({role:'cottage',p:[4,0]})
  assert(!run(house).reused)
  run(plan()).save()
  const track=plan()
  track.tracks.push([[8,8],[.2,.3]])
  assert(!run(track).reused)
})

test('An immediate export finishes the current edit and ignores the superseded job',async t=>{
  const {land,run}=setup(t)
  const map=generate(811,'blank')
  map.cells['0,0']=3
  land.rebuild(map)
  assert(land.pending)
  land.finishPending()
  assert(!land.pending)
  compare(land,map)
  const latest=structuredClone(map)
  latest.cells['0,0']=0
  await run(()=>land.replay(latest,historyChange(map,latest)))
  compare(land,latest)
})

test('Volcanic ground, deposits, lava routes and scenery match across worker transfers',async t=>{
  const {land,run,sent}=setup(t)
  const map=generate()
  paintCell(map,'0,0',editCell(map,'0,0',22,false,'Features'))
  await run(()=>land.rebuild(map))
  assert(land.flows.length)
  compare(land,map)
  const other=structuredClone(map)
  other.cells['2,0']=3
  await run(()=>land.replay(other,historyChange(map,other)))
  compare(land,other)
  assert.deepEqual(sent.map(s=>s[0]),['routes','places','routes','places'])
})

test('Drawing previews reuse the surface, reconnect editable towns and defer to edits',{timeout:30000},async t=>{
  const {land,run,sent}=setup(t)
  const map=generate(931,'blank')
  for(const c of brush(0,0,5))map.cells[key(...c)]=0
  map.cells['0,-2']=3
  map.villages=[[0,0,'Village',false]]
  await run(()=>{
    land.rebuild(map)
    assert.equal(land.preview({kind:'valley'},assert.fail),false)
  })
  const ask=request=>new Promise(resolve=>assert(land.preview(request,resolve)))
  const guide=[[-2,0],[-2,1],[-2,2]]
  const p=[0,-3],width=.32
  assert.deepEqual(await ask({kind:'spring',p,width}),land.previewSpring(p,width))
  assert.deepEqual(await ask({kind:'valley',guide}),land.follow(guide)??[])
  assert.deepEqual(await ask({kind:'road',guide,style:'dirt'}),land.roads().guidedRoute(guide,'dirt')??[])
  const bend=[[-3,0],[-1,0],[-1,2],[1,2]]
  const routed=land.roads().guidedRoute(bend,'dirt')
  assert(routed?.length)
  assert.deepEqual(await ask({kind:'road',guide:bend,style:'dirt'}),routed)
  const farm=[-2,2,'Field']
  assert.deepEqual(await ask({kind:'farm',item:farm}),land.previewRural(farm))
  const item=[1,1,'Field',[[.1,.1],[2,.1],[2,2],[.1,2]]]
  assert.deepEqual(await ask({kind:'fields',item}),land.previewRegion(item))
  const options=['Village',false,true]
  const site=await ask({kind:'town',p:[0,0],options})
  const manual=placement(map,land,[0,0],...options)
  assert.equal(site.old,map.villages[0])
  assert.deepEqual(site.site,manual.site)
  assert.deepEqual(site.plan.lots,manual.plan.lots)
  assert.equal(site.plan.previewHeight?.(0,0),manual.plan.previewHeight?.(0,0))
  const district=await ask({kind:'district',item,options})
  const expected=proposeTown(map,land,item[3],...options)
  assert.deepEqual(district.site,expected.site)
  assert.deepEqual(district.plan?.lots,expected.plan?.lots)
  assert.equal(district.joined?.[0],map.villages[0])
  assert(sent.slice(2).every(([type,base,surface])=>type==='preview'&&!base&&!surface))
  let stale=false
  assert(land.preview({kind:'road',guide,style:'dirt'},()=>{stale=true}))
  await run(()=>land.refreshPlaces())
  assert(!stale)
})

test('A coalesced terrain stroke includes missed vertices and matches a fresh rebuild',{timeout:30000},async t=>{
  const {land,run,sent}=setup(t)
  const map=generate(817,'blank')
  await run(()=>land.rebuild(map))
  const start=land.elevation(0,0)
  let stale=false
  map.cells['0,0']=3
  land.brushGround(map,()=>{stale=true})
  map.cells['3,0']=2
  await new Promise(resolve=>assert(land.brushGround(map,resolve)))
  assert.equal(stale,false)
  assert(land.elevation(0,0)>start+.5)
  assert(land.elevation(3*Math.sqrt(3),0)>0)
  assert.equal(sent.filter(([type])=>type==='brush').length,2)
  await run(()=>land.paths(map.paths))
  compare(land,map)
  const restored=generate(817,'blank')
  await run(()=>land.replay(restored,historyChange(map,restored)))
  compare(land,restored)
})

test('Water depth strokes skip worker layout and survive the next route edit', {timeout:30000},async t=>{
  const {land,run,sent}=setup(t),w=generate()
  await run(()=>land.rebuild(w))
  const count=sent.length,initial=land.plan,channels=land.channels
  for(const [q,r,id] of [[14,0,18],[14,0,19],[0,-7,18]]){
    const k=key(q,r)
    assert(paintCell(w,k,editCell(w,k,id,false,'Coast')))
    assert(land.paintDepth(w,[[q,r]]))
  }
  assert.equal(sent.length,count)
  assert.equal(land.plan,initial)
  assert.equal(land.channels,channels)
  compare(land,w)
  w.paths.push({type:'Road',kind:'trail',width:.18,linear:true,points:[[0,0],[1,1]]})
  await run(()=>land.paths(w.paths))
  compare(land,w)
})

test('Remote land reuses the accepted roadbed and districts. Local edits invalidate them',async t=>{
  const {land,run,sent,updates}=setup(t),w=generate()
  w.rural=[[1,1,'Field',[[1,1],[2,1],[2,2],[1,2]]]]
  await run(()=>land.rebuild(w))
  const plan=land.plan,roadbed=land.snapshot().surface
  assert(roadbed)
  const scene=land.mesh.parent
  const retained=['Road surfaces','River currents'].map(name=>scene.getObjectByName(name))
  assert(retained.every(Boolean))
  function stamp(k,id){
    paintCell(w,k,editCell(w,k,id,false,'Land'))
    land.brushGround(w)
    land.paths(w.paths)
  }
  await run(()=>stamp('12,-4',0))
  assert.equal(land.plan,plan)
  assert(updates.at(-1).keptRoutes)
  assert.equal(land.snapshot().surface,roadbed)
  for(const object of retained)assert.equal(scene.getObjectByName(object.name),object)
  assert(updates.at(-1).vertices>0&&updates.at(-1).vertices<16384)
  assert.deepEqual(sent.map(a=>a[0]),['routes','places','routes'])
  compare(land,w)
  await run(()=>stamp('2,0',3))
  assert.notEqual(land.plan,plan)
  assert.notEqual(land.snapshot().surface,roadbed)
  compare(land,w)
})

test('Cached stands match a clean generation across rapid clicks, segment edits and undo',async t=>{
  const {land,run,updates}=setup(t),w=generate(931,'blank')
  for(const p of brush(0,0,5)){
    const k=key(...p)
    w.cells[k]=0
    paintCell(w,k,editCell(w,k,1,false,'Features'))
  }
  await run(()=>land.rebuild(w))
  const original=structuredClone(w)
  const plan=land.plan
  const change=(k,id,remove,segment)=>{
    assert(paintCell(w,k,editCell(w,k,id,remove,'Features',segment)))
    land.brushGround(w)
    land.paths(w.paths)
  }
  await run(()=>{
    change('-3,0',1,true,3)
    change('4,0',1,true)
    change('0,0',2,false)
  })
  assert.equal(land.plan,plan)
  compare(land,w)
  assert(!updates.at(-1).keptRoutes)
  assert.equal(updates.at(-1).vertices,undefined,'missed commits require a complete surface')
  await run(()=>change('4,0',1,false,2))
  assert(updates.at(-1).keepWaves)
  assert(updates.at(-1).vertices>0)
  compare(land,w)
  await run(()=>land.replay(original,historyChange(w,original)))
  compare(land,original)
})

test('Settlement probes match uncarved ground during an unfinished stroke',async t=>{
  const {land,run}=setup(t),w=generate()
  await run(()=>land.rebuild(w))
  const reference=terrain(new Scene())
  for(const id of [7,3,0]){
    paintCell(w,'2,0',editCell(w,'2,0',id,false,'Land'))
    land.brushGround(w)
    reference.ground(w)
    const sample=land.settlementGround(w)
    for(const [x,z] of [...w.villages,[3.612,.035],[0,0],[28,29]]){
      assert.equal(sample(x,z),reference.elevation(x,z))
    }
  }
  await run(()=>land.paths(w.paths))
  compare(land,w)
})

test('Fast clicks show a ground patch before layout without completing a cancelled request',async t=>{
  const previews=[]
  const {land,run}=setup(t,()=>previews.push([land.pending,land.elevation(0,0)]))
  const w=generate(931,'blank')
  await run(()=>land.rebuild(w))
  await run(()=>{
    for(const id of [0,3]){
      paintCell(w,'0,0',editCell(w,'0,0',id,false,'Land'))
      land.brushGround(w)
      land.paths(w.paths)
    }
  })
  assert.deepEqual(previews,[[true,land.elevation(0,0)]])
  compare(land,w)
})


test('Distant shoreline edits retain stable lava and lake layouts and match clean generation',async t=>{
  const {land,run,sent,updates}=setup(t)
  for(const volcano of [true,false]){
    const w=generate(931,'blank')
    for(const p of brush(0,0,5))w.cells[key(...p)]=0
    if(volcano){
      paintCell(w,'0,0',editCell(w,'0,0',22,false,'Features'))
    }else{
      for(const k of ['-1,-2','0,-2','1,-2','2,-2'])w.cells[k]=3
      // Enclose the marsh with hills and leave one low spillway to the south.
      for(const p of brush(0,0,2))if(p[1]>-2&&key(...p)!=='0,2')w.cells[key(...p)]=2
      for(const k of ['0,0','1,0','0,1'])w.cells[k]=6
      land.ground(w)
      w.paths.push({type:'River',width:.32,linear:true,points:land.trace([-.3,-3])})
    }
    await run(()=>land.rebuild(w))
    assert(volcano?land.flows.length:land.lakes.length)
    const before=sent.length
    await run(()=>{
      paintCell(w,'12,-4',editCell(w,'12,-4',0,false,'Land'))
      land.brushGround(w)
      land.paths(w.paths)
    })
    assert.equal(sent.length,before+1)
    compare(land,w)
    if(volcano)continue
    const copy=structuredClone(w)
    assert(paintCell(copy,'3,0',editCell(copy,'3,0',1,false,'Features')))
    await run(()=>{land.brushGround(copy);land.paths(copy.paths)})
    assert(updates.at(-1).keptRoutes)
    assert(updates.at(-1).keptFlood)
    compare(land,copy)
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    assert(updates.at(-1).keptFlood)
    compare(land,w)
  }
})

test('Land and canopy changes beside a city match clean generation with available scenery',async t=>{
  const {unpackModels}=await import('./dist/models.js')
  const {readFileSync,existsSync}=await import('node:fs')
  const file=new URL('./dist/landscape.bin',import.meta.url)
  const models=existsSync(file)?unpackModels(new Uint8Array(readFileSync(file)).buffer):null
  const {land,run,sent,updates}=setup(t),w=generate()
  if(models)land.setModels(models)
  await run(()=>land.rebuild(w))
  for(const [id,layer] of [[23,'Land'],[1,'Features']]){
    const before=land.plan,jobs=sent.length,road=land.snapshot().surface
    assert(paintCell(w,'2,0',editCell(w,'2,0',id,false,layer)))
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    assert.equal(sent.length-jobs,1,'unchanged route pixels stay in the worker')
    assert(updates.at(-1).vertices<16384)
    if(layer==='Features')assert.equal(land.snapshot().surface,road)
    assert.notEqual(land.plan,before)
    const clean=terrain(new Scene())
    if(models)clean.setModels(models)
    clean.rebuild(w)
    assert.deepEqual(land.plan,clean.plan)
    assert.deepEqual(land.snapshot().surface.patch.xyz,clean.snapshot().surface.patch.xyz)
    const rgb=scene=>scene.mesh.parent.getObjectByName('Graded roadbeds').geometry.attributes.color.array
    assert.deepEqual(rgb(land),rgb(clean))
    for(const name of ['position','color','normal','floorDrop','floorSand'])
      assert.deepEqual(land.mesh.geometry.attributes[name].array,clean.mesh.geometry.attributes[name].array)
    assert.deepEqual(instances(land),instances(clean))
  }
})

test('Rescaling terrain and model sizes produces the same mesh and instances in a warm worker and on reload',async t=>{
  const {land,run}=setup(t),w=generate(548,'blank')
  for(const c of brush(0,0,4))w.cells[key(...c)]=0
  for(const c of brush(0,0,1))w.cells[key(...c)]=3
  w.features={'3,0':{forest:true},'0,3':{volcano:true,flowLimit:2}}
  w.paths=[{type:'River',linear:true,width:.32,points:[[0,0],[.2,1],[-.2,2],[.5,4],[.8,8]]}]
  await run(()=>land.rebuild(w))
  const original=land.snapshot().array.slice()
  w.hexMiles=120
  await run(()=>land.rebuild(w))
  assert.notDeepEqual(land.snapshot().array,original)
  compare(land,w)
  const normal=instances(land)
  w.sceneryPercent=65
  await run(()=>land.rebuild(w))
  assert.notDeepEqual(instances(land),normal)
  compare(land,w)
  delete w.hexMiles
  delete w.sceneryPercent
  await run(()=>land.rebuild(w))
  assert.deepEqual(land.snapshot().array,original)
  compare(land,w)
})

test('A river-fed lake preserves distant district work until its shoreline changes',async t=>{
  const {lakeTowns}=await import('./lake-towns.mjs')
  const {center}=await import('./dist/world.js')
  const {land,run,sent,updates}=setup(t),w=generate(931,'blank')
  lakeTowns(land,w,brush,key,center)
  w.villages=w.villages.filter(([x,z])=>z===0)
  await run(()=>land.rebuild(w))
  assert.equal(land.lakes.length,1)
  assert.equal(land.plan.districts.length,3)
  const habitat=land.reefHabitat
  async function change(k,id,layer,jobs){
    const before=sent.length
    assert(paintCell(w,k,editCell(w,k,id,false,layer)))
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    assert.equal(sent.length-before,jobs)
    compare(land,w)
  }
  await change('12,0',23,'Land',1)
  assert(updates.at(-1).keptRoutes)
  assert(updates.at(-1).floodVertices>0&&updates.at(-1).floodVertices<8192)
  await change('12,0',1,'Features',1)
  assert.equal(land.reefHabitat,habitat)
  const copy=structuredClone(w)
  await change('0,0',3,'Land',2)
  assert.equal(land.lakes.length,0)
  await run(()=>land.replay(copy,historyChange(w,copy)))
  assert.equal(land.lakes.length,1)
  compare(land,copy)
})

test('Taiga, wooded mountain and undo at a river crossing match clean terrain, roads and scenery',async t=>{
  const {forestCrossing}=await import('./forest-crossing.mjs')
  const {land,run}=setup(t),initial=forestCrossing()
  await run(()=>land.rebuild(initial))
  const {bridges,lakes}=land
  assert(bridges.length&&lakes.length)
  for(const id of [25,0,10,0]){
    const w=structuredClone(initial)
    if(id)assert(paintCell(w,'0,0',editCell(w,'0,0',id,false,'Land')))
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    if(id===25)assert.notDeepEqual(land.lakes,lakes)
    if(id===10)assert.notDeepEqual(land.bridges,bridges)
    compare(land,w)
  }
})

test('Ponds, lava, overlapping terrain cuts and erase preserve distant stands and match fresh grading',async t=>{
  const {forestCrossing}=await import('./forest-crossing.mjs')
  const {land,run,updates}=setup(t),w=forestCrossing()
  await run(()=>land.rebuild(w))
  async function commit(){
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    compare(land,w)
  }
  for(const id of [40,22]){
    assert(paintCell(w,'3,0',editCell(w,'3,0',id,false,'Features')))
    await commit()
    if(id===22){
      assert(land.flows.length)
      w.cells['0,0']=23
      await commit()
      w.cells['0,0']=0
    }
    delete w.features['3,0']
    await commit()
  }
  w.terrainLines=[]
  for(const kind of ['canyon','pass','scarp','fjord']){
    w.terrainLines.push({kind,width:2,strength:2,points:[[-2,2],[1,-1],[2.5,-4]]})
    await commit()
    assert(updates.at(-1).vertices<1500)
  }
  w.terrainLines.splice(1,2)
  await commit()
  delete w.terrainLines
  await commit()
})

test('Landscape strokes and rerolls stay local, mixed edits still blend neighboring cells',async()=>{
  const {groundCache}=await import('./dist/worker-ground.js')
  const {landscapeIds}=await import('./dist/landscape-brushes.js')
  const {rerollFeature}=await import('./dist/layers.js')
  const {forestCrossing}=await import('./forest-crossing.mjs')
  const cache=groundCache(),w=forestCrossing()
  cache.commit(structuredClone(w),true)
  function local(){
    const ground=cache.commit(structuredClone(w),true)
    assert(cache.changed.size>0&&cache.changed.size<=144)
    return ground
  }
  function verify(ground){
    const fresh=groundCache().commit(w,true)
    for(const name of Object.keys(fresh))assert.deepEqual(ground[name],fresh[name],name)
  }
  for(const [i,id] of landscapeIds.entries()){
    const k=id===54?'1,-1':id===46?'0,0':key(3+i%4,Math.floor(i/4))
    const segment=i%2?undefined:i%7
    assert(paintCell(w,k,editCell(w,k,id,false,'Features',segment)))
    local()
    rerollFeature(w,k,id,segment)
    local()
  }
  verify(cache.commit(structuredClone(w),true))
  assert(paintCell(w,'3,0',editCell(w,'3,0',35,true,'Features',0)))
  assert(paintCell(w,'0,0',editCell(w,'0,0',10,false,'Land')))
  const ground=cache.commit(w,true)
  assert(cache.changed.size>144)
  verify(ground)
})
