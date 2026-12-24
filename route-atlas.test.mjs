import test from 'node:test'
import assert from 'node:assert/strict'
import {changedRoutes,overlayBounds,routeAtlas} from './dist/route-atlas.js'
import {CanvasTexture} from './dist/lib/three.module.min.js'

const empty={lanes:[],plazas:[],tracks:[],fields:[]}
function mask(left,top,width,height,points){
  const data=new Uint8ClampedArray(width*height*4)
  for(const [x,y,color] of points)data[4*((y-top)*width+x-left)+2]=color
  return {image:{data},pixels:{left,top,width,height,data}}
}

test('Route differences include removals and new ink across shifted crop boundaries',()=>{
  const a=mask(50,20,100,50,[[51,21,22],[110,41,210],[130,42,23]])
  const b=mask(30,25,100,30,[[110,41,210],[49,40,255]])
  assert.deepEqual(changedRoutes(a.pixels,b.pixels),{left:49,top:21,width:82,height:22})
  assert.equal(changedRoutes(a.pixels,structuredClone(a.pixels)),undefined)
  assert.deepEqual(changedRoutes(a.pixels,undefined),{left:50,top:20,width:100,height:50})
  const c=structuredClone(a)
  c.pixels.data[6]=11
  assert.deepEqual(changedRoutes(a.pixels,c.pixels),{left:51,top:20,width:1,height:1})
})

test('Farm entrances, plazas, river mouths and fresh lava are inside the upload',()=>{
  const fields=[{poly:[[0,0]],edges:[],gate:{approach:[[-5,0],[0,0]]}}]
  const plan={...empty,fields,plazas:[{center:[0,-6],r:1}]}
  const mouths=[{samples:[{x:0,z:5,width:.1}],outlet:{reach:1}}]
  const p=overlayBounds(3072,plan,mouths,[[{x:0,z:0},{x:3,z:0,contact:{x:8,z:0}}]])
  assert(p.left<27*48&&p.top<25*48)
  assert(p.left+p.width>40*48&&p.top+p.height>38*48)
  assert.equal(overlayBounds(3072,empty,[],[]),undefined)
})

test('An atlas reuses its mask, merges unrendered edits and erases the last route',t=>{
  const copies=[],restores=[],draws=[]
  const ctx={setTransform(){},clearRect(){},putImageData(...args){restores.push(args)}}
  const previous=globalThis.document
  t.after(()=>{globalThis.document=previous})
  globalThis.document={createElement:()=>({getContext:()=>({drawImage(...args){draws.push(args)}})})}
  const canvas={width:3072,height:3072}
  const tex=new CanvasTexture(canvas),atlas=routeAtlas(tex,ctx)
  let active=1
  const renderer={state:{activeTexture:unit=>{active=unit}},getContext:()=>({TEXTURE0:0}),
    copyTextureToTexture(src,dest,box,offset){
    assert.equal(active,0)
    active=1
    assert.equal(dest,tex)
    copies.push([offset.x,offset.y,src.image.width,src.image.height])
  }}
  function routes(value,plan=empty){
    atlas.begin()
    atlas.capture(value)
    atlas.commit(plan,[],[])
  }
  const a=mask(11,14,150,50,[[40,20,1]])
  routes(a)
  tex.onUpdate()
  const version=tex.version
  routes(mask(11,14,150,50,[[42,21,2]]))
  routes(mask(11,14,150,50,[[50,23,2]]))
  atlas.upload(renderer)
  assert.deepEqual(copies,[[40,3048,11,4]])
  assert.deepEqual(draws[0].slice(1,5),[40,20,11,4])
  assert.equal(version,tex.version)
  routes(mask(11,14,150,50,[[50,23,2]]))
  atlas.upload(renderer)
  assert.equal(copies.length,1)
  routes(a,{...empty,lanes:[[[0,0],[1,0]]]})
  atlas.upload(renderer)
  atlas.begin(true)
  assert.equal(restores[0][0],a.image)
  atlas.commit(empty,[],[])
  atlas.upload(renderer)
  routes({})
  atlas.upload(renderer)
  assert.deepEqual(copies.at(-1),[11,3008,150,50])
  routes({})
  atlas.upload(renderer)
  assert.equal(copies.length,4)
})

test('Worker clearance uses the exact changed rows at a nonzero crop origin and ignores color-only edits',async()=>{
  const {changedClearance}=await import('./dist/route-mask.js')
  const a=mask(100,80,128,48,[]).pixels,b=structuredClone(a)
  a.scale=b.scale=16
  const alpha=(x,y)=>4*((y-80)*128+x-100)+3
  a.data[alpha(118,95)]=16
  b.data[alpha(118,95)]=15
  b.data[alpha(214,95)]=255
  b.data[alpha(146,99)-1]=128
  const box=changedRoutes(a,b)
  assert.deepEqual(box,{left:118,top:95,width:97,height:5})
  const marks=[]
  changedClearance(a,b,(x,z,r)=>marks.push([x,z,r]),box)
  assert.equal(marks.length,2)
  for(const i of [118,214]){
    assert(marks.some(([x,z,r])=>Math.abs(x-(i/16-32))<=r&&Math.abs(z-(95/16-32))<=r))
  }
})
