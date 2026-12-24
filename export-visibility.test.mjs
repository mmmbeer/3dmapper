import {footprints,maskFlank} from './dist/brush-footprint.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainSight,routePlate} from './dist/export-depth.js'
import {linePlate,lineLayers} from './dist/line-ink.js'
import {lineTypes} from './dist/terrain-lines.js'
import {bedPlate,bedInk} from './dist/seabed-ink.js'
import {bedNames} from './dist/bed-brushes.js'
import {artwork,pigments} from './dist/engraving.js'
import {styles} from './dist/map-colors.js'
import {regionalMap} from './dist/regional-map.js'
import {generate,key,brush} from './dist/world.js'
import {paintCell,editCell} from './dist/layers.js'
import {landscapes} from './dist/landscape-brushes.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {setup} from './worker-fixture.mjs'

const project=(x,z,h=0)=>({x:x*60+120,y:100+z*31-h*60,scale:60,front:z,visible:true})
const all=()=>true
test('A ridge between control points breaks river, road and bridge strokes from the far bank only',()=>{
  const samples=[-1,1].map(x=>({x,z:0,h:.15,width:.2}))
  const land={elevation:(x,z)=>Math.abs(x)<.35&&z>.75&&z<1.1?1.6:.15,
    channels:[{samples}],bridges:[{x:0,z:0,angle:Math.PI/2,len:2}],flows:[]}
  for(const z of [12,-12]){
    const hidden=terrainSight({land,cam:{position:{x:0,y:6,z}}},[1.6],.2)
    const m=routePlate(land,[{samples,width:.2,kind:'stone'}],project,all,hidden,.2)
    assert(m.rivers.length>2)
    assert.equal(m.rivers.some(({a,b})=>a.x<=120&&b.x>=120),z<0)
    for(const points of [m.roads[0].points,m.bridges[0].deck??m.bridges[0]]){
      assert(points[0].visible&&points.at(-1).visible)
      assert.equal(points.some(p=>!p.visible),z>0)
    }
  }
})

test('Settlement silhouettes respect foreground relief in every illustration style',()=>{
  for(const style of Object.keys(styles))for(const front of [-1,1]){
    const stack=[],levels=[]
    let clips=0
    const c=new Proxy({
      save(){stack.push(clips)},restore(){clips=stack.pop()},getTransform(){return {}},
      clip(rule){if(rule==='evenodd')clips++},
      translate(x,y){if(x===120&&y===100)levels.push(clips)},
      createLinearGradient(){return {addColorStop(){}}}
    },{get:(o,k)=>o[k]??(()=>{})})
    const m={width:240,height:200,seed:1,water:[],wash:[],ridges:[],fieldsOnMap:[],
      sea:[[[0,0],[240,0],[240,200],[0,200]].map(([x,y])=>({x,y}))],
      lakes:[],rivers:[],roads:[],bridges:[],labels:[],lava:[],
      marks:[{type:'volcano',x:120,y:155,size:86,rise:104,front:0,s:10}],
      places:[{type:'Village',x:120,y:100,front,size:26,s:12}]}
    artwork(c,m,pigments,{style},style==='ink',!['ink','watercolor'].includes(style))
    assert.deepEqual(levels,[front<0?2:1],style)
    assert.equal(stack.length,0)
  }
})

test('Steep terrain cannot stretch hatching past the foot of a line feature',()=>{
  const land={elevation:(x,z)=>z<0?4.3:.13}
  for(const kind of Object.keys(lineTypes))for(const flip of [true,false]){
    const line={kind,flip,strength:3,width:3,points:[[-2,0],[2,0]]}
    const bands=linePlate({terrainLines:[line],seed:19},project,land,all)
    assert.equal(bands.length,kind==='scarp'?1:2)
    for(const {points} of bands){
      assert(points.length>25)
      for(const {top,tip,toe} of points){
        assert(Math.hypot(top.x-tip.x,top.y-tip.y)<=16)
        assert(Math.abs(top.y-toe.y)<40)
        if(kind==='scarp')assert.equal(toe.Z>top.Z,!flip)
      }
    }
  }
})

test('Every seabed brush draws ink, including the remaining sectors of erased patches',()=>{
  const names=Object.values(bedNames)
  const bed=Object.fromEntries(names.map(k=>[k,[1,2,2,2,0,2,2,2]]))
  const marks=bedPlate({features:{'0,0':{bed}},seed:8,cells:{'0,0':19}},{},project,all)
  assert.deepEqual(marks.map(m=>m.name),names.sort())
  for(const mark of marks)for(const mono of [true,false]){
    assert.equal(mark.clip.length,6)
    let strokes=0,clips=0
    const c=new Proxy({clip(){clips++},stroke(){strokes++}},{get:(o,k)=>o[k]??(()=>{})})
    bedInk(c,{bed:[mark],sea:[],width:240,height:200},pigments,mono,false)
    assert.equal(clips,2)
    assert(strokes,mark.name)
  }
})

