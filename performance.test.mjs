import {bindInput} from './dist/input.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {createStroke} from './dist/edit-stroke.js'
import {toolState} from './dist/tool-state.js'
import {generate} from './dist/world.js'
import {routeMask} from './dist/route-mask.js'
import {pathPicker} from './dist/picking.js'
import {roadNetwork} from './dist/roads.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'
import {spatialIndex} from './dist/spatial-index.js'

function editing(map,options,overlay={}){
  const session={map,drag:{before:JSON.stringify(map)}}
  const mode=Object.assign(toolState(session),options)
  const calls=[]
  const record=name=>(...args)=>calls.push([name,...args])
  const land={
    ground:record('ground'),paths:record('paths'),scenery:record('scenery'),
    refreshPlaces:record('places'),elevation:()=>1,hasIslet:()=>false
  }
  const store={
    snapshot:()=>JSON.stringify(map),restore:record('restore'),
    commit:record('commit'),appendPaths:record('append')
  }
  const view={land,redraw:record('redraw')}
  const brush=createStroke(session,mode,view,{clear(){},...overlay},store,{style:{}},()=>{})
  return {...brush,land,session,calls,names:()=>calls.map(c=>c[0])}
}

test('A drag erases multiple routes with one rebuild, redraw and history entry',()=>{
  const map=generate()
  const original=map.paths
  const e=editing(map,{tool:'Erase',erasing:'Paths'},{pathHits:([x])=>[original[x]]})
  e.stroke([0,0]);e.stroke([1,0]);e.stroke([2,0])
  assert.deepEqual(e.calls,[])
  assert.equal(map.paths,original)
  e.finish()
  assert.deepEqual(map.paths,original.slice(3))
  assert.deepEqual(e.names(),['paths','scenery','redraw','commit'])
  assert.equal(e.calls.at(-1)[2],JSON.stringify(map))
})
test('Cancelling an erase and missing a settlement do no scene work',()=>{
  const map=generate(),before=structuredClone(map)
  for(const cancel of [true,false]){
    const e=editing(map,{tool:'Erase',erasing:'Places'})
    e.stroke(cancel?map.villages[0].slice(0,2):[24,24])
    e.finish(cancel)
    assert.deepEqual(map,before)
    assert.deepEqual(e.calls,[])
  }
})
test('A farm eraser stroke only refreshes the place layer',()=>{
  const map=generate()
  map.rural=[[0,0,'Field'],[1,1,'Farm']]
  const e=editing(map,{tool:'Erase',erasing:'Farmland'},{ruralHit:([x])=>({item:map.rural[x]})})
  e.stroke([0,0]);e.stroke([1,1]);e.finish()
  assert.equal(map.rural,undefined)
  assert.deepEqual(e.names(),['places','redraw','commit'])
})
test('Paint before the next frame flushes dirty hexes once on release',t=>{
  const frames=new Map()
  globalThis.requestAnimationFrame=fn=>{frames.set(0,fn);return 0}
  globalThis.cancelAnimationFrame=id=>frames.delete(id)
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame})
  const map=generate(12,'blank')
  const e=editing(map,{tool:'Terrain',biome:3})
  e.stroke([0,0]);e.stroke([2,0]);e.stroke([3.55,0])
  assert.equal(frames.size,1)
  assert.deepEqual(e.names(),[])
  e.finish()
  assert.equal(frames.size,0)
  assert.deepEqual(e.names(),['ground','paths','scenery','redraw','commit'])
  assert.equal(e.calls[0][2].length,3)
  assert.equal(Object.values(map.cells).filter(id=>id===3).length,3)
  assert.equal(Object.keys(map.autoWater).length,10)
})
test('Routed strokes reuse an exact preview and recalculate a changed endpoint',()=>{
  for(const changed of [false,true]){
    const map=generate(4,'blank')
    const e=editing(map,{tool:'Road',routing:true})
    let plans=0
    e.land.network=roadNetwork([])
    e.land.roads=()=>({guidedRoute(guide){plans++;return guide}})
    e.stroke([0,0]);e.stroke([2,0])
    e.session.drag.last=changed?[3,0]:[2,0]
    e.finish()
    assert.equal(plans,changed?2:1)
    assert.equal(e.calls[0][1][0].points.at(-1)[0],changed?3:2)
  }
})
test('Indexed path picking respects overlapping roads and refreshes on channel replacement',()=>{
  const paths=[0,.1].map(z=>({type:'Road',width:.2,points:[[-2,z],[2,z]]}))
  const path={type:'River'}
  const land={network:roadNetwork(paths),channels:[{path,samples:[{x:-1,z:-1},{x:1,z:1,width:.1}]}]}
  const hits=pathPicker()
  assert.deepEqual(hits(land,[0,0]),new Set([path,paths[0]]))
  land.channels=[]
  assert.deepEqual(hits(land,[0,0],new Set([paths[0]])),new Set([paths[1]]))
})
test('A spatial lookup includes padded boundaries and long diagonals',()=>{
  const index=spatialIndex(.25)
  index.insert('local',[-1,-1],[-.5,-.5],.25)
  index.insert('diagonal',[-30,-30],[30,30],.08)
  const items=[]
  index.each([-.25,-.25],item=>items.push(item))
  assert.deepEqual(new Set(items),new Set(['local','diagonal']))
  assert(!index.some([2,2],item=>item==='local'))
})
test('Empty maps skip readback. Cropped masks keep original pixel coordinates, including lakes',()=>{
  const network=roadNetwork([])
  const reads=[]
  const ctx={getImageData(x,z,w,h){
    reads.push({x,z,w,h})
    const data=new Uint8ClampedArray(w*h*4)
    for(const [u,v,blue] of [[32,32,true],[40,36,false]]){
      const i=4*((v-z)*w+u-x)
      data[i+3]=255
      data[i+(blue?2:0)]=255
    }
    return {data}
  }}
  assert(!routeMask(ctx,64,1,network,[]).near(0,0))
  assert.equal(reads.length,0)
  const mask=routeMask(ctx,64,1,network,[{samples:[{x:0,z:0,width:.2}]}],
    [{cells:[0]}],{point:()=>[8,4],step:.2})
  assert.equal(reads.length,1)
  assert(reads[0].w*reads[0].h<64*64/4)
  assert(mask.river(0,0))
  assert(mask.near(8,4))
  assert(!mask.river(8,4))
  assert(!mask.near(reads[0].w,-1))
})
test('Refreshing farmland retains the road mesh and river graph and matches a full layout',t=>{
  let reads=0
  const ctx=new Proxy({getImageData(){reads++;return {data:[]}}},{get:(o,k)=>o[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  globalThis.Path2D=class{moveTo(){} lineTo(){}}
  t.after(()=>{delete globalThis.document;delete globalThis.Path2D})
  const land=terrain(new Scene()),w=generate()
  land.rebuild(w)
  const {network,channels}=land,surface=land.snapshot().surface
  assert(surface)
  w.rural=[[0,0,'Field']]
  land.refreshPlaces()
  assert.equal(reads,1)
  assert.equal(land.channels,channels)
  assert.equal(land.network,network)
  assert.equal(land.snapshot().surface,surface)
  const plan=JSON.stringify(land.plan)
  land.paths(w.paths)
  assert.equal(JSON.stringify(land.plan),plan)
  assert.equal(reads,2)
})
test('Every app module has one cache key, is reachable and fits the script budget',()=>{
  const dir=new URL('./dist/',import.meta.url)
  const html=readFileSync(new URL('index.html',dir),'utf8')
  const {imports}=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1])
  const files=readdirSync(dir).filter(f=>f.endsWith('.js')&&!['paving-kit.js','bird-models.js'].includes(f)).map(f=>'./'+f)
  const queue=readFileSync(new URL('generation-queue.js',dir),'utf8')
  const entry=queue.match(/new URL\('([^']+)'.*import.meta.url/)[1].split('?')[0]
  const seen=new Set(['./editor.js',entry])
  for(const file of seen){
    const src=readFileSync(new URL(file,dir),'utf8')
    assert(src.trimEnd().split('\n').length<=500,file)
    for(const [,path] of src.matchAll(/from ['"](\.\/[^'"]+)['"]/g)){
      if(path.startsWith('./lib/'))continue
      assert.equal(imports[path]?.split('?')[0],path)
      seen.add(path)
    }
  }
  assert.deepEqual(seen,new Set(files))
  assert.deepEqual(seen,new Set(['./editor.js',entry,...Object.keys(imports)]))
})

test('Guided roads use the completed worker preview and ignore replies after release',()=>{
  for(const ready of [true,false]){
    let accept,draws=0,solves=0
    const e=editing(generate(4,'blank'),{tool:'Road',routing:true},{cursor(){draws++}})
    e.land.network=roadNetwork([])
    e.land.preview=(req,done)=>{assert.equal(req.kind,'road');accept=done;return true}
    e.land.roads=()=>({guidedRoute(guide){solves++;return guide}})
    e.stroke([0,0]);e.stroke([2,0])
    const preview=[[0,0],[1,.1],[2,0]]
    if(ready)accept(preview)
    e.finish()
    if(!ready)accept(preview)
    assert.equal(solves,ready?0:1)
    assert.equal(draws,ready?1:0)
    assert.deepEqual(e.calls[0][1][0].points,ready?preview:[[0,0],[2,0]])
  }
})

test('A depth-only brush commits once without rebuilding unrelated layers',t=>{
  globalThis.requestAnimationFrame=()=>1
  globalThis.cancelAnimationFrame=()=>{}
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame})
  const map=generate(42,'blank')
  const e=editing(map,{tool:'Terrain',category:'Coast',biome:18})
  e.land.paintDepth=(w,changes)=>{
    assert.equal(w,map)
    assert.equal(changes.length,3)
    return true
  }
  e.stroke([0,0]);e.stroke([3.5,0]);e.finish()
  assert.deepEqual(e.names(),['redraw','commit'])
})

