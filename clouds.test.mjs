import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,grids,validate,center,key,hex,inGrid,gridExtent,root} from './dist/world.js'
import {historyChange} from './dist/history-change.js'
import {atmospherePanel} from './dist/atmosphere-settings.js'
import {cloudBanks,cloudField} from './dist/cloud-banks.js'
import {cloudLayer} from './dist/cloud-layer.js'
import {cloudMarks,drawClouds} from './dist/cloud-ink.js'
import {Scene,PerspectiveCamera} from './dist/lib/three.module.min.js'
import {framing} from './dist/regional-map.js'

function camera(pitch=.92,d=40){
  const cam=new PerspectiveCamera(32,1.6,.2,350)
  cam.position.set(0,d*Math.sin(pitch),d*Math.cos(pitch))
  cam.lookAt(0,0,0);cam.updateMatrixWorld()
  return cam
}
test('Water alone stays clear. A first island, sea volcano or ice activates distant clouds',()=>{
  for(const grid of Object.keys(grids)){
    const w=generate(737,'blank',grid)
    assert.deepEqual(cloudBanks(w),[])
    w.cells={'0,0':7,'-1,1':19,'0,-1':18,'1,1':20}
    assert.deepEqual(cloudBanks(w),[])
    for(const id of [0,17,52]){
      w.cells['0,0']=id
      const banks=cloudBanks(w)
      // On Pocket the protected cells can partially clear every edge.
      assert(banks.some(b=>b.amount>=(grid==='pocket'?.99:1)))
      assert(banks.length<400)
      assert.equal(new Set(banks.map(b=>b.id)).size,banks.length)
      for(const b of banks)if(b.amount)assert(Math.hypot(b.x,b.z)>b.radius+1.7)
    }
    w.cells['0,0']=7
    w.features={'0,0':{volcano:true}}
    assert(cloudBanks(w).length)
  }
})
test('Painting and undo change only nearby banks, with stable sizes and silhouettes elsewhere',()=>{
  const w=generate(72,'blank')
  w.cells['0,0']=0
  const initial=cloudBanks(w)
  const b=initial.find(b=>b.amount===1&&Math.abs(b.x)<12&&Math.abs(b.z)<10)
  const qr=hex(b.x,b.z),[x,z]=center(...qr)
  w.cells[key(...qr)]=3
  const next=cloudBanks(w)
  assert.equal(next.find(a=>a.id===b.id).amount,0)
  for(const [i,a] of next.entries()){
    assert(a.amount<=initial[i].amount)
    if(Math.hypot(a.x-x,a.z-z)>13)assert.deepEqual(a,initial[i])
  }
  delete w.cells[key(...qr)]
  assert.deepEqual(cloudBanks(w),initial)
})
test('Default-on cloud preference survives map files and undo without a terrain update',()=>{
  const w=generate()
  assert.match(atmospherePanel(),/id="air-clouds" checked/)
  assert.doesNotMatch(atmospherePanel({clouds:false}),/id="air-clouds" checked/)
  const off=validate(JSON.parse(JSON.stringify({...w,atmosphere:{clouds:false}})))
  assert.deepEqual(historyChange(w,off),{layer:'metadata',atmosphere:true})
  assert.deepEqual(cloudBanks(off),[])
  assert.deepEqual(cloudBanks({...w,atmosphere:{activity:0}}),[])
  assert.throws(()=>validate({...w,atmosphere:{clouds:'false'}}))
})
test('Two shared batches roll in, pause for a still PNG, honor reduced motion and clear after edits',()=>{
  const w=generate(931,'blank'),scene=new Scene(),cam=camera()
  const layer=cloudLayer(scene)
  assert.equal(layer.prepare(w,cam,0,1),false)
  assert.equal(scene.children.length,0)
  w.cells['0,0']=0
  assert(layer.prepare(w,cam,1,2))
  assert.equal(scene.children.length,2)
  const [puffs,shadows]=scene.children
  assert(puffs.geometry.instanceCount>shadows.geometry.instanceCount*8)
  assert.equal(puffs.geometry.attributes.position.count,42)
  const change=puffs.geometry.attributes.change
  assert.equal(change.getX(0),0)
  assert(layer.update(3))
  const version=change.data.version
  layer.prepare(w,cam,1,3)
  assert.equal(change.data.version,version)
  for(const angle of [.35,.92,Math.PI/2]){
    assert(layer.prepare(w,camera(angle),1,0,false,true))
    assert.equal(change.getX(0),change.getY(0))
    assert.equal(puffs.material.uniforms.wind.value,0)
  }
  assert(layer.prepare(w,cam,1,4))
  assert(layer.update(4))
  assert(layer.update(9))
  assert(!layer.update(40))
  assert(layer.rolling)
  w.cells['6,0']=0
  layer.prepare(w,cam,2,41)
  assert(layer.update(41.3))
  assert(!layer.update(42))
  layer.prepare(w,cam,2,42,true)
  assert.equal(puffs.material.uniforms.wind.value,0)
  assert(!layer.update(0))
  w.cells={}
  assert(!layer.prepare(w,cam,3,43))
  assert(scene.children.every(m=>!m.visible))
})
test('Illustrations reuse projected banks and leave room for the border and compass',()=>{
  const w=generate(931,'blank'),{project,width,height}=framing({cam:camera(),W:1600,H:1000})
  const marks=()=>cloudMarks(w,project,width,height)
  assert.deepEqual(marks(),[])
  w.cells['0,0']=1
  const clouds=marks()
  assert(clouds.length>5)
  assert.deepEqual(marks(),clouds)
  const positions=[]
  const c=new Proxy({translate:(x,y)=>positions.push([x,y])},{get:(o,k)=>o[k]??(()=>{})})
  drawClouds(c,{clouds,width,height,sea:[]},{paper:'#faf4e3',ink:'#000000'},true,null,true)
  assert(positions.length)
  for(const [x,y] of positions){
    assert(x>24&&x<width-24&&y>24&&y<height-24)
    assert(Math.hypot(x-96,y-height+96)>82)
  }
  w.atmosphere={clouds:false}
  assert.deepEqual(marks(),[])
})
test('Larger banks keep a wider clearing and stay within both instance buffers on every grid',()=>{
  for(const grid of Object.keys(grids)){
    for(const seed of [1,315,931]){
      const w=generate(seed,'blank',grid)
      w.cells['0,0']=0
      const banks=cloudBanks(w)
      assert(banks.length<=400)
      if(grid!=='standard')continue
      // The outer padded rows are gone. Check density along the actual edge.
      const rim=banks.filter(b=>b.rim>=.9)
      assert(rim.length>40)
      assert(rim.reduce((sum,b)=>sum+b.radius,0)/rim.length>2.75)
      for(const b of banks){
        if(b.amount>0)assert(Math.hypot(b.x,b.z)>b.radius+4.5)
        if(b.rim>=.9)assert(banks.some(p=>p!==b&&Math.hypot(p.x-b.x,p.z-b.z)<6.5))
      }
    }
  }
})
test('Water brushes, edits over automatic water, offshore labels and routes displace the front',()=>{
  const w=generate(931,'blank')
  w.cells['0,0']=0
  const initial=cloudBanks(w)
  const bank=initial.find(b=>b.amount===1&&Math.abs(b.x)<16&&Math.abs(b.z)<8)
  const qr=hex(bank.x,bank.z),k=key(...qr),[x,z]=center(...qr)
  const amount=()=>cloudBanks(w).find(b=>b.id===bank.id).amount
  for(const id of [7,18,19,20]){
    w.cells[k]=id
    assert.equal(amount(),0)
  }
  w.autoWater={[k]:20}
  const manual={...w,autoWater:undefined}
  assert.deepEqual(historyChange(w,manual),{layer:'metadata',clouds:true})
  assert.equal(cloudBanks(manual).find(a=>a.id===bank.id).amount,0)
  assert.equal(amount(),1)
  for(const feature of [{icebergs:{kind:1,count:2}},{bed:{kelp:[1]}}]){
    w.features={[k]:feature}
    assert.equal(amount(),0)
  }
  delete w.features
  w.labels=[{x,z}]
  assert.equal(amount(),0)
  const restored={...w,labels:[]}
  assert.equal(historyChange(w,restored).clouds,true)
  delete w.labels
  w.paths=[{type:'Road',points:[[x,z-14],[x,z+14]]}]
  assert.equal(amount(),0)
  w.paths=[]
  assert.deepEqual(cloudBanks(w),initial)
})
test('Depth-only brush edits and label moves refresh visible banks without a scenery rebuild',()=>{
  const w=generate(931,'blank'),scene=new Scene(),cam=camera(.92,60)
  const land={reefHabitat:{}},layer=cloudLayer(scene,land)
  w.cells['0,0']=0
  const b=cloudBanks(w).find(b=>b.amount===1&&Math.abs(b.x)<15&&Math.abs(b.z)<10)
  const k=key(...hex(b.x,b.z))
  function visible(){
    layer.prepare(w,cam,1,1,true)
    const g=scene.children[1].geometry
    for(let i=0;i<g.instanceCount;i++){
      const a=g.attributes.bank
      if(Math.hypot(a.getX(i)-b.x,a.getZ(i)-b.z)<.001)return true
    }
    return false
  }
  assert(visible())
  w.cells[k]=18
  land.reefHabitat={}
  assert(!visible())
  delete w.cells[k]
  land.reefHabitat={}
  assert(visible())
  w.labels=[{x:b.x,z:b.z}]
  assert(!visible())
  w.labels=[{x:0,z:0}]
  assert(visible())
})

