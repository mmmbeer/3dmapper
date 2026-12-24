import {seaCorners} from './dist/export-view.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from './dist/lib/three.module.min.js'
import {setup} from './worker-fixture.mjs'
import {generate} from './dist/world.js'
import {contours,framing,regionalMap} from './dist/regional-map.js'
import {illustrate,pigments} from './dist/engraving.js'

function viewOf(land,W=1400,H=840,yaw=.52,pitch=.89,d=42){
  const cam=new PerspectiveCamera(32,W/H,.2,350)
  cam.setViewOffset(W,H,W>800?-100:0,W>800?-14:55,W,H)
  const target=new Vector3(1,0,.5)
  cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    .multiplyScalar(d).add(target)
  cam.lookAt(target)
  cam.updateMatrixWorld()
  return {cam,W,H,land}
}

test('Export preserves projected focus, offset, rotation and aspect ratio on both screen orientations',()=>{
  for(const [W,H,yaw,tilt,d] of [[1400,840,.52,.92,42],[390,756,-1.39,.35,54],[864,864,2.2,1.565,7]]){
    const view=viewOf(null,W,H,yaw,tilt,d)
    const {width,height,north,project}=framing(view)
    assert.ok(Math.abs(north-yaw)<1e-8)
    assert.ok(Math.abs(width/height-W/H)<1e-8)
    assert.equal(Math.max(width,height),1600)
    for(const [x,y,z] of [[1,0,.5],[2,.5,-1],[0,1.25,.4]]){
      const a=new Vector3(x,y,z).project(view.cam),p=project(x,z,y)
      assert.ok(Math.abs(p.x/width-(1+a.x)/2)<1e-8)
      assert.ok(Math.abs(p.y/height-(1-a.y)/2)<1e-8)
    }
  }
})

test('Coast contours keep an inland hole and a detached island, including a sparse lake',()=>{
  const n=12,depth=new Float32Array((n+1)**2).fill(1)
  for(let i=2;i<=7;i++)for(let j=2;j<=7;j++)depth[i+j*13]=-1
  depth[4*13+4]=1
  depth[10*13+10]=-1
  const point=(x,y,h)=>({x,y,h,visible:true})
  const rings=contours(n,depth,0,point)
  assert.equal(rings.length,3)
  const lake=contours(n,depth,0,point,.58,[140])
  assert.equal(lake.length,1)
  assert.equal(lake[0].length,6)
  assert.ok(lake[0].every(p=>p.h===.58&&p.x>0&&p.y>0))
})