test('Painting continues during generation and dependent strokes replay once in order',t=>{
  globalThis.window={}
  globalThis.document={activeElement:{blur(){}},getElementById:()=>({hidden:true})}
  t.after(()=>{delete globalThis.window;delete globalThis.document})
  const session={},mode=toolState(session),events=[]
  const land={pending:true,snapshot:()=>({})}
  const canvas={style:{},setPointerCapture(){},getBoundingClientRect:()=>({top:0})}
  const edit={
    stroke:p=>events.push(p),
    finish(cancel){if(!cancel){land.pending=true;events.push('end')}session.drag=null}
  }
  bindInput(session,mode,{land,hit:(x,y)=>[x,y]},{clear(){},cursor(){}},{snapshot:()=>'{}'},canvas,null,null,edit)
  const pen=x=>({pointerId:3,clientX:x,clientY:2,pointerType:'mouse'})
  canvas.onpointerdown(pen(1))
  canvas.onpointerup(pen(1))
  assert.deepEqual(events,[[1,2],'end'])
  mode.tool='Road'
  for(const x of [2,4]){
    canvas.onpointerdown(pen(x))
    canvas.onpointermove(pen(x+1))
    canvas.onpointerup(pen(x+1))
    canvas.onlostpointercapture(pen(x+1))
  }
  assert.equal(events.length,2)
  for(let i=0;i<2;i++){land.pending=false;session.drag.resume()}
  assert.deepEqual(events,[[1,2],'end',[2,2],[3,2],'end',[4,2],[5,2],'end'])
  canvas.onpointerdown(pen(6))
  const resume=session.drag.resume
  canvas.onpointercancel(pen(6))
  land.pending=false
  resume()
  assert.equal(events.length,8)
})

test('Forest eraser cuts a segment or the remaining canopy without disturbing land or places',t=>{
  globalThis.requestAnimationFrame=()=>1
  globalThis.cancelAnimationFrame=()=>{}
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame})
  const map=generate(21,'blank')
  map.cells['0,0']=3
  map.features={'0,0':{forest:true,heights:{land:2}}}
  map.villages.push([0,0,'Fort',true])
  for(const segmentBrush of [true,false]){
    const e=editing(map,{tool:'Erase',erasing:'Forest',biome:22,segmentBrush},{segmentIndex:()=>3})
    e.stroke([0,0]);e.finish()
    assert.equal(map.cells['0,0'],3)
    assert.deepEqual(map.features['0,0'],segmentBrush?{forest:true,gaps:8,heights:{land:2}}:{heights:{land:2}})
    assert.equal(map.villages.length,1)
    assert.equal(e.names().filter(n=>n==='commit').length,1)
  }
})
