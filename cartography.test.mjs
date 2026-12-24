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
import {handleAt,handles,resizeBanner} from './dist/label-handles.js'
import {fonts,banners,colors,styleOf,drawBanner,letteringScale} from './dist/banners.js'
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
    assert.equal(landform(w,k),id===10?3:id)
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
  validate({...map,labels:[{...label,width:200,height:72}]})
  for(const size of [{width:120},{height:44},{width:56,height:0},{width:NaN,height:60},
    {width:120,height:Infinity},{width:120,height:35,extra:1},{width:'99',height:22}]){
    assert.throws(()=>validate({...map,labels:[{...label,...size}]}))
  }
  const next={...map,labels:[label]}
  assert.equal(historyChange(map,next).layer,'metadata')
  const stack=editHistory()
  stack.commit(JSON.stringify(map),JSON.stringify(next))
  assert.deepEqual(stack.step(false,JSON.stringify(next)),map)
  assert.deepEqual(stack.step(true,JSON.stringify(map)),next)
})
test('Every resize handle respects the current proportions or its own axis',()=>{
  const box={x:400,y:300,radius:103,above:37,below:55,span:200,height:86}
  const controls=handles(box,600)
  assert.equal(controls.length,9)
  for(const h of controls){
    assert.equal(handleAt(controls,h.x,h.y),h)
    if(h.move)continue
    const size=resizeBanner(box,h,h.dx*50||71,h.dy===-1?-17:h.dy?26:37)
    assert.equal(size.width,h.dx?300:200)
    assert.equal(size.height,h.dy?129:86)
    if(h.dx&&h.dy)for(const d of [-1e4,1e4]){
      const {width,height}=resizeBanner(box,h,h.dx*d,h.dy*d)
      assert(width>=56&&height>=22&&width<=1240&&height<=258)
      assert(Math.abs(width/height-box.span/box.height)<1e-9)
    }
  }
  assert(handles({...box,y:30},600).at(-1).y>30+box.below)
})
test('Map, inline and illustrated type size follow the tighter of width and height',()=>{
  const pen=new Proxy({measureText:()=>({width:400,actualBoundingBoxLeft:203,
    actualBoundingBoxRight:208,actualBoundingBoxAscent:12,actualBoundingBoxDescent:8})},
    {get:(o,k)=>o[k]??(()=>{})})
  for(const banner of banners){
    const item={text:'W'.repeat(48),color:'#334455',font:'Georgia',banner}
    const base=drawBanner(pen,item,0,0)
    const large={...item,width:2*base.span,height:2*base.height}
    const scaled=drawBanner(pen,large,0,0)
    assert.equal(scaled.fit,2*base.fit)
    assert.equal(letteringScale(pen,large),2)
    for(const size of [{width:56,height:200},{width:400,height:22},large]){
      const label={...item,...size},box=drawBanner(pen,label,0,0)
      assert(box.fit*416<=box.width)
      assert(box.fit*11<=box.height*12/base.height)
      assert.equal(drawBanner(pen,label,0,0,310,true,true).inputFont,'bold '+16*box.fit+'px Georgia, serif')
    }
  }
})
test('Custom colors persist and deduplicate. Drag, cancellation and PNG use map coordinates',t=>{
  const saved=new Map(),names=[],strip={items:[],replaceChildren(){this.items=[]},append(el){this.items.push(el)}}
  const pen=new Proxy({measureText:()=>({width:80}),fillText:s=>names.push(s)},{get:(o,k)=>o[k]??(()=>{})})
  const element=()=>({style:{},getContext:()=>pen,width:800,height:600,setAttribute(){},focus(){},blur(){},select(){}})
  const ui={}
  globalThis.document={createElement:element,getElementById:id=>ui[id]??=element(),querySelector:()=>strip,querySelectorAll:()=>[]}
  const prev=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}})
  t.after(()=>{delete globalThis.document;if(prev)Object.defineProperty(globalThis,'localStorage',prev);else delete globalThis.localStorage})
  const cam=new PerspectiveCamera(45,4/3,.2,100)
  cam.position.set(0,10,10);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  let redraws=0
  const view={cam,W:800,H:600,redraw:()=>redraws++,land:{elevation:()=>0},hit:(x,y)=>[(x-400)/50,(y-300)/50]}
  const history=editHistory(),session={map:generate(9,'blank')}
  const store={snapshot:()=>JSON.stringify(session.map),commit:before=>{
    validate(session.map);history.commit(before,store.snapshot())
  }}
  const tool=labelTool(session,{tool:'Label'},view,store)
  tool.bind()
  for(let i=0;i<2;i++)ui.customColor.onchange({target:{value:'#112233'}})
  assert.equal(strip.items.length,colors.length+1)
  const drag=(x,y,cancel=false)=>{
    session.drag={before:store.snapshot(),moved:x!==400}
    tool.begin(400,300);tool.move(x,y);tool.finish(cancel)
  }
  drag(400,300)
  assert(!session.map.labels)
  const input=ui.labelText
  assert.equal(input.hidden,false)
  input.value='Twin Lakes';input.oninput()
  const key=key=>input.onkeydown({key,preventDefault(){},stopPropagation(){}})
  key('Enter')
  assert.equal(redraws,1)
  const item=session.map.labels[0]
  assert.equal(item.text,'Twin Lakes')
  // The new label stays selected after Enter. Its first corner drag
  // previews without changing snapshots, terrain, or label position.
  const dragHandle=(from,to,cancel=false)=>{
    const before=store.snapshot()
    session.drag={before,moved:true}
    tool.begin(...from)
    tool.move(...to)
    assert.equal(store.snapshot(),before)
    tool.finish(cancel)
  }
  assert.equal(tool.cursor(482,329),'nwse-resize')
  dragHandle([482,329],[561,355],true)
  assert(!('width' in item))
  const original=store.snapshot()
  dragHandle([482,329],[561,355])
  assert.equal(item.width,316);assert.equal(item.height,86)
  assert.equal(item.x,0);assert.equal(item.z,0)
  assert.equal(JSON.stringify(history.step(false,store.snapshot())),original)
  assert.deepEqual(history.step(true,original).labels,[item])
  assert.equal(tool.cursor(561,309),'ew-resize')
  dragHandle([561,309],[531,370])
  assert.equal(item.width,256);assert.equal(item.height,86)
  assert.equal(tool.cursor(400,355),'ns-resize')
  dragHandle([400,355],[435,329])
  assert.equal(item.width,256);assert.equal(item.height,43)
  assert.equal(redraws,1)
  const savedMap=store.snapshot()
  ui.toggleLabels.onclick()
  assert(ui.labels.hidden)
  assert.equal(ui.toggleLabels.title,'Show labels')
  assert.equal(tool.pick(400,300),undefined)
  assert.equal(tool.exportImage(ui.view),ui.view)
  assert.equal(store.snapshot(),savedMap)
  ui.toggleLabels.onclick()
  assert.equal(ui.toggleLabels.title,'Hide labels')
  assert.equal(tool.pick(400,300),item)
  drag(400,300)
  assert(!ui.removeMapLabel.hidden)
  assert(parseFloat(ui.removeMapLabel.style.left)>400)
  assert(parseFloat(ui.removeMapLabel.style.top)<300)
  input.value='Changed';input.oninput();key('Escape')
  assert.equal(item.text,'Twin Lakes')
  assert.equal(item.color,'#112233')
  assert.equal(tool.pick(400,300),item)
  const beforeTint=store.snapshot()
  for(const value of ['#001122','#b441e0'])ui.customColor.oninput({target:{value}})
  assert.equal(store.snapshot(),beforeTint)
  assert(!strip.items.some(b=>b.title==='#001122'))
  ui.customColor.onchange({target:{value:'#b441e0'}})
  assert.equal(item.color,'#b441e0')
  assert(strip.items.some(b=>b.title==='#b441e0'))
  assert.equal(JSON.stringify(history.step(false,store.snapshot())),beforeTint)
  assert.equal(history.step(true,beforeTint).labels[0].color,'#b441e0')
  drag(500,350,true)
  assert.equal(item.x,0)
  assert.equal(redraws,1)
  assert.equal(tool.cursor(400,257),'grab')
  dragHandle([400,257],[500,307])
  assert.equal(item.width,256);assert.equal(item.height,43)
  assert.equal(redraws,2)
  assert.equal(item.x,2);assert(Math.abs(item.z-1)<1e-9)
  names.length=0
  assert.notEqual(tool.exportImage(ui.view),ui.view)
  assert.deepEqual(names,['Twin Lakes'])
  ui.removeMapLabel.onclick()
  assert(!session.map.labels)
  assert.equal(redraws,3)
  assert(ui.removeMapLabel.hidden)
  session.map=history.step(false,store.snapshot());tool.bind()
  assert.deepEqual(session.map.labels,[item])
  session.map=history.step(true,store.snapshot());tool.bind()
  assert(!session.map.labels)
  drag(400,300)
  input.value='Temporary';input.oninput()
  ui.removeMapLabel.onclick()
  assert(input.hidden&&ui.removeMapLabel.hidden)
  assert(!session.map.labels)
  labelTool(session,{tool:'Label'},view,store).bind()
  assert(strip.items.some(b=>b.title==='#112233'))
})
test('Retired labels load without rewriting the map and use the new raster styles',()=>{
  const map=generate(37,'blank')
  const old=['Ribbon','Plaque','Pennant','Scroll','Standard','Hanging','Left arrow','Right arrow']
  map.labels=old.map((banner,x)=>({x,z:2,text:'Wayfarer',banner,font:'Georgia',color:'#21435a'}))
  const original=JSON.stringify(map)
  validate(map)
  for(const item of map.labels){
    assert(!banners.includes(item.banner))
    assert(banners.includes(styleOf(item.banner)))
  }
  assert.equal(JSON.stringify(map),original)
})
test('The PNG sheet has a shading and a tint row per banner, with space for long names',async()=>{
  const {readFile}=await import('node:fs/promises')
  const png=await readFile(new URL('./dist/banner-art.png',import.meta.url))
  assert.equal(png.readUInt32BE(16),648)
  assert.equal(png.readUInt32BE(20),222*banners.length*2)
  const pen=new Proxy({measureText:()=>({width:800})},{get:(o,k)=>o[k]??(()=>{})})
  for(const banner of banners){
    const box=drawBanner(pen,{banner,font:'Georgia',color:'#21435a',text:'W'.repeat(48)},0,0,208)
    assert(box.width>0&&box.radius<=107)
    assert(box.above>=20&&box.below>=20)
  }
})

