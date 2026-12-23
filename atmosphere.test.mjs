import {birds as models} from './dist/optional-birds.js'
import {iceId} from './dist/biomes.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {setup} from './worker-fixture.mjs'
import {generate,validate,brush,key,center} from './dist/world.js'
import {historyChange} from './dist/history-change.js'
import {defaults,atmospherePanel} from './dist/atmosphere-settings.js'
import {atmosphere,drawActivity,visibleSites} from './dist/atmosphere.js'
import {seaLane,siteSurvey} from './dist/atmosphere-sites.js'
import {structure} from './dist/atmosphere-village.js'
import {stream} from './dist/atmosphere-mesh.js'
import {Scene,PerspectiveCamera} from './dist/lib/three.module.min.js'
import {unpackModels} from './dist/models.js'

function survey(w,land){
  const it=siteSurvey(w,land)
  let v
  do v=it.next();while(!v.done)
  return v.value
}
function coastal(){
  const w=generate(1,'blank')
  for(const p of brush(0,0,6))if(p[1]<=0)w.cells[key(...p)]=0
  w.villages=[[-4,.14,'Town',true],[4,.19,'Town',true],[0,-3,'Castle',true]]
  Object.assign(w.cells,{'0,-1':11,'1,-4':3,'2,-4':26,'3,-4':4,'4,-4':5,'-2,1':19,'1,1':20})
  return w
}
function camera(){
  const cam=new PerspectiveCamera(32,1.5,.2,350)
  cam.position.set(0,13,11);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  return cam
}
function vertices(g){
  const geom=g.mesh.geometry
  const data=geom.attributes.position.array.slice(0,geom.drawRange.count*3)
  assert(data.length&&data.every(Number.isFinite))
  return data
}

