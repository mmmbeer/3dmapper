import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from './dist/lib/three.module.min.js'
import {generate,center,key,brush,validate,reroll} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {terrain} from './dist/terrain.js'

function plain(t,seed=931){
  const previous=globalThis.document
  t.after(()=>{globalThis.document=previous})
  globalThis.document={createElement:()=>({getContext:()=>({})})}
  const w=generate(seed,'blank'),land=terrain(new Scene())
  for(const c of brush(0,0,8))w.cells[key(...c)]=0
  function paint(q,r,remove=false){
    const k=key(q,r)
    paintCell(w,k,editCell(w,k,remove?0:3,false,'Land'))
  }
  const mesh=()=>[land.snapshot().array,land.mesh.geometry.attributes.color.array.slice()]
  return {w,land,paint,mesh}
}

test('All six bearings carry a high crest across every shared face',t=>{
  const {w,land,paint}=plain(t,74)
  for(const [q,r] of brush(0,0,1)){
    if(!q&&!r)continue
    for(const k in w.cells)w.cells[k]=0
    for(let j=0;j<=4;j++)paint(q*j,r*j)
    land.ground(w)
    const [dx,dz]=center(q,r)
    const heights=Array.from({length:41},(_,i)=>land.elevation(dx*i/10,dz*i/10))
    for(let i=0;i<40;i+=10){
      const saddle=Math.min(...heights.slice(i,i+11))
      assert(saddle>1.55&&saddle>.67*Math.min(heights[i],heights[i+10]),[q,r,i,saddle])
    }
  }
})

test('Spurs fade into the plain and opposing slopes carve an open valley',t=>{
  const {w,land,paint}=plain(t)
  const row=z=>Array.from({length:41},(_,i)=>land.elevation(i*.25-5,z))
  const mean=a=>a.reduce((s,h)=>s+h,0)/a.length
  land.ground(w)
  const flat=row(3.6)
  for(let q=-4;q<=4;q++)paint(q,0)
  land.ground(w)
  // The shoulder belongs on the high side of the shared edge. The
  // first lowland tile now contains the toe and the open valley floor.
  const flank=row(.6),toe=row(1.25),floor=row(1.5)
  assert(mean(row(0))>mean(row(.4))+.6)
  assert(mean(row(.4))>mean(flank)+.32)
  assert(mean(flank)>mean(toe)+.18&&mean(toe)>.39&&mean(toe)<.52)
  assert(Math.max(...flank)-Math.min(...flank)>.34)
  assert.deepEqual(row(3.6),flat)
  for(let q=-4;q<=4;q++)paint(q,2)
  land.ground(w)
  const valley=row(1.5)
  assert(mean(valley)<mean(floor))
  assert(Math.max(...valley)<.5&&Math.max(...floor)<.5)
  assert(Math.max(...valley)<Math.min(...row(0),...row(3))-.7)
  assert(Math.min(...valley)>.2)
})

test('A fork, a gap, a reroll and a dense range match full reloads in either paint order',t=>{
  const {w,land,paint,mesh}=plain(t)
  land.ground(w)
  const start=mesh()
  function check(changes){
    const saved=JSON.stringify(w)
    land.ground(w,changes)
    assert.equal(JSON.stringify(w),saved)
    const partial=mesh(),copy=validate(JSON.parse(saved))
    copy.cells=Object.fromEntries(Object.entries(copy.cells).reverse())
    land.ground(copy)
    assert.deepEqual(mesh(),partial)
    land.ground(w)
  }
  const fork=[[0,0],[1,0],[2,0],[-1,1],[-2,2],[0,-1],[0,-2]]
  for(const c of fork)paint(...c)
  check(fork)
  const before=land.elevation(0,0)
  paint(0,0,true)
  check([[0,0]])
  assert(land.elevation(0,0)<before-.7)
  const patch=brush(0,0,4)
  for(const c of patch)paint(...c)
  check(patch)
  const original=land.elevation(0,0)
  reroll(w,'0,0')
  check([[0,0]])
  assert.notEqual(land.elevation(0,0),original)
  delete w.variants
  for(const c of patch)paint(...c,true)
  land.ground(w,patch)
  assert.deepEqual(mesh(),start)
})

test('Painted and loaded mountain land agree, with no ridge crossing open water or a crater',t=>{
  const {w,land,paint,mesh}=plain(t)
  for(const q of [-2,-1,1,2])paint(q,0)
  w.cells['0,0']=7
  land.ground(w)
  assert.equal(land.elevation(0,0),0)
  const layered=mesh()
  delete w.features
  for(const q of [-2,-1,1,2])w.cells[key(q,0)]=3
  land.ground(w)
  assert.deepEqual(mesh(),layered)
  w.cells['0,0']=0
  w.features={'0,0':{volcano:true}}
  land.ground(w)
  const crater=land.elevation(0,0)
  for(const q of [-2,-1,1,2])w.cells[key(q,0)]=0
  land.ground(w)
  assert(Math.abs(land.elevation(0,0)-crater)<.05)
})

