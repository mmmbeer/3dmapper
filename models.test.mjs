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
    assert(Math.abs(bridge.instanceMatrix.array[9]-.336)<.0001)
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
