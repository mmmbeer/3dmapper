import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {generate,validate,brush,key} from './dist/world.js'
import {editCell,paintCell,landform,wooded} from './dist/layers.js'
import {landBrushes,radiusOf} from './dist/biomes.js'
import {groundField} from './dist/mesh-generation.js'
import {useScale,hexMiles,roadWeight,riverWeight,laneWidth} from './dist/scale.js'
import {historyChange} from './dist/history-change.js'
import {editHistory} from './dist/history.js'
import {fonts,banners,colors} from './dist/banners.js'
import {labelTool} from './dist/label-tool.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'

test('Legacy maps retain 60 miles per hex, and scale changes survive history',t=>{
  t.after(()=>useScale())
  const w=generate(),next={...w,hexMiles:6.5}
  const edits=editHistory(),before=JSON.stringify(w),after=JSON.stringify(next)
  edits.commit(before,after)
  assert.deepEqual(edits.step(false,after),w)
  assert.deepEqual(edits.step(true,before),next)
  assert.equal(historyChange(w,next).layer,'world')
  for(const hexMiles of [0,501,-1,NaN,'60',null])assert.throws(()=>validate({...w,hexMiles}))
  const widths=n=>{
    useScale(n)
    return [radiusOf([0,0]),radiusOf([0,0,'Castle']),laneWidth,roadWeight(.19),riverWeight(.25)]
  }
  const local=widths(1),large=widths(500),standard=widths()
  assert.equal(hexMiles,60)
  assert(standard.every((v,i)=>v>large[i]&&v<local[i]))
})
test('Scale-only edits regenerate road and river widths in the worker, then restore them',async t=>{
  t.after(()=>useScale())
  const {land,run}=setup(t)
  const w=generate(71,'blank')
  for(const cell of brush(0,0,4))w.cells[key(...cell)]=0
  w.paths=[{type:'Road',width:.18,linear:true,points:[[-3,1],[3,1]]},
    {type:'River',width:.28,linear:true,points:[[-2,-1],[2,-1]]}]
  const paths=JSON.stringify(w.paths)
  async function sample(map){
    await run(()=>land.rebuild(map))
    assert.equal(JSON.stringify(map.paths),paths)
    return [land.network.strokes[0].width,land.channels[0].samples[0].width]
  }
  const initial=await sample(w),close=await sample({...w,hexMiles:12})
  assert(close.every((x,i)=>x>initial[i]))
  assert.deepEqual(await sample(w),initial)
})
test('Every land brush supports editing, adjacent blending and incremental regeneration',()=>{
  const w=generate(81,'blank')
  const field=groundField(),edits=[]
  field.update(w)
  for(const [i,id] of landBrushes.entries()){
    const c=[i%7-3,Math.floor(i/7)-2],k=key(...c)
    assert(paintCell(w,k,editCell(w,k,id,false,'Land')))
    assert.equal(landform(w,k),id)
    assert.equal(wooded(w,k),[1,8,10,11,25,26].includes(id))
    assert(editCell(w,k,id,false,'Land').same)
    edits.push(c)
  }
  assert.deepEqual(validate(JSON.parse(JSON.stringify(w))),w)
  field.update(w,edits)
  const clean=groundField()
  clean.update(w)
  for(const [name,values] of Object.entries(field.fields)){
    assert(values.every(Number.isFinite))
    assert.deepEqual(values,clean.fields[name])
  }
  for(const fieldName of ['treeCover','rainCover','arid','marsh','frost','savanna']){
    const max=field.fields[fieldName] instanceof Uint8Array?255:1
    assert(field.fields[fieldName].some(x=>x>max*.15&&x<max*.85),fieldName)
  }
})
test('Labels validate across all styles and remain an independent undo layer',()=>{
  const map=generate(51,'blank'),label={x:0,z:1,text:'North',font:'Fraunces',color:'#415169',banner:'Ribbon'}
  for(const font of Object.keys(fonts))for(const banner of banners)validate({...map,labels:[{...label,font,banner}]})
  for(const bad of [{x:31},{z:NaN},{text:'  '},{color:'red'},{font:'constructor'},{banner:'X'},{text:'A'.repeat(49)}]){
    assert.throws(()=>validate({...map,labels:[{...label,...bad}]}))
  }
  const next={...map,labels:[label]}
  assert.equal(historyChange(map,next).layer,'metadata')
  const stack=editHistory()
  stack.commit(JSON.stringify(map),JSON.stringify(next))
  assert.deepEqual(stack.step(false,JSON.stringify(next)),map)
  assert.deepEqual(stack.step(true,JSON.stringify(map)),next)
})
test('Custom colors persist and deduplicate. Drag, cancellation and PNG use map coordinates',t=>{
  const saved=new Map(),names=[],strip={items:[],replaceChildren(){this.items=[]},append(el){this.items.push(el)}}
  const pen=new Proxy({measureText:()=>({width:80}),fillText:s=>names.push(s)},{get:(o,k)=>o[k]??(()=>{})})
  const element=()=>({style:{},getContext:()=>pen,width:800,height:600,setAttribute(){}})
  const ui={}
  globalThis.document={createElement:element,getElementById:id=>ui[id]??=element(),querySelector:()=>strip,querySelectorAll:()=>[]}
  const prev=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}})
  t.after(()=>{delete globalThis.document;if(prev)Object.defineProperty(globalThis,'localStorage',prev);else delete globalThis.localStorage})
  const cam=new PerspectiveCamera(45,4/3,.2,100)
  cam.position.set(0,10,10);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const view={cam,W:800,H:600,land:{elevation:()=>0},hit:(x,y)=>[(x-400)/50,(y-300)/50]}
  const session={map:generate(9,'blank')},store={snapshot:()=>JSON.stringify(session.map),commit:()=>validate(session.map)}
  const tool=labelTool(session,{tool:'Label'},view,store)
  tool.bind()
  ui.labelText.value='Twin Lakes';ui.labelText.onchange()
  for(let i=0;i<2;i++)ui.customColor.onchange({target:{value:'#112233'}})
  assert.equal(strip.items.length,colors.length+1)
  const drag=(x,y,cancel=false)=>{
    session.drag={before:store.snapshot(),moved:x!==400}
    tool.begin(400,300);tool.move(x,y);tool.finish(cancel)
  }
  drag(400,300)
  const item=session.map.labels[0]
  assert.equal(item.color,'#112233')
  assert.equal(tool.pick(400,300),item)
  drag(500,350,true)
  assert.equal(item.x,0)
  drag(500,350)
  assert.equal(item.x,2);assert(Math.abs(item.z-1)<1e-9)
  names.length=0
  assert.notEqual(tool.exportImage(ui.view),ui.view)
  assert.deepEqual(names,['Twin Lakes'])
  ui.deleteLabel.onclick()
  assert(!session.map.labels)
  labelTool(session,{tool:'Label'},view,store).bind()
  assert(strip.items.some(b=>b.title==='#112233'))
})
