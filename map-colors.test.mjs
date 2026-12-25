import test from 'node:test'
import assert from 'node:assert/strict'
import {schemes,roles,colorState} from './dist/map-colors.js'
import {illustrate} from './dist/engraving.js'
import {isColor} from './dist/banners.js'

test('each scheme keeps all original swatches as well as current custom colors',()=>{
  const state=colorState()
  assert.equal(Object.keys(roles).length,33)
  for(const [id,{colors}] of Object.entries(schemes)){
    if(id==='ink')state.setStyle('ink')
    else {state.setStyle('watercolor');state.setScheme(id)}
    assert.deepEqual(state.colors,colors)
    assert.deepEqual(Object.keys(colors).sort(),id==='ink'?['ink','paper']:Object.keys(roles).sort())
    const originals=[...new Set(Object.values(colors))]
    assert.ok(originals.every(isColor))
    for(const key of Object.keys(colors))state.change(key,'#ABCDEF')
    assert.deepEqual(state.swatches,[...originals,'#abcdef'])
    state.reset()
    assert.deepEqual(state.swatches,originals)
  }
})

function storage(){
  const data=new Map()
  return {getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)}
}
test('sharing a swatch copies the color and each scheme saves and resets independently',()=>{
  const store=storage()
  let p=colorState(store)
  p.setScheme('dungeon')
  p.change('forest','#123456')
  p.change('road',p.colors.forest)
  p.change('forest',p.defaults.forest)
  p.setScheme('park')
  p.change('forest','#fedcba')
  p.setStyle('ink')
  p.change('ink','#432100')
  p=colorState(store)
  assert.equal(p.style,'ink')
  assert.equal(p.colors.ink,'#432100')
  p.setStyle('watercolor')
  assert.equal(p.scheme,'park')
  assert.equal(p.colors.forest,'#fedcba')
  p.reset()
  p.setScheme('dungeon')
  assert.equal(p.colors.road,'#123456')
  assert.equal(p.colors.forest,schemes.dungeon.colors.forest)
  p.setScheme('park')
  assert.deepEqual(colorState(store).colors,schemes.park.colors)
})

test('legacy six-color preferences migrate, ignoring invalid settings',()=>{
  const store=storage()
  store.setItem('hexgrove.regional.scheme','constructor')
  store.setItem('hexgrove.regional.colors',JSON.stringify({road:'#AD3001',sea:'oops',ink:'#333333'}))
  const p=colorState(store)
  assert.equal(p.scheme,'watercolor')
  assert.equal(p.colors.label,'#333333')
  assert.equal(p.colors.roof,'#ad3001')
  assert.equal(p.colors.sea,p.defaults.sea)
  p.change('road','#abcdef')
  p.change('roof','invalid')
  assert.equal(colorState(store).colors.roof,'#ad3001')
})

// Record actual drawing colors, including translucent gradients. Reuse a
// cached paper pattern so the test does not need a browser or native canvas.
function strokes(p){
  const colors=[]
  const gradient=()=>({addColorStop:(_,value)=>colors.push(value)})
  const context=new Proxy({
    measureText:()=>({width:50}),createRadialGradient:gradient,createLinearGradient:gradient
  },{
    get:(obj,key)=>obj[key]??(()=>{}),
    set(obj,key,value){
      if((key==='fillStyle'||key==='strokeStyle')&&typeof value==='string')colors.push(value)
      obj[key]=value
      return true
    }
  })
  const a={x:70,y:120,scale:25,s:1,visible:true},b={...a,x:140}
  const ring=[a,b,{...a,y:160}]
  const marks=['oak','grass','hill','flowers','ice','reeds','drifts'].map(type=>({...a,type,size:16}))
  marks.push({...b,type:'peak',snow:true,size:20,rise:35})
  const plate={width:500,height:350,seed:1,sea:[ring],water:[18,20].map(id=>({...a,id})),
    wash:['badlands','plateau','salt','sand','snow','grass','forest','stone','marsh'].map(shade=>({...a,shade,r:10})),
    ridges:[ring],marks,fieldsOnMap:[true,false].map(orchard=>({shape:ring,orchard})),
    grid:[[0,0,100,100]],lava:[ring],lakes:[ring],rivers:[{a,b,size:6}],
    roads:[{points:ring,size:3,kind:'dirt'}],bridges:[[a,b]],places:[{...b,type:'Town',size:22}],
    north:0,labels:[{...a,text:'Town'}],ruler:{length:100,miles:100,hexMiles:60},
    grainKey:p.paper+p.ink,fibre:{}}
  illustrate({getContext:()=>context},plate,p,{scale:true,grid:true})
  return colors
}

test('every feature changes a drawing color and no fixed tint survives a uniform palette',()=>{
  const p=schemes.park.colors
  const baseline=strokes(p)
  const uniform={}
  for(const key of Object.keys(roles)){
    uniform[key]='#812bea'
    assert.notDeepEqual(strokes({...p,[key]:uniform[key]}),baseline,key)
  }
  for(const value of strokes(uniform))assert.match(value,/^#812bea([a-f0-9]{2})?$/i)
})