test('Clouds approach horizontally from both sides without crossing protected sea or land',()=>{
  const w=generate(931,'blank')
  w.cells={'0,0':0,'11,3':20,'-10,-2':18}
  const sites=Object.keys(w.cells).map(k=>center(...k.split(',').map(Number)))
  const banks=cloudBanks(w,()=>true).filter(b=>b.amount>0)
  const tones=new Set()
  const edge=gridExtent(w)[0]-root/2-.01
  let left=0,right=0,blocked=0
  for(const b of banks){
    const start=b.x+b.travel
    if(start<-edge&&b.travel<0)left++
    else if(start>edge&&b.travel>0)right++
    else if(Math.abs(start)<edge&&b.travel)blocked++
    assert(b.travel*b.x>=0)
    for(const [x,z] of sites){
      const nearest=Math.max(Math.min(start,b.x),Math.min(Math.max(start,b.x),x))
      assert(Math.hypot(nearest-x,b.z-z)>=4.5+b.radius*Math.sqrt(b.amount)-1e-6)
    }
    tones.add(Math.floor(5*b.tone))
  }
  assert(left>50&&right>50&&blocked>0)
  assert.equal(tones.size,5)
  assert(Math.max(...banks.map(b=>b.radius))/Math.min(...banks.map(b=>b.radius))>3)
})
test('Flights persist across edits. Billows evolve at different rates around fixed centers without geometry uploads',()=>{
  const w=generate(931,'blank'),cam=camera(),scene=new Scene(),layer=cloudLayer(scene)
  w.cells={'0,0':0}
  layer.prepare(w,cam,1,1)
  const [puffs,bases]=scene.children
  const {bank,breeze,change}=bases.geometry.attributes
  function snapshot(){
    return Array.from({length:bases.geometry.instanceCount},(_,i)=>
      [bank.getX(i),bank.getZ(i),change.getZ(i),change.getW(i),breeze.getX(i)])
  }
  const initial=snapshot()
  assert(initial.some(b=>b[4]<-2)&&initial.some(b=>b[4]>2))
  const upload=bank.data.version
  w.cells['0,0']=3
  layer.prepare(w,cam,2,5)
  assert.equal(bank.data.version,upload)
  assert.deepEqual(snapshot(),initial)
  layer.prepare(w,cam,2,45)
  const settled=snapshot(),version=bank.data.version
  assert(settled.every(b=>b[4]===0))
  assert(layer.rolling)
  const rates=new Set(settled.map((_,i)=>breeze.getW(i)))
  assert(rates.size>10)
  for(const rate of rates)assert(2*Math.PI/rate>150&&2*Math.PI/rate<270)
  for(const second of [46,89,201,411]){
    layer.update(second)
    assert.equal(puffs.material.uniforms.time.value,second)
    assert.equal(bank.data.version,version)
    assert.deepEqual(snapshot(),settled)
  }
  layer.prepare(w,cam,2,412,true)
  assert(!layer.rolling)
  assert.equal(puffs.material.uniforms.time.value,0)
})

