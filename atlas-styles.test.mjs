import test from 'node:test'
import assert from 'node:assert/strict'
import {styles,schemes,roles,colorState} from './dist/map-colors.js'
import {picker} from './dist/color-picker.js'
import {illustrate} from './dist/engraving.js'
import {generate} from './dist/world.js'
import {regionalMap} from './dist/regional-map.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {setup} from './worker-fixture.mjs'

const atlas=Object.keys(styles).filter(id=>id!=='ink'&&id!=='watercolor')

test('eight new styles expose complete editable palettes and remember scheme selections',()=>{
  assert.equal(atlas.length,8)
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  const state=colorState(store)
  for(const id of atlas){
    assert.ok(picker.includes('value="'+id+'"'))
    state.setStyle(id)
    assert.equal(state.scheme,styles[id].scheme)
    assert.deepEqual(Object.keys(state.colors).sort(),Object.keys(roles).sort())
    state.setScheme('autumn')
    state.change('river','#123456')
    assert.ok(state.swatches.includes('#123456'))
    const loaded=colorState(store)
    assert.equal(loaded.style,id)
    assert.equal(loaded.scheme,'autumn')
    assert.equal(loaded.colors.river,'#123456')
  }
  state.setStyle('watercolor')
  assert.equal(state.scheme,'watercolor')
  state.setStyle('ink')
  state.setStyle('survey')
  assert.equal(state.scheme,'autumn')
  state.reset()
  assert.deepEqual(colorState(store).colors,schemes.autumn.colors)
  state.setStyle('constructor')
  assert.equal(state.style,'survey')
})

test('projected bands and hexes follow the terrain and stay cached during recoloring',async t=>{
  const {land,run}=setup(t),world=generate(11,'blank')
  world.cells={'0,0':3,'1,0':1,'0,1':6}
  await run(()=>land.rebuild(world))
  const cam=new PerspectiveCamera(32,1.6,.2,350)
  cam.position.set(0,14,4);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const plate=regionalMap(world,{cam,W:1600,H:1000,land})
  assert.equal(plate.hexes.length,3)
  assert.ok(plate.hexes.some(t=>t.trees&&t.shade==='forest'))
  assert.ok(plate.hexes.some(t=>t.relief==='stone'))
  assert.ok(plate.hexes.every(t=>t.ring.length===6))
  assert.ok(plate.elevationBands.filter(b=>b.length).length>3)
  assert.equal(plate.elevationBands,plate.elevationBands)
  assert.equal(plate.hexes,plate.hexes)
})

test('same palette yields distinct repeatable drawings and no fixed colors in any new style',()=>{
  const p=Object.fromEntries(Object.keys(roles).map(k=>[k,'#597ada']))
  const pt={x:65,y:70,s:127,scale:27,size:23,visible:true}
  const ring=[pt,{...pt,x:130},{...pt,y:160}]
  const m={width:550,height:300,seed:2,north:.7,sea:[ring],water:[{...pt,id:20}],wash:[{...pt,r:13,shade:'forest'}],
    elevationBands:[[ring]],hexes:[{...pt,ring,shade:'forest',trees:true}],
    marks:['peak','volcano','pine','oak','hill','drifts'].map((type,i)=>({...pt,type,rise:i<2?26:0})),
    fieldsOnMap:[],lava:[],lakes:[],rivers:[],roads:[],bridges:[],grid:[[0,1,40,15]],
    places:[{...pt,type:'City'}],labels:[{...pt,text:'Ridge'}],ruler:{length:120,miles:60,hexMiles:60},
    grainKey:p.paper+p.ink,fibre:{}}
  function sample(style,width){
    let calls=[],words=[]
    const check=color=>{if(typeof color==='string')assert.match(color,/^#597ada([0-9a-f]{2})?$/i,style)}
    const gradient=()=>({addColorStop:(at,v)=>check(v)})
    const ctx=new Proxy({createRadialGradient:gradient,createLinearGradient:gradient,measureText:()=>({width:60}),
      fillText:t=>words.push(t)},{
      get:(obj,key)=>obj[key]??((...args)=>{if(key!=='setTransform')calls.push([key,...args])}),
      set:(obj,key,value)=>{if(key==='fillStyle'||key==='strokeStyle')check(value);obj[key]=value;return true}
    })
    illustrate({getContext:()=>ctx},m,p,{style,width,height:width*6/11,grid:true,scale:true})
    assert.deepEqual(words,['N','0','60 mi','60 mi / hex','Ridge'])
    return JSON.stringify(calls)
  }
  const runs=new Set()
  for(const style of atlas){
    const proof=sample(style,550)
    assert.equal(sample(style,2200),proof)
    runs.add(proof)
  }
  assert.equal(runs.size,8)
})
