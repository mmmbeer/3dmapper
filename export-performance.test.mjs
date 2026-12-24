import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {generate} from './dist/world.js'
import {plateCache,regionalMap} from './dist/regional-map.js'
import {prepareDraft} from './dist/export-draft.js'
import {sightBounds,terrainSight} from './dist/export-depth.js'
import {artwork,pigments} from './dist/engraving.js'
import {illustrationPlan} from './dist/illustration-plan.js'
import {proofLayers} from './dist/proof-layers.js'

test('Resizing at fixed aspect reuses the plate. Moving the same camera refreshes visibility only',async t=>{
  const {land,run,sent}=setup(t),world=generate()
  await run(()=>land.rebuild(world))
  const jobs=sent.length,cam=new PerspectiveCamera(32,1.6,.2,350)
  cam.position.set(13,18,28);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const shot={cam,W:1600,H:1000,land}
  const shared={},project=plateCache(world,shared)
  let samples=0,reads=0
  const {elevation,cartography}=land
  land.elevation=(x,z)=>{samples++;return elevation(x,z)}
  land.cartography=()=>{reads++;return cartography()}
  const first=project(shot)
  const {bounds,roads,coast,lakes}=shared
  assert(samples>0&&bounds.cells&&roads.length)
  samples=0
  assert(project({...shot,W:3200,H:2000})===first)
  assert.equal(samples,0)
  const draft=prepareDraft(world,land,shared)
  assert(draft.coast===coast&&draft.lakes===lakes)
  cam.position.set(-15,17,-24);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const second=project(shot)
  assert(second!==first&&shared.bounds===bounds&&shared.roads===roads)
  assert.equal(reads,1)
  const fresh=regionalMap(world,shot)
  for(const key of ['rivers','roads','bridges','lava','marks','sea','lakes','places','terrainLines'])
    assert.deepEqual(second[key],fresh[key],key)
  cam.fov=22;cam.updateProjectionMatrix()
  assert(project(shot)!==second)
  assert.equal(sent.length,jobs)
})

test('Ray tests skip empty space without skipping a raised road between grid corners',()=>{
  const base=new Float32Array(65*65),xyz=new Float32Array(12)
  base[0]=3
  xyz[1]=1.7
  let samples=0
  const patch={cache:new Map([[33*64+32,0]]),div:1,xyz}
  const land={snapshot:()=>({getY:()=>0,surface:{patch}}),
    elevation(x,z){samples++;return z>=1&&z<2&&x>=0&&x<1?1.7:0}}
  const bounds=sightBounds(land,base,64)
  assert.equal(bounds.cells[0],3)
  for(const z of [12,-12]){
    const view={land,cam:{position:{x:.2,y:6,z}}}
    const rays=limits=>{
      const hidden=terrainSight(view,base,1,limits)
      samples=0
      return Array.from({length:81},(_,i)=>hidden((i-40)/10,0,.02))
    }
    const expected=rays(),full=samples,actual=rays(bounds)
    assert.deepEqual(actual,expected)
    assert.equal(actual[42],z>0)
    assert(samples<full/10)
  }
})

const context=methods=>new Proxy(methods,{get:(o,k)=>o[k]??(()=>{})})
test('Recoloring reuses silhouettes, river cuts and town masks. Partial picks cannot prime the cache',()=>{
  let reads=0
  const c=context({getTransform(){reads++;return {}},createLinearGradient:()=>({addColorStop(){}})})
  const [a,b]=[0,240].map(x=>({x,y:100,scale:50,front:-1,visible:true}))
  const m={width:240,height:200,seed:1,water:[],wash:[],ridges:[],fieldsOnMap:[],
    sea:[[[0,0],[240,0],[240,200],[0,200]].map(([x,y])=>({x,y}))],
    lakes:[],rivers:[{a,b,size:9}],roads:[],bridges:[],labels:[],lava:[],
    marks:[{type:'volcano',x:120,y:155,size:86,rise:104,front:0,s:10}],
    places:[{type:'Village',x:120,y:100,front:-1,size:26,s:12}]}
  const options={style:'watercolor'}
  artwork(c,m,pigments,options,false,false,{near:()=>false,stamp:()=>pigments})
  artwork(c,m,pigments,options,false,false)
  const plan=illustrationPlan(m,options.style),count=reads
  const runs=plan.masks.rivers(c,m.rivers),cover=plan.seats[0].cover
  assert(count>0&&runs[0].cover.length&&cover.length)
  artwork(c,m,{...pigments,river:'#227799',forest:'#338877'},options,false,false)
  const next=illustrationPlan(m,options.style)
  assert(next===plan&&next.masks.rivers(c,m.rivers)===runs&&next.seats[0].cover===cover)
  assert.equal(reads,count)
  artwork(c,m,pigments,{style:'storybook'},false,true)
  assert(reads>count)
})

test('Only affected layers repaint. Large outputs draw at final size and release scratch canvases',t=>{
  const images=[]
  globalThis.document={createElement(){
    const canvas={getContext:()=>context({canvas})}
    images.push(canvas)
    return canvas
  }}
  t.after(()=>{delete globalThis.document})
  const proof=proofLayers(),m={width:1600,height:1000},c=context({canvas:{width:800,height:500}})
  let plan={style:'illuminated'}
  const colors={...pigments},counts=[0,0]
  function draw(change,expected){
    Object.assign(colors,change)
    for(const [i,name] of ['terrain','foreground'].entries()){
      proof.draw(c,m,plan,colors,{clouds:true,frame:true},name,ctx=>{
        assert.equal(ctx.canvas.width,c.canvas.width)
        counts[i]++
      })
    }
    assert.deepEqual(counts,expected)
  }
  draw({},[1,1])
  draw({grid:'#222222',label:'#838383'},[1,1])
  draw({forest:'#11aa22'},[2,1])
  draw({road:'#778866'},[2,2])
  draw({sand:'#ffee00'},[3,3])
  draw({ink:'#010101'},[4,4])
  plan={...plan}
  draw({},[5,5])
  c.canvas={width:3200,height:2000}
  draw({},[6,6])
  assert.equal(images.length,2)
  assert(images.every(i=>i.width===1&&i.height===1))
})