function instances(scene){
  return scene.children.map(({geometry:g})=>{
    const data=g.attributes.bank.data
    return data.array.slice(0,g.instanceCount*data.stride)
  })
}

test('Panning a fully framed map reuses buffers. Turning it only reorders puffs',()=>{
  const w=generate(931,'blank'),cam=camera(.92,220),scene=new Scene(),layer=cloudLayer(scene)
  w.cells['0,0']=0
  layer.prepare(w,cam,1,0,true)
  const versions=()=>scene.children.map(m=>m.geometry.attributes.bank.data.version)
  const initial=versions()
  cam.position.x=3
  cam.updateMatrixWorld()
  layer.prepare(w,cam,1,1,true)
  assert.deepEqual(versions(),initial)
  cam.position.x=0
  cam.position.z*=-1
  cam.lookAt(0,0,0)
  cam.updateMatrixWorld()
  layer.prepare(w,cam,1,2,true)
  assert.deepEqual(versions(),[initial[0]+1,initial[1]])
})

test('Cached order and visibility match a fresh view after panning, zoom, rotation and edits',()=>{
  const w=generate(315,'blank'),scene=new Scene(),layer=cloudLayer(scene)
  w.cells['0,0']=0
  for(const [x,pitch,d] of [[0,.92,65],[8,.92,65],[8,.92,15],[-15,.45,33],[0,.92,65],[0,.92,100]]){
    const cam=camera(pitch,d),fresh=new Scene()
    cam.position.x=x
    cam.updateMatrixWorld()
    w.labels=[{x:x+8,z:10}]
    layer.prepare(w,cam,1,0,true)
    cloudLayer(fresh).prepare(w,cam,1,0,true)
    assert.deepEqual(instances(scene),instances(fresh))
  }
})

