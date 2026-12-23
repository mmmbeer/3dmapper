import test from 'node:test'
import assert from 'node:assert/strict'
import {bindColors} from './dist/color-picker.js'
import {landRegion,waterRegion,pickFeature} from './dist/color-hit.js'
import {roles,schemes} from './dist/map-colors.js'
import {center} from './dist/world.js'
import {framing} from './dist/regional-map.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'

test('Water regions follow the actual hex under the export camera at different tilts and bearings',()=>{
  const map={cells:{'1,0':18,'-1,0':19,'0,1':20}}
  for(const pos of [[0,17,0],[8,12,-10],[-9,8,18]]){
    const cam=new PerspectiveCamera(32,1.6,.2,350)
    cam.position.set(...pos);cam.lookAt(0,0,0);cam.updateMatrixWorld()
    const {width,height,project}=framing({cam,W:3200,H:2000})
    for(const [q,r,role] of [[1,0,'deep'],[-1,0,'shallows'],[0,1,'shallows'],[0,0,'sea']]){
      const a=project(...center(q,r))
      assert.equal(waterRegion(map,cam,{x:a.x/width,y:a.y/height}),role)
    }
  }
})

test('Land picks follow the visible washes, survey bands and hexes',()=>{
  const ring=[{x:0,y:0},{x:30,y:50},{x:60,y:0}]
  const plate={wash:[{x:12,y:11,r:16,shade:'glacier'},{x:26,y:13,r:20,shade:'forest'}],
    elevationBands:[[ring]],hexes:[{ring,shade:'marsh'}]}
  assert.equal(landRegion(plate,11,10,'storybook'),'snow')
  assert.equal(landRegion(plate,26,13,'watercolor'),'forest')
  assert.equal(landRegion(plate,25,15,'hexcrawl'),'marsh')
  assert.equal(landRegion(plate,25,15,'survey'),'hill')
  assert.equal(landRegion(plate,78,60,'brush'),'land')
})

test('Black ink samples just the two current pigments at preview pixel resolution',()=>{
  const canvas={width:800,height:320,getContext:()=>({getImageData(x,y){
    assert.equal(y,160)
    return {data:x===799?[234,227,197]:[28,31,39]}
  }})}
  const options={style:'ink',colors:{paper:'#faf0d7',ink:'#151515'}}
  for(const x of [0,1])assert.equal(pickFeature(canvas,null,null,null,options,{x,y:.5}),x?'paper':'ink')
})

test('Swatches track edits. Picking selects without recoloring or starting a pan. Escape cancels.',t=>{
  const elements={}
  const node=()=>({
    dataset:{},children:[],classList:{toggle(){},add(){},remove(){}},style:{setProperty(k,v){this[k]=v}},
    focus(){},scrollIntoView(){},closest(){return this},parentElement:{getBoundingClientRect:()=>({width:250})},
    setAttribute(k,v){this[k]=String(v)},removeAttribute(k){delete this[k]},
    addEventListener(k,fn){this['handle'+k]=fn},
    getBoundingClientRect:()=>({left:50,top:30,bottom:190,width:320,height:160}),
    append(b){this.children.push(b);this.lastElementChild=b
      b.remove=()=>{this.children.pop();this.lastElementChild=this.children.at(-1)}},
    querySelectorAll(){return this.rows=Array.from(this.innerHTML.matchAll(/data-key="(\w+)"/g),([,key])=>
      ({...node(),dataset:{key},textContent:roles[key],id:'feature-'+key}))}
  })
  const old={document:globalThis.document,window:globalThis.window,innerHeight:globalThis.innerHeight}
  t.after(()=>Object.assign(globalThis,old))
  globalThis.document={getElementById:id=>elements[id]??=node(),createElement:node}
  globalThis.window=node()
  globalThis.innerHeight=800
  let paints=0,stopped=false
  const settings=bindColors(()=>paints++,point=>{
    assert.deepEqual(point,{x:.25,y:.5})
    return 'deep'
  })
  const {featureList:list,colorFeature:feature,pickRegion:tool,printSheet:sheet,featureHex:hex}=elements
  const swatch=key=>list.rows.find(row=>row.dataset.key===key).style['--swatch']
  for(const k of Object.keys(roles))assert.equal(swatch(k),settings().colors[k])
  tool.onclick()
  assert.equal(tool['aria-pressed'],'true')
  sheet.handlepointerdown({clientX:130,clientY:110,button:0,preventDefault(){},stopImmediatePropagation(){stopped=true}})
  assert.ok(stopped)
  assert.equal(paints,0)
  assert.equal(feature.value,'deep')
  assert.equal(elements.featureName.textContent,'Deep water')
  assert.equal(hex.value,settings().colors.deep.toUpperCase())
  assert.equal(tool['aria-pressed'],'false')
  hex.value='#823f04';hex.oninput()
  assert.equal(swatch('deep'),'#823f04')
  assert.equal(feature.style['--swatch'],'#823f04')
  assert.equal(swatch('wave'),schemes.watercolor.colors.wave)
  elements.resetFeature.onclick()
  assert.equal(swatch('deep'),schemes.watercolor.colors.deep)
  elements.regionalScheme.value='park';elements.regionalScheme.onchange()
  assert.equal(swatch('deep'),schemes.park.colors.deep)
  feature.onclick()
  for(const key of ['ArrowDown','Enter'])feature.onkeydown({key,preventDefault(){}})
  assert.equal(feature.value,'shallows')
  assert.ok(list.hidden)
  tool.onclick()
  let cancelled=false
  elements.dialog.handlekeydown({key:'Escape',preventDefault(){cancelled=true}})
  assert.ok(cancelled)
  assert.equal(tool['aria-pressed'],'false')
  elements.regionalStyle.value='ink';elements.regionalStyle.onchange()
  assert.equal(list.rows.length,2)
  assert.equal(feature.value,'paper')
  elements.regionalStyle.value='watercolor';elements.regionalStyle.onchange()
  assert.equal(feature.value,'shallows')
  assert.equal(list.rows.length,Object.keys(roles).length)
})