test('Atmosphere is optional, defaults to Subtle and does not invalidate terrain or routing',()=>{
  const w=generate()
  assert.equal(defaults.activity,1)
  assert.equal(defaults.birds,2)
  assert.match(atmospherePanel(),/selected>Match activity/)
  assert.match(atmospherePanel({birds:1}),/selected>Minimal/)
  for(const birds of [0,1,2])validate({...w,atmosphere:{birds}})
  assert.doesNotMatch(atmospherePanel(),/dragon/i)
  assert.match(atmospherePanel(),/reef fish/i)
  for(const fantasy of [0,1,2,3])validate({...w,atmosphere:{fantasy}})
  assert.match(atmospherePanel(),/selected>Subtle/)
  const saved=validate(JSON.parse(JSON.stringify({...w,atmosphere:{quality:1,activity:2,hover:false}})))
  assert.deepEqual(historyChange(w,saved),{layer:'metadata',atmosphere:true})
  assert.equal(saved.paths,w.paths)
  for(const value of [null,[],{activity:4},{wind:-1},{fantasy:1.5},{birds:3},{wildlife:1},{weather:'false'},{bad:0}]){
    assert.throws(()=>validate({...w,atmosphere:value}))
  }
  assert.deepEqual(survey({...w,atmosphere:{activity:0}},{}),[])
})
test('Merchant routes require room for the hull over the full crossing',()=>{
  assert.equal(seaLane([[0,0],[4,0]],()=>true).length,4)
  assert(!seaLane([[0,0],[4,0]],([x,z])=>Math.abs(x-2)>.08||z<.12))
  assert(!seaLane([[0,0],[4,0]],([x])=>Math.abs(x-2)>.08))
  assert(!seaLane([[0,0],[0,0]],()=>true))
})
test('Real terrain, ports and settlements supply the remaining atmosphere effects with bounded, moving geometry',async t=>{
  const {land,run,sent}=setup(t)
  const pack=new URL('./dist/landscape.bin',import.meta.url)
  const scenery=existsSync(pack)?unpackModels(new Uint8Array(readFileSync(pack)).buffer):null
  if(scenery)land.setModels(scenery)
  const w=coastal()
  await run(()=>land.rebuild(w))
  w.atmosphere={fantasy:3}
  const before=JSON.stringify(w),jobs=sent.length
  const sites=survey(w,land)
  assert.deepEqual(sites,survey(w,land))
  assert.equal(JSON.stringify(w),before)
  const cam=camera(),opts={...defaults,activity:3}
  const {active,flocks}=visibleSites(sites,cam,940,opts,false)
  assert(active.length>visibleSites(sites,cam,940,defaults,false).active.length)
  assert(flocks.has('0,-1'))
  assert(!sites.some(s=>s.kind==='fish'||s.kind==='dragon'))
  const quiet=survey({...w,atmosphere:{birds:0}},land)
  assert(!quiet.some(s=>s.kind==='birds'||s.kind==='flock'))
  assert(quiet.some(s=>s.kind==='butterfly')&&quiet.some(s=>s.kind==='fishing'))
  const fixed=stream('test',false),g=stream('test')
  for(const s of sites)if(s.kind==='beacon')structure(fixed,s,scenery)
  fixed.finish()
  assert(vertices(fixed).length>300)
  assert.deepEqual(survey({...w,atmosphere:{wildlife:false,weather:false,settlements:false}},land),[])
  assert.equal(sent.length,jobs)
  const frozen=structuredClone(w)
  for(let r=1;r<=4;r++)for(let q=-6;q<=6;q++)frozen.cells[key(q,r)]=iceId
  // Check the ice mask even before the sea geometry is rebuilt.
  assert(!survey(frozen,land).some(s=>['merchant','fishing'].includes(s.kind)))
  const next=generate()
  await run(()=>land.rebuild(next))
  sites.push(...survey(next,land))
  const kinds=['birds','flock','smoke','beacon','watermill','merchant','fishing','leaves','sand','snow',
    'butterfly','fireflies','wisps','flag']
  for(const kind of kinds){
    const s=sites.find(a=>a.kind===kind)
    assert(s,kind)
    s.start=0
    let time=1
    if(kind==='sand'||kind==='snow'){
      // Sample moving geometry inside a gust. A fixed instant can be calm.
      for(;time<=30;time+=.25){
        drawActivity(g,[s],time,opts,false)
        if(g.mesh.geometry.drawRange.count===28*18)break
      }
      assert(time<=30,kind)
    }
    drawActivity(g,[s],time,opts,false)
    const first=vertices(g)
    drawActivity(g,[s],time+.2,opts,false)
    assert.notDeepEqual(vertices(g),first,kind)
  }
  const many=Array.from({length:16},()=>kinds.map(kind=>({...sites.find(a=>a.kind===kind),p:[0,0]}))).flat()
  for(const activity of [1,2,3]){
    const view=visibleSites(many,cam,940,{...opts,activity},false)
    const birds=view.active.filter(s=>s.kind==='birds')
    assert.equal(birds.length,1)
    drawActivity(g,birds,1,{...opts,activity},false)
    const model=models[birds[0].species]
    assert.equal(g.mesh.geometry.drawRange.count,model?model.faces.length/5*3:birds[0].rest?72:15)
  }
  // Fill every category, including all smoke columns and the largest bird
  // meshes. A hover can still trigger a pair while the Lively view is full.
  const packed=many.filter(s=>s.kind!=='birds'&&s.kind!=='smoke')
  for(let i=0;i<12;i++){
    packed.push({...sites.find(s=>s.kind==='smoke'),p:[(i-6)*.4,0],y:1})
    packed.push({kind:'birds',species:'parrot',p:[(i%4-1.5)*2,(Math.floor(i/4)-1)*2],seed:i/12,y:1,reach:.52})
  }
  const full=visibleSites(packed,cam,940,opts,false).active
  assert.equal(full.filter(s=>s.kind==='birds').length,8)
  assert.equal(full.filter(s=>s.kind==='smoke').length,12)
  // Force all twelve weather sites into the same pass for the budget test.
  for(const s of full)if(s.kind==='sand'||s.kind==='snow')s.seed=0
  drawActivity(g,[...full,{...sites.find(a=>a.kind==='flock'),start:3}],4,opts,false)
  assert(vertices(g).length<g.mesh.geometry.attributes.position.array.length)
  assert.equal(g.mesh.material.depthWrite,false)
  assert.equal(g.mesh.layers.mask,2)
})
test('A held brush, pending worker or hidden tab stops all activity. Idle work cancels and hover wakes one flock',{timeout:30000},async t=>{
  const {land,run,sent}=setup(t),scene=new Scene(),w=coastal()
  w.atmosphere={weather:false,settlements:false}
  await run(()=>land.rebuild(w))
  const jobs=sent.length,session={map:w},air=atmosphere(scene,session,land,camera())
  t.after(()=>air.suspend())
  let callbacks=0
  const schedule=()=>air.prepare(160,false,false,()=>callbacks++)
  schedule()
  air.suspend()
  await new Promise(resolve=>setTimeout(resolve,270))
  assert.equal(callbacks,0)
  assert.equal(scene.children.length,0)
  await new Promise(resolve=>air.prepare(160,false,false,resolve))
  const g=scene.children[0]
  const t0=performance.now()/1000
  assert(air.update(t0))
  const size=g.geometry.drawRange.count
  air.hover(center(0,-1))
  assert(air.update(t0+1))
  assert.equal(g.geometry.drawRange.count,size+2*(models.parrot?models.parrot.faces.length/5*3:15))
  air.update(t0+4)
  air.hover(center(0,-1))
  air.update(t0+5)
  assert.equal(g.geometry.drawRange.count,size)
  session.drag={mode:'edit'}
  assert.equal(air.update(t0+2),false)
  assert(!g.visible)
  session.drag=null
  assert.equal(sent.length,jobs)
  w.atmosphere={...w.atmosphere,settlements:true}
  await new Promise(resolve=>air.prepare(160,false,true,resolve))
  assert(scene.children[1].visible)
  assert(!air.update(t0+3))
  assert(!g.visible)
  await new Promise(resolve=>air.prepare(160,false,false,resolve))
  document.hidden=true
  assert(!air.update(t0+4))
  document.hidden=false
  await new Promise(resolve=>air.prepare(160,false,false,resolve))
  await run(()=>{land.rebuild(w);assert(!air.update(t0+5))})
  assert(!g.visible)
})

