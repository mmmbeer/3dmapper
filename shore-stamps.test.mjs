import test from 'node:test'
import assert from 'node:assert/strict'
import {shoreLayout} from './dist/shore-stamps.js'
import {illustrate,pigments} from './dist/engraving.js'
import {styles} from './dist/map-colors.js'

const box=(a,b,x,y)=>[[a,b],[x,b],[x,y],[a,y]].map(([x,y])=>({x,y,visible:true}))
const plate={width:400,height:240,sea:[box(10,10,300,210),box(90,40,130,180),box(313,140,387,205)],
  lakes:[box(202,70,234,185),box(215,80,242,176)]}
const peak={x:172,y:130,size:21,rise:39,front:5,type:'peak',s:12}

test('Fitted peaks stay on the same side of channels, lakes and island shores',()=>{
  const {relief}=shoreLayout(plate)
  assert.equal(relief(peak),peak)
  for(const [left,x,right] of [[10,81,90],[130,192,202],[242,250,300],[313,365,387]]){
    const m=Object.freeze({...peak,x,y:x===365?220:142,size:45})
    const fitted=relief(m)
    assert.ok(fitted.x-fitted.size>left&&fitted.x+fitted.size<right)
    assert.ok(fitted.y<205&&fitted.y-fitted.rise>10)
    assert.equal(fitted.front,m.front)
    assert.deepEqual(fitted,relief(m))
  }
})

test('Tilted peaks can use their projected ground position and coastal towns fit inland',()=>{
  const {relief,settlement}=shoreLayout(plate)
  const tilted={...peak,x:302,y:110,anchor:{x:274,y:110,visible:true}}
  const result=relief(tilted)
  assert.ok(result.x+result.size<300&&result.x-result.size>242)
  const city=settlement({type:'City',x:292,y:115,size:34},'storybook')
  assert.ok(city.x+22*1.12*city.scale<300)
  assert.ok(city.scale>0&&city.scale<1)
})

test('Every style clips land art and towns, leaving icebergs and lettering outside the clip',()=>{
  const m={...plate,seed:2,water:[],wash:[],ridges:[],lava:[],roads:[],rivers:[],bridges:[],
    fieldsOnMap:[{shape:box(270,90,310,145)}],places:[{...peak,type:'City'}],
    marks:[peak,{...peak,type:'iceberg',rise:0,shape:1,x:370,y:70}],
    labels:[{x:342,y:45,text:'Bay 1'}],fibre:{},grainKey:pigments.paper+pigments.ink}
  for(const style of Object.keys(styles)){
    const stack=[],positions=[],pens=[]
    let clips=0
    const gradient=()=>({addColorStop(){}})
    const c=new Proxy({
      save(){stack.push(clips)},restore(){clips=stack.pop()},
      clip(rule){if(rule==='evenodd')clips++},
      translate(x,y){positions.push([x,y,clips])},
      fillText(){assert.equal(clips,0)},
      stroke(){pens.push(clips)},
      measureText:()=>({width:18}),createLinearGradient:gradient,createRadialGradient:gradient
    },{get:(o,k)=>o[k]??(()=>{})})
    illustrate({getContext:()=>c},m,pigments,{style,frame:false})
    assert.ok(positions.some(([x,y,n])=>x===370&&y===70&&n===0),style)
    const land=positions.filter(([x,y,n])=>x===peak.x&&y===peak.y&&n===3)
    assert.ok(land.length>=(style==='hexcrawl'?1:2),style)
    assert.ok(pens.includes(3))
    assert.equal(stack.length,0)
  }
})