test('Both banner ends keep their aspect ratio as only the text area grows',async t=>{
  const draws=[]
  const context={drawImage:(...args)=>draws.push(args),fillRect(){}}
  const pen=new Proxy({measureText:s=>({width:s.length*9})},{get:(o,k)=>o[k]??(()=>{})})
  const original={document:globalThis.document,Image:globalThis.Image}
  t.after(()=>{
    for(const [k,v] of Object.entries(original)){
      if(v===undefined)delete globalThis[k]
      else globalThis[k]=v
    }
  })
  globalThis.Image=class{async decode(){}}
  globalThis.document={createElement:()=>({getContext:()=>context})}
  const art=await import('./dist/banners.js?testEnds')
  await art.artReady
  for(const banner of art.banners){
    const widths=[]
    for(const text of ['Bay','Kingdom of the Seven Islands']){
      draws.length=0
      art.drawBanner(pen,{text,banner,font:'Georgia',color:'#efe3bf'},0,0)
      assert.equal(draws.length,6)
      for(const offset of [0,3]){
        const [left,middle,right]=draws.slice(offset,offset+3)
        for(const end of [left,right])assert.equal(end[3]*end[8],end[4]*end[7],banner)
        assert.equal(left[7],right[7])
        assert.equal(left[5]+left[7],middle[5])
        assert.equal(middle[5]+middle[7],right[5])
      }
      widths.push(draws.slice(0,3).map(draw=>draw[7]))
    }
    assert.equal(widths[0][0],widths[1][0])
    assert(widths[0][1]<widths[1][1])
  }
})