test('Idle animation retires departing clouds without waiting for another camera change',()=>{
  const w=generate(931,'blank'),cam=camera(.92,80),scene=new Scene(),layer=cloudLayer(scene)
  w.cells['0,0']=0
  layer.prepare(w,cam,1,0)
  layer.update(60)
  const initial=scene.children[1].geometry.instanceCount
  w.cells['10,0']=0
  layer.prepare(w,cam,2,61)
  assert(layer.update(61.1))
  assert(!layer.update(63))
  assert(scene.children[1].geometry.instanceCount<initial)
  const fresh=new Scene()
  cloudLayer(fresh).prepare(w,cam,2,63,true)
  assert.deepEqual(instances(scene),instances(fresh))
  const buffer=scene.children[0].geometry.attributes.bank.data,version=buffer.version
  layer.update(70)
  layer.prepare(w,cam,2,71)
  assert.equal(buffer.version,version)
})

test('Repainting the same protected hex skips placement. Moving protection recomputes travel',()=>{
  const w=generate(931,'blank'),field=cloudField()
  w.cells={'0,0':0,'9,0':7}
  assert.deepEqual(field(w,()=>true),cloudBanks(w,()=>true))
  w.cells['0,0']=3
  assert.equal(field(w,()=>assert.fail('Retraced a flight')),null)
  delete w.cells['9,0']
  w.cells['-9,0']=7
  assert.deepEqual(field(w,()=>true),cloudBanks(w,()=>true))
  w.cells['0,0']=7
  assert.deepEqual(field(w),[])
  w.cells['0,0']=0
  assert.deepEqual(field(w),cloudBanks(w))
})

test('Horizontal flight bounds retain every bank that can enter the view',()=>{
  const w=generate(931,'blank')
  w.cells['0,0']=0
  for(const pitch of [.35,.92,1.56]){
    const cam=camera(pitch),scene=new Scene(),layer=cloudLayer(scene)
    layer.prepare(w,cam,0,0)
    const active=scene.children[1].geometry
    const start=new Set()
    for(let i=0;i<active.instanceCount;i++){
      const a=active.attributes.bank
      start.add(a.getX(i)+','+a.getZ(i))
    }
    layer.update(100)
    for(let i=0;i<active.instanceCount;i++){
      const a=active.attributes.bank
      assert(start.has(a.getX(i)+','+a.getZ(i)))
    }
  }
})

test('Cloud centers stay over editable hexes throughout arrival while lobes can overhang',()=>{
  for(const grid of Object.keys(grids)){
    let overlaps=0,flights=0
    for(const seed of [1,72,315,737,931]){
      const w=generate(seed,'blank',grid)
      w.cells['0,0']=0
      const [width,height]=gridExtent(w)
      for(const b of cloudBanks(w,()=>true)){
        assert(inGrid(w,...hex(b.x,b.z)))
        if(!b.amount)continue
        if(Math.min(width-Math.abs(b.x),height-Math.abs(b.z))<b.radius*Math.sqrt(b.amount))overlaps++
        if(!b.travel)continue
        flights++
        const steps=Math.ceil(Math.abs(b.travel)*8)
        for(let i=0;i<=steps;i++){
          const x=b.x+b.travel*i/steps
          assert(inGrid(w,...hex(x,b.z)),grid+' '+seed+' '+b.id)
        }
      }
    }
    assert(overlaps>0,grid)
    assert(flights>0,grid)
  }
})
