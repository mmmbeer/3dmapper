import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {Group} from './dist/lib/three.module.min.js'
import {unpackModels,placeBuildings} from './dist/models.js'
import {generate} from './dist/world.js'
import {roadNetwork} from './dist/roads.js'
import {planPlaces} from './dist/settlements.js'
import {populate} from './dist/scenery.js'

const pack=new URL('./dist/landscape.bin',import.meta.url)
const bytes=fs.existsSync(pack)?fs.readFileSync(pack):null
const packTest=bytes?test:test.skip
const data=bytes?.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
const models=data?unpackModels(data):null
const config=JSON.parse(fs.readFileSync(new URL('./tools/scenery/sources.json',import.meta.url)))
packTest('Each scenery mesh contains valid colored triangles and its source IDs',()=>{
  assert.deepEqual(Object.keys(models),Object.keys(config.budgets))
  const used=new Set()
  for(const [name,g] of Object.entries(models)){
    const {position,color,normal}=g.attributes
    assert.equal(position.count,color.count)
    assert.equal(normal.count,position.count)
    assert(normal.array.every(Number.isFinite))
    assert(color.array.every(v=>v>=0&&v<=1))
    assert(g.index.array.every(v=>v<position.count))
    assert(g.index.count>0&&g.index.count%3===0)
    assert(g.boundingSphere.radius>0&&g.boundingSphere.radius<1)
    assert.deepEqual(g.userData.fairway,[name,...(config.parts[name]??[])].map(k=>config.models[k]))
    g.userData.fairway.forEach(id=>used.add(id))
  }
  assert.deepEqual(used,new Set(Object.values(config.models)))
  assert.throws(()=>unpackModels(data.slice(0,-12)))
})
const clear=()=>false
test('The building kit covers all settlement roles and walls without modifying the saved map',()=>{
  const world=generate(),before=JSON.stringify(world),height=()=>.36
  const plan=planPlaces(world,roadNetwork(world.paths),height,clear,clear)
  const names=new Set()
  placeBuildings(plan,height,(name,tint,...args)=>{
    assert(Object.hasOwn(config.budgets,name))
    assert(args.every(Number.isFinite))
    names.add(name)
  })
  for(const name of ['tower','wall','keep','hall','stall','post','inn'])assert(names.has(name),name)
  assert.equal(JSON.stringify(world),before)
})
packTest('Both bridge models align their decks with uneven banks',()=>{
  const w=generate(12,'blank'),net=roadNetwork([]),height=(x,z)=>.6+z*.3
  const plan=planPlaces(w,net,height,clear,clear)
  const group=new Group()
  const bridges=['dirt','stone'].map((kind,x)=>({x,z:0,kind,width:.25,len:1,angle:0}))
  populate(group,w,height,clear,bridges,[],net,[],plan,models)
  for(const name of ['bridge','stonebridge']){
    const bridge=group.children.find(m=>m.geometry===models[name])
    assert(bridge)
    const m=bridge.instanceMatrix.array
    // Convert each local deck end to world height. Both ramps must
    // meet their own bank, including the timber deck's small overhang.
    const deck=name==='bridge'?.145:.58
    for(const sign of [-1,1]){
      const z=sign*.5/m[10]
      assert(Math.abs(m[13]+deck*m[5]+z*m[9]-height(m[12],sign*.5))<.012)
    }
    assert(m[0]<.3&&m[5]<.3)
  }
})
test('All biomes can be repainted with the available scenery',()=>{
  const w=generate(1,'blank'),net=roadNetwork([]),height=(x,z)=>z>1?0:.35
  const plan=planPlaces(w,net,height,clear,clear)
  for(let i=0;i<22;i++)w.cells[(i%11-5)+','+Math.floor(i/11)]=i
  const group=new Group()
  populate(group,w,height,clear,[],[],net,[],plan,models)
  if(models)assert(group.children.length>10)
  else{
    const types=new Set(group.children.map(m=>m.geometry.type))
    for(const type of ["ConeGeometry","CylinderGeometry","DodecahedronGeometry","IcosahedronGeometry"])assert(types.has(type),type)
  }
  for(const mesh of group.children){
    assert(mesh.instanceMatrix.array.every(Number.isFinite))
    if(models&&mesh.geometry.name)assert.equal(mesh.geometry,models[mesh.geometry.name])
  }
})

packTest('Roadside details stay below tree crowns and reeds stay below signs',()=>{
  const w=generate(45,'blank'),group=new Group()
  for(let q=-5;q<=5;q++){
    w.cells[q+',-2']=6
    w.cells[q+',2']=1
  }
  const paths=[[[0,-1],[0,1]],[[-1,0],[1,0]]].map(points=>({type:'Road',width:.18,kind:'dirt',points}))
  const net=roadNetwork(paths),height=()=>.4
  populate(group,w,height,clear,[],[],net,[],{lots:[],stops:[],walls:[]},models)
  function sizes(...names){
    return group.children.filter(m=>names.includes(m.geometry.name)).flatMap(m=>
      Array.from({length:m.count},(_,i)=>m.instanceMatrix.array[i*16+5]))
  }
  const reeds=sizes('reeds'),sign=sizes('sign'),trees=sizes('pine','fir','oak')
  assert(reeds.length&&sign.length&&trees.length)
  assert(Math.max(...reeds)<Math.min(...sign))
  assert(Math.max(...sign)<Math.min(...trees))
  assert(Math.max(...trees)/Math.min(...trees)<1.7)
})