test('All land brushes survive editing and projection, including worker placements and rotated ridges',async t=>{
  const {land,run}=setup(t),w=generate(22,'blank')
  for(const pt of brush(0,0,4))w.cells[key(...pt)]=0
  const cells=brush(0,0,2).map(pt=>key(...pt))
  for(const [id,[name]] of Object.entries(landscapes)){
    const k=cells.shift()
    if(name==='cave')w.cells[k]=2
    const edit=editCell(w,k,+id,false,'Features',undefined,0,0,{crystalCount:2,floatingCount:2})
    assert(!edit.reason,name)
    assert(paintCell(w,k,edit),name)
  }
  await run(()=>land.rebuild(w))
  const cam=new PerspectiveCamera(38,1,.2,350)
  const plate=(x,z)=>{
    cam.position.set(x,20,z);cam.lookAt(0,0,0);cam.updateMatrixWorld()
    return regionalMap(w,{land,cam,W:900,H:900})
  }
  const a=plate(0,.001),b=plate(7,0)
  for(const [name] of Object.values(landscapes)){
    if(name==='pond')assert(a.lakes.some(r=>r[0].pond))
    else assert(a.marks.some(m=>m.type===name&&!m.hidden),name)
  }
  for(const type of ['crystals','floating']){
    const marks=a.marks.filter(m=>m.type===type)
    assert.equal(marks.length,2)
    assert(marks.every(m=>m.single))
  }
  const ridge=m=>m.marks.find(mark=>mark.type==='ridge')
  assert.notDeepEqual(ridge(a).u,ridge(b).u)
  assert.equal(ridge(a).s,ridge(b).s)
  assert(a.marks.every((m,i)=>!i||a.marks[i-1].front<=m.front))
})

test('An erased ridge sector keeps the same crest and stops masking the route underneath',()=>{
  const center=project(0,0),main={a:1,b:0,ox:0,oz:0}
  const parts=footprints({name:'ridge',main,levels:[1,2,0,2,2,2,2,2]},0,0,project)
  assert.equal(parts.length,1)
  assert(parts[0].whole)
  assert.equal(parts[0].clip.length,6)
  const pieces=[]
  maskFlank(null,{...center,clip:parts[0].clip},{add:(c,m,poly)=>pieces.push(poly)},[-48,-2,48,-2,48,2,-48,2])
  const x=pieces.flatMap(p=>p.filter((n,i)=>i%2===0))
  assert(Math.max(...x)<21)
  assert.equal(Math.min(...x),-48)
})

test('A bend passes from behind a peak onto its near slope without losing a segment',()=>{
  const line={kind:'scarp',strength:2,width:2,points:[[0,-2],[1,.5],[1,2]]}
  const bands=linePlate({terrainLines:[line],seed:42},project,{elevation:()=>.5},all)
  const layers=lineLayers(bands)
  assert(layers[0].front<0&&layers.at(-1).front>0)
  const length=bands=>bands.reduce((n,b)=>n+b.points.length-1,0)
  assert.equal(length(layers.map(l=>l.band)),length(bands))
})

test('The crater cannot hide its own cone when an escarpment crosses the near slope',async t=>{
  const {land,run}=setup(t),w=generate(143,'blank')
  for(const pt of brush(0,0,3))w.cells[key(...pt)]=0
  w.cells['0,0']=3
  paintCell(w,'0,0',editCell(w,'0,0',22,false,'Features'))
  w.terrainLines=[{kind:'scarp',strength:3,width:3,points:[[-2,.9],[-.9,.75],[.2,.65],[1.1,.8],[2.6,.7]]}]
  await run(()=>land.rebuild(w))
  for(const z of [19,-19]){
    const cam=new PerspectiveCamera(34,1.6,.2,350)
    cam.position.set(0,12,z);cam.lookAt(0,0,0);cam.updateMatrixWorld()
    const m=regionalMap(w,{land,cam,W:1440,H:900})
    assert(m.marks.some(mark=>mark.type==='volcano'&&!mark.hidden))
    if(z>0)assert(lineLayers(m.terrainLines).some(section=>section.front>0))
  }
})