test('A summit crater preserves the surrounding ridge in all six directions',t=>{
  const {w,land,paint,mesh}=plain(t)
  for(const c of brush(0,0,3))paint(...c)
  const toggle=remove=>paintCell(w,'0,0',editCell(w,'0,0',22,remove))
  land.ground(w)
  const original=mesh()
  const samples=brush(0,0,1).filter(([q,r])=>q||r).flatMap(c=>{
    const [dx,dz]=center(...c)
    return [.4,.5,.6,.7,.8,1,1.5].map(t=>{
      const x=dx*t,z=dz*t
      return [x,z,land.elevation(x,z)]
    })
  })
  toggle(false)
  land.ground(w,[[0,0]])
  for(const [x,z,before] of samples){
    const after=land.elevation(x,z)
    assert(after>=before,[x,z,before,after])
    if(Math.hypot(x,z)>1.6)assert.equal(after,before)
  }
  const [heights,colors]=mesh()
  const middle=(colors.length-3)/2
  assert(colors[middle]>colors[middle+1]&&colors[middle+1]>colors[middle+2])
  const saved=validate(JSON.parse(JSON.stringify(w)))
  land.ground(saved)
  assert.deepEqual(mesh(),[heights,colors])
  land.ground(w)
  toggle(true)
  land.ground(w,[[0,0]])
  assert.deepEqual(mesh(),original)
})

test('Adjacent volcanoes keep separate bowls and a high connecting saddle',t=>{
  const {w,land,paint}=plain(t,74)
  for(let q=-2;q<=3;q++)paint(q,0)
  land.ground(w)
  const saddle=land.elevation(center(1,0)[0]/2,0)
  for(const k of ['0,0','1,0'])paintCell(w,k,editCell(w,k,22))
  land.ground(w,[[0,0],[1,0]])
  assert(land.elevation(center(1,0)[0]/2,0)>=saddle)
  for(const x of [0,center(1,0)[0]]){
    const rim=Array.from({length:12},(_,i)=>land.elevation(x+.4*Math.cos(i),.4*Math.sin(i)))
    assert(Math.max(...rim)>land.elevation(x,0)+.12)
  }
})

test('A single mountain keeps its crest when it meets a lower feature',t=>{
  const {w,land,paint,mesh}=plain(t)
  paint(0,0)
  land.ground(w)
  const before=land.elevation(0,0)
  for(const c of brush(0,0,1)){
    if(!c[0]&&!c[1])continue
    const k=key(...c)
    paintCell(w,k,editCell(w,k,3))
    land.ground(w,[c])
    assert(land.elevation(0,0)>=before-.01)
  }
  const changed=mesh()
  land.ground(w)
  assert.deepEqual(mesh(),changed)
})

test('High ground descends on its own side and levels out before the next center in all six directions',t=>{
  const {w,land}=plain(t)
  const rays=brush(0,0,1).filter(([q,r])=>q||r).map(c=>center(...c))
  const mean=t=>rays.reduce((s,[x,z])=>s+land.elevation(x*t,z*t),0)/6
  for(const [high,low] of [[3,21],[2,0],[3,5],[15,13],[28,23],[30,6],[10,12]]){
    for(const k in w.cells)w.cells[k]=low
    land.ground(w)
    const flat=mean(1),edge=mean(.5),toe=mean(.8)
    w.cells['0,0']=high
    w.features=high===3?{'0,0':{heights:{land:4}}}:{}
    land.ground(w,[[0,0]])
    const top=mean(0)-flat
    assert(top>.35,[high,low,top])
    assert(mean(.5)-edge<top*.55,[high,low,mean(.5),top])
    assert(mean(.8)-toe<.14,[high,low,mean(.8)])
    assert(mean(1)-flat<.06,[high,low,mean(1)])
    delete w.features
  }
})

test('Alpine forest joins a range and clearing its trees preserves the ridge and chosen height',t=>{
  const {w,land,paint}=plain(t,74)
  const k='0,0'
  paint(-1,0)
  paint(1,0)
  land.ground(w)
  const gap=land.elevation(0,0)
  assert(paintCell(w,k,editCell(w,k,10,false,'Land')))
  assert.equal(w.cells[k],3)
  assert.equal(w.features[k].forest,true)
  land.ground(w,[[0,0]])
  assert(land.elevation(0,0)>gap+1)
  for(let i=-10;i<=10;i++)assert(land.elevation(i*Math.sqrt(3)/10,0)>1.55)
  const heights=land.snapshot().array
  assert(paintCell(w,k,editCell(w,k,1,true,'Features')))
  land.ground(validate(structuredClone(w)))
  assert.deepEqual(land.snapshot().array,heights)
  assert(paintCell(w,k,editCell(w,k,3,false,'Land',undefined,4)))
  assert(paintCell(w,k,editCell(w,k,10,false,'Land')))
  assert.equal(validate(structuredClone(w)).features[k].heights.land,4)
  assert(editCell(w,k,10,false,'Land').same)
})

test('Existing snow forests stay flat until explicitly repainted as alpine forest',t=>{
  const {w,land}=plain(t)
  const k='0,0'
  w.cells[k]=5
  w.features={[k]:{forest:true}}
  const loaded=validate(structuredClone(w))
  land.ground(loaded)
  assert(land.elevation(0,0)<.6)
  assert(paintCell(loaded,k,editCell(loaded,k,10,false,'Land')))
  land.ground(loaded,[[0,0]])
  assert(land.elevation(0,0)>1.6)
})

test('Taiga beside a mountain keeps the ridge graph, replacing or adding a summit refreshes it',async()=>{
  const {rangeBins}=await import('./dist/ranges.js')
  const w=generate(931,'blank')
  w.cells={'0,0':3,'1,0':0}
  const initial=rangeBins(w)
  const draw=(k,id)=>assert(paintCell(w,k,editCell(w,k,id,false,'Land')))
  draw('1,0',25)
  assert.equal(rangeBins(w,initial,[[1,0]]),initial)
  draw('1,0',10)
  const both=rangeBins(w,initial,[[1,0]])
  assert.notEqual(both,initial)
  assert.deepEqual(both,rangeBins(w))
  draw('0,0',25)
  const single=rangeBins(w,both,[[0,0]])
  assert.notEqual(single,both)
  assert.deepEqual(single,rangeBins(w))
})
