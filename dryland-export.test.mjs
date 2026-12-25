import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {brush,generate,key,reroll,validate} from './dist/world.js'
import {regionalMap,plateCache,contours} from './dist/regional-map.js'
import {drylandContours,drylandPlate,drylandInk} from './dist/dryland-ink.js'
import {styles,schemes} from './dist/map-colors.js'
import {landRegion} from './dist/color-hit.js'
import {setup} from './worker-fixture.mjs'

function shot(land,angle=0){
  const cam=new PerspectiveCamera(32,1.6,.2,350)
  cam.position.set(angle,14,.01)
  cam.lookAt(0,0,0)
  cam.updateMatrixWorld()
  return {cam,W:1600,H:1000,land}
}

test('A plateau has one exposed rim around adjacent tiles, including at the coast',async t=>{
  const {land,run}=setup(t)
  for(const id of [7,4]){
    const w=generate(231,'blank')
    if(id!==7)for(const c of brush(0,0,3))w.cells[key(...c)]=id
    for(const c of brush(0,0,1))w.cells[key(...c)]=28
    await run(()=>land.rebuild(w))
    const bands=drylandContours(w,land,land.cartography(),contours)
    assert.equal(bands.length,1)
    const [rim]=bands
    assert.equal(rim.role,'plateau')
    for(const p of rim.points){
      assert.ok(p,'gap on a continuous plateau')
      assert.ok(Math.hypot(p.x,p.z)>1.8)
      assert.ok(p.h>p.foot.h)
    }
    w.cells['1,0']=3
    await run(()=>land.rebuild(w))
    const join=drylandContours(w,land,land.cartography(),contours)
    assert.ok(join.some(b=>b.points.some(p=>p&&p.x<-1.8)))
    assert.ok(!join.some(b=>b.points.some(p=>p&&p.x>.4&&Math.abs(p.z)<.22)))
  }
})

test('Badlands and salt pans track each saved roll and their dryland pigments across styles',async t=>{
  const {land,run}=setup(t),w=generate(355,'blank')
  for(const c of brush(0,0,3))w.cells[key(...c)]=4
  w.cells['-1,0']=27;w.cells['0,0']=28;w.cells['1,0']=33
  const roles=['plateau','badlands','salt']
  let previous
  for(let i=0;i<4;i++){
    await run(()=>land.rebuild(w))
    const cache={},get=plateCache(w,cache),view=shot(land)
    const m=get(view),bands=cache.drylands
    assert.equal(m,get(view))
    assert.ok(!m.marks.some(m=>m.type==='mesa'))
    for(const role of roles){
      assert.ok(m.wash.some(a=>a.shade===role),role)
      assert.ok(m.drylands.some(a=>a.role===role),role)
      const tile=m.hexes.find(t=>t.shade===role)
      assert.equal(landRegion(m,tile.x,tile.y,'hexcrawl'),role)
      if(previous&&role!=='plateau')assert.notDeepEqual(
        bands.filter(b=>b.role===role),previous.filter(b=>b.role===role))
    }
    assert.notDeepEqual(m.drylands,get(shot(land,6)).drylands)
    assert.equal(cache.drylands,bands)
    for(const [style,{scheme}] of Object.entries(styles)){
      const colors=schemes[scheme].colors,seen=[]
      const c=new Proxy({},{
        get:()=> (...args)=>assert.ok(args.every(v=>typeof v!=='number'||Number.isFinite(v))),
        set(o,key,v){if(key.endsWith('Style'))seen.push(v);return true}
      })
      drylandInk(c,m.drylands,colors,style==='ink',null,style)
      assert.ok(seen.length>0)
      for(const color of seen)assert.match(color,/^#[a-f0-9]{6}([a-f0-9]{2})?$/i)
      if(style==='ink')assert.ok(seen.every(v=>v===colors.paper||v===colors.ink))
    }
    const saved=validate(JSON.parse(JSON.stringify(w)))
    assert.deepEqual(regionalMap(saved,view).drylands,m.drylands)
    previous=bands
    reroll(w,'-1,0');reroll(w,'1,0')
  }
})

test('A hidden face and a terrain cut break a rim without drawing a chord over either gap',()=>{
  const points=Array.from({length:8},(_,x)=>({x,z:0,h:1,foot:{x,z:1,h:0}}))
  const bands=drylandPlate([{role:'plateau',points}],(x,y)=>({x,y,visible:true}),
    ()=>true,x=>x===2,x=>x===6)
  assert.equal(bands[0].closed,false)
  assert.deepEqual(bands[0].path.filter(p=>p.visible).map(p=>p.x),[0,1,3,4,5,7])
})