test('Illustration uses the current solved geography and leaves editor state untouched',async t=>{
  const {land,run,sent}=setup(t),world=generate()
  world.labels=[{text:'Whitewater',x:1,z:.5},{text:'Off sheet',x:29,z:-29}]
  await run(()=>land.rebuild(world))
  const view=viewOf(land),before=JSON.stringify(world),calls=sent.length
  const first=regionalMap(world,view)
  assert.ok(first.sea.length>3&&first.ridges.length>0)
  for(const type of ['oak','pine','peak','hill'])assert.ok(first.marks.some(m=>m.type===type),type)
  assert.ok(first.roads.length>=4&&first.rivers.length>20&&first.bridges.length>0)
  assert.ok(first.water.some(m=>m.id===20))
  assert.ok(first.places.some(p=>p.type==='City'))
  assert.deepEqual(first.labels.map(l=>l.text),['Whitewater'])
  assert.deepEqual(regionalMap(world,view),first)
  const ctx=document.createElement('canvas').getContext('2d'),names=[]
  ctx.createLinearGradient=ctx.createRadialGradient=()=>({addColorStop(){}})
  ctx.createImageData=(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
  ctx.measureText=()=>({width:85})
  ctx.fillText=text=>names.push(text)
  const canvas={getContext:()=>ctx}
  let cloudReads=0
  const marks=first.clouds
  Object.defineProperty(first,'clouds',{get(){cloudReads++;return marks}})
  illustrate(canvas,first,pigments)
  assert.ok(cloudReads>0)
  cloudReads=0
  assert.deepEqual(names,['N','Whitewater'])
  assert.equal(canvas.width,3200)
  assert.equal(canvas.height,1920)
  illustrate(canvas,first,{...pigments,ink:'#202020'},{labels:false,frame:false,clouds:false})
  assert.equal(cloudReads,0)
  illustrate(canvas,first,pigments,{style:'survey',labels:false,frame:false,clouds:true})
  assert.ok(cloudReads>0)
  assert.deepEqual(names,['N','Whitewater'])
  assert.equal(JSON.stringify(world),before)
  assert.equal(sent.length,calls)
})

test('A pending edit exports the latest terrain, even without models or paths',t=>{
  const {land}=setup(t)
  const w=generate(23,'blank'),view=viewOf(land)
  land.rebuild(w)
  const ocean=regionalMap(w,view)
  assert.equal(ocean.sea.length,0)
  assert.equal(ocean.marks.length,0)
  w.cells['0,0']=0
  w.features={'0,0':{peaks:2,groves:8,landscape:{ridge:[0,1,0,0,0,0,0,0]}}}
  land.rebuild(w)
  const edited=regionalMap(w,view)
  assert.ok(edited.sea.length>0)
  for(const type of ['peak','ridge'])assert.ok(edited.marks.some(m=>m.type===type))
  assert.equal(land.pending,false)
})

import {drawScale,hexLines,ruler} from './dist/print-scale.js'
import {inkColors} from './dist/black-ink.js'

test('Grid follows projected hex corners and the center scale honors custom miles, tilt, rotation and zoom',()=>{
  for(const [w,h,yaw,pitch,d] of [[1400,840,.52,.92,42],[390,756,-1.39,.35,54],[864,864,2.2,1.565,7]]){
    const view=viewOf(null,w,h,yaw,pitch,d)
    const {width,height,project}=framing(view)
    const grid=[...hexLines(project,width,height,seaCorners(view.cam))]
    const a=project(0,-1),b=project(Math.sqrt(3)/2,-.5)
    const matches=grid.filter(([x,y,u,v])=>Math.hypot(x-a.x,y-a.y,u-b.x,v-b.y)<1e-7)
    assert.equal(matches.length,1)
    for(const hexMiles of [1,6.5,60,500]){
      const bar=ruler(view,{hexMiles},width,height)
      const distance=bar.miles*Math.sqrt(3)/hexMiles
      const ray=new Vector3(0,0,.5).unproject(view.cam).sub(view.cam.position)
      const center=ray.multiplyScalar(-view.cam.position.y/ray.y).add(view.cam.position)
      const right=new Vector3(1,0,0).applyQuaternion(view.cam.quaternion)
      const end=center.clone().addScaledVector(right,distance).project(view.cam)
      assert.ok(Math.abs(end.x*width/2-bar.length)<1e-6)
      assert.equal(bar.hexMiles,hexMiles)
      assert.ok(bar.length>0&&bar.length<width*.5)
    }
  }
})

test('Ink redraws the same map without watercolor gradients and keeps accented names and scale text',async t=>{
  const {land,run}=setup(t),world=generate()
  world.hexMiles=30
  world.labels=[{text:'Green Hills',x:0,z:0},{text:'Sûr Haven',x:1,z:.5}]
  await run(()=>land.rebuild(world))
  const m=regionalMap(world,viewOf(land))
  const ctx=document.createElement('canvas').getContext('2d'),names=[]
  let strokes=0
  ctx.createLinearGradient=ctx.createRadialGradient=()=>assert.fail('Watercolor wash leaked into the ink map')
  ctx.createImageData=(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
  ctx.measureText=()=>({width:108})
  ctx.stroke=path=>{if(path instanceof Path2D)strokes++}
  ctx.fillText=text=>names.push(text)
  const canvas={getContext:()=>ctx}
  illustrate(canvas,m,inkColors,{style:'ink',grid:true,scale:true})
  assert.ok(strokes>12)
  assert.deepEqual(names,['N','0',m.ruler.miles+' mi','30 mi / hex','Sûr Haven'])
  names.length=0;strokes=0
  illustrate(canvas,m,inkColors,{style:'ink',labels:false,frame:false})
  assert.deepEqual(names,[])
  assert.equal(strokes,0)
})

test('A scale bar shifts left when the bottom-right corner has a peninsula',()=>{
  const ctx=new Proxy({},{get:()=>()=>{}})
  const m={width:1420,height:810,marks:[],labels:[],places:[],sea:[],ruler:{length:200,miles:50,hexMiles:10}}
  const initial=drawScale(ctx,m,inkColors,true)
  m.sea.push([{x:1300,y:735}])
  const moved=drawScale(ctx,m,inkColors,true)
  assert.ok(initial.right>1300&&initial.left<1300)
  assert.ok(moved.right<1300&&moved.left>178)
  assert.equal(moved.right-moved.left,initial.right-initial.left)
})

test('A wider mountain hex exports the smaller summits in the regenerated terrain',async t=>{
  const {land,run}=setup(t),world=generate(379,'blank')
  world.cells['0,0']=3
  const view=viewOf(land,1400,840,0,1.4,14)
  async function peaks(hexMiles){
    world.hexMiles=hexMiles
    await run(()=>land.rebuild(world))
    return regionalMap(world,view).marks.filter(m=>m.type==='peak')
  }
  const before=await peaks(60),wide=await peaks(120)
  assert.equal(wide.length,4)
  assert(wide.length>before.length)
  assert(Math.max(...wide.map(m=>m.size))<Math.max(...before.map(m=>m.size)))
  assert.deepEqual(await peaks(60),before)
})

test('A ridge hides only the middle of a lava flow, reversing the camera reveals it',t=>{
  const {land}=setup(t),world=generate(47,'blank')
  land.rebuild(world)
  land.finishPending()
  // A low strip of lava runs east to west, with an intervening ridge
  // to its south. There is no mountain stamp to mask the line.
  const surface=Object.create(land,{
    flows:{value:[[{x:-1,z:0,level:.3},{x:-.8,z:0},{x:1,z:0}]]},
    elevation:{value:(x,z)=>Math.abs(x)<.35&&Math.abs(z-1)<.25?1.6:.15}
  })
  const {fields,n}=land.cartography()
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    fields.base[j*(n+1)+i]=surface.elevation(64*i/n-32,64*j/n-32)
  }
  const view=viewOf(surface,1200,800,0,.45,12)
  function draw(z){
    view.cam.position.set(0,6,z)
    view.cam.lookAt(0,0,0)
    view.cam.updateMatrixWorld()
    return regionalMap(world,view).lava[0]
  }
  const south=draw(12)
  assert.equal(south[0].y,framing(view).project(-1,0,.312).y)
  assert.ok(south[0].visible&&south.at(-1).visible)
  assert.ok(!south[Math.floor(south.length/2)].visible)
  assert.ok(draw(-12).every(p=>p.visible))
  assert.ok(draw(0).every(p=>p.visible))
})
