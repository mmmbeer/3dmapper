import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {regionalMap,framing} from './dist/regional-map.js'
import {generate,key,brush} from './dist/world.js'
import {schemes} from './dist/map-colors.js'
import {illustrate} from './dist/engraving.js'
import {groundCut,stoneColors} from './dist/landscape-symbols.js'
import {landscapes} from './dist/landscape-brushes.js'

const whole=[1,2,2,2,2,2,2,2]

test('Painted terrain stays registered to the coastline when tilted, rotated or viewed from above',async t=>{
  const {land,run,sent}=setup(t),w=generate(42,'blank')
  w.features={}
  for(const pt of brush(0,0,3))w.cells[key(...pt)]=5
  const paint=(k,base,landscape)=>{
    w.cells[k]=base
    w.features[k]={landscape}
  }
  paint('0,0',30,{crater:whole,bog:whole})
  paint('1,0',5,{ravine:whole})
  paint('-1,0',5,{crater:[0,0,3,0,1,0,0,0]})
  paint('0,1',32,{drifts:whole})
  paint('0,-1',30,{pond:whole})
  await run(()=>land.rebuild(w))
  const initial=JSON.stringify(w),jobs=sent.length
  let axis
  for(const pos of [[0,11,13],[13,11,0],[0,18,.001]]){
    const cam=new PerspectiveCamera(32,1.6,.2,350)
    cam.position.set(...pos);cam.lookAt(0,0,0);cam.updateMatrixWorld()
    const view={cam,W:1600,H:1000,land}
    const plate=regionalMap(w,view),at=framing(view).project
    const cuts=plate.marks.filter(m=>m.type==='crater')
    assert.equal(cuts.length,3)
    const crater=cuts.find(m=>m.glacier)
    assert(crater.snow)
    assert.equal(crater.x,at(0,0).x);assert.equal(crater.y,at(0,0).y)
    assert.deepEqual(cuts.filter(m=>!m.glacier).map(m=>m.level).sort(),[1,3])
    assert(!plate.marks.some(m=>m.type==='bog'))
    assert(plate.marks.some(m=>m.ash&&m.type==='drifts'))
    assert(plate.wash.some(m=>m.shade==='ash'))
    const trench=plate.marks.find(m=>m.type==='ravine')
    assert(trench.snow)
    assert.notDeepEqual(trench.u,axis)
    axis=trench.u
    assert(plate.lakes.some(ring=>ring.every(p=>p.pond)))
    assert(!plate.sea.some(ring=>ring.some(p=>p.pond)))
  }
  assert.equal(JSON.stringify(w),initial)
  assert.equal(sent.length,jobs)
})

test('Landforms use the current palette and ink cuts only use paper and ink',()=>{
  for(const [id,{colors:p}] of Object.entries(schemes)){
    const mono=id==='ink',ice=stoneColors({snow:true},p,mono)
    assert.equal(ice.rim,mono?p.paper:p.snow)
    if(!mono){
      assert.notEqual(ice.face,stoneColors({dry:true},p,false).face)
      assert.notEqual(ice.face,stoneColors({ash:true},p,false).face)
    }
    const paths=[]
    for(const type of ['crater','ravine']){
      const points=[],colors=new Set()
      const c={save(){},restore(){},translate(){},scale(){},beginPath(){},lineTo(x,y){points.push(x,y)},
        fill(){colors.add(this.fillStyle)},stroke(){colors.add(this.strokeStyle)}}
      groundCut(c,{type,x:0,y:0,size:56,level:2,u:[1,0],v:[0,.65],s:3,snow:true},p,mono)
      assert(points.length>30&&points.every(Number.isFinite))
      assert(colors.has(ice.edge))
      if(mono)assert.deepEqual(colors,new Set([p.paper,p.ink]))
      else assert(colors.has(ice.face))
      paths.push(points)
    }
    assert.notDeepEqual(...paths)
  }
})

test('Every landscape brush draws with valid pigments across all presets',t=>{
  setup(t)
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  const validate=c=>assert.match(c,/^#[0-9a-f]{6}([0-9a-f]{2})?$/i)
  ctx.createLinearGradient=ctx.createRadialGradient=()=>({addColorStop(i,c){validate(c)}})
  ctx.createImageData=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  ctx.fill=()=>validate(ctx.fillStyle)
  ctx.stroke=()=>validate(ctx.strokeStyle)
  const m={width:160,height:120,seed:1,water:[],sea:[],wash:[],ridges:[],fieldsOnMap:[],
    lava:[],lakes:[],rivers:[],roads:[],places:[],bridges:[],labels:[]}
  for(const [id,{colors:p}] of Object.entries(schemes)){
    const options={style:id==='ink'?'ink':'watercolor',frame:false,labels:false}
    let strokes=0
    ctx.stroke=()=>{validate(ctx.strokeStyle);strokes++}
    m.marks=[]
    illustrate(canvas,m,p,options)
    const background=strokes
    for(const [type] of Object.values(landscapes)){
      if(type==='pond')continue // Uses the water contour tested above.
      m.marks=[{type,x:80,y:60,s:31,size:40,level:3,u:[1,0],v:[0,1],front:0}]
      strokes=0
      illustrate(canvas,m,p,options)
      assert(strokes>background,id+' '+type)
    }
  }
})