test('Bird meshes fit the vertex pool and use distinct, bounded flight poses',{skip:!models.bird&&'Optional bird pack absent'},()=>{
  const g=stream('birds')
  for(const [species,model] of Object.entries(models)){
    const {points,faces}=model
    assert.equal(points.length%3,0)
    assert(points.length/3<=256)
    assert.equal(faces.length%5,0)
    assert(faces.length/5<=240)
    for(let i=0;i<faces.length;i+=5){
      assert(faces.slice(i,i+3).every(index=>index>=0&&index<points.length/3))
      assert(faces[i+3]>=0&&faces[i+3]<model.colors.length)
    }
    const site={kind:'birds',species,seed:.2,start:0,y:0,p:[0,0]}
    const sizes=[]
    for(const t of [.03,.09,.4,1.3,2.6]){
      drawActivity(g,[site],t,defaults,false)
      const data=vertices(g)
      assert.equal(data.length,faces.length/5*9)
      // Measure the first bird's vertical extent independently of its path.
      const heights=data.filter((_,i)=>i%3===1)
      sizes.push(Math.max(...heights)-Math.min(...heights))
    }
    if(species.startsWith('rest')||species==='penguin'){
      assert(Math.max(...sizes)-Math.min(...sizes)<.001)
    }else assert(Math.max(...sizes)-Math.min(...sizes)>.001,species)
  }
})

test('All nine bird species have habitats and share the view limits',async t=>{
  const {land,run}=setup(t)
  const w=generate(144,'blank')
  for(const [q,r] of brush(0,0,9)){
    w.cells[key(q,r)]=[3,3,11,5,30,iceId,16,31,1][Math.floor((q+9)/2)]??31
  }
  w.atmosphere={weather:false,settlements:false}
  await run(()=>land.rebuild(w))
  const birds=survey(w,land).filter(s=>s.kind==='birds')
  assert.deepEqual(new Set(birds.map(s=>s.species)),new Set(['bird','parrot','gull','seagull','eagle','restParrot','restGull','restEagle','penguin']))
  for(const s of birds){
    const ground=land.elevation(...s.p)
    if(s.species==='restParrot')assert(s.y>ground)
    else if(s.rest){
      assert.equal(s.y,ground)
      assert(!land.onRiver(...s.p))
      assert(s.y>=.035)
    }
  }
  const cam=camera(),g=stream('bird')
  g.camera=cam
  for(const low of [true,false]){
    for(const height of [140,1500]){
      const {active}=visibleSites(birds,cam,height,defaults,low)
      assert.equal(active.length,low?2:3)
      if(height===140)assert(!active.some(s=>s.rest))
      drawActivity(g,active,1,defaults,low)
      vertices(g)
    }
  }
  const penguin=birds.find(s=>s.species==='penguin')
  for(const yaw of [0,.5,2]){
    cam.position.set(8*Math.sin(yaw),6,8*Math.cos(yaw))
    cam.lookAt(0,0,0)
    cam.updateMatrixWorld()
    drawActivity(g,[penguin],0,defaults,false)
    const initial=vertices(g)
    drawActivity(g,[penguin],1,defaults,false)
    assert.notDeepEqual(vertices(g),initial)
  }
  w.atmosphere.birds=0
  assert(!survey(w,land).some(s=>s.kind==='birds'||s.kind==='flock'))
})


test('Bird density follows activity, keeps paths apart and honors legacy settings',()=>{
  const cam=camera()
  const sites=Array.from({length:20},(_,i)=>({
    kind:'birds',species:['parrot','bird','eagle','gull','seagull'][i%5],
    p:[(i%5-2)*2,(Math.floor(i/5)-1.5)*2],seed:i/20,y:1,reach:.52
  }))
  sites.push({...sites[0],p:[0,0]},{...sites[1],p:[.1,0]})
  const pick=(options,low)=>visibleSites(sites,cam,950,{...defaults,...options},low).active
  for(const low of [true,false])for(const activity of [1,2,3]){
    const selection=pick({activity},low)
    assert.equal(selection.length,(low?[2,3,4]:[3,5,8])[activity-1])
    assert.deepEqual(selection,pick({activity},low))
    assert(new Set(selection.map(s=>s.species)).size>1)
    for(const a of selection)for(const b of selection)if(a!==b){
      assert(Math.hypot(a.p[0]-b.p[0],a.p[1]-b.p[1])>1)
    }
    assert.equal(pick({activity,birds:1},low).length,1)
    assert.equal(pick({activity,birds:0},low).length,0)
    assert.equal(pick({activity,wildlife:false},low).length,0)
  }
  assert.equal(pick({activity:0},false).length,0)
})
