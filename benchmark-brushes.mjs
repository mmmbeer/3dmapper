// node benchmark-brushes.mjs /path/to/v132 [--all]
// Default: paired medians. --all: one measured sweep of the palette.
import {pathToFileURL} from 'node:url'
import {existsSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {forestCrossing} from './forest-crossing.mjs'
import {landBrushes,groups,brushNames} from './dist/biomes.js'
import {bedNames} from './dist/bed-brushes.js'
import {brush,key} from './dist/world.js'
import {lineTypes} from './dist/terrain-lines.js'

const end=[],all=process.argv.includes('--all')
const cases=[]
for(const kind of Object.keys(lineTypes))cases.push({name:lineTypes[kind],kind})
for(const [category,list] of [
  ['Features',all?groups.Features:[40,22,35,43]],
  ['Land',all?landBrushes:[25,3]],
  ['Coast',all?groups.Coast:[52]],
  ['Bed',all?Object.keys(bedNames).map(Number):[53]]
]){
  for(const id of list){
    const cell=category==='Bed'||id===51||id===53?'13,0':[14,22,40].includes(id)?'3,0':'0,0'
    cases.push({name:category+' / '+brushNames[id],category,id,cell})
  }
}
cases.push({name:'Seven hills',category:'Land',id:2,radius:1},
  {name:'Ridge segment',category:'Features',id:35,cell:'0,0',index:3})

async function start(root){
  const load=file=>import(new URL(file,root))
  const {setup}=await load('worker-fixture.mjs')
  const {unpackModels}=await load('dist/models.js')
  const {editCell,paintCell}=await load('dist/layers.js')
  let start,preview
  const {land,run,sent}=setup({after:f=>end.push(f)},()=>{preview=performance.now()-start})
  if(usePack)land.setModels(unpackModels(new Uint8Array(readFileSync(new URL('dist/landscape.bin',root))).buffer))
  const original=forestCrossing()
  original.cells['13,0']=7
  await run(()=>land.rebuild(original))
  assert(land.bridges.length&&land.lakes.length)
  async function render(w,bed){
    preview=undefined
    const jobs=sent.length
    start=performance.now()
    if(bed)assert(land.paintBed(w))
    else await run(()=>{land.brushGround(w);land.paths(w.paths)})
    const ms=performance.now()-start
    return {ms,preview:preview??ms,jobs:sent.length-jobs}
  }
  async function prepare({id,cell,category,kind,index,radius}){
    const base=structuredClone(original)
    if(id===0||id===14||id===54){
      base.cells[cell]=id===0?23:id===14?4:3
      await render(base)
    }
    const w=structuredClone(base)
    let bed=false
    if(kind)w.terrainLines=[{kind,width:2,strength:2,points:[[-2,2],[1,-1],[2.5,-4]]}]
    else for(const k of radius?brush(0,0,radius).map(p=>key(...p)):[cell]){
      const edit=editCell(w,k,id,false,category,index)
      assert(paintCell(w,k,edit),edit.reason??brushNames[id])
      bed=!!edit.bedOnly
    }
    return paint=>render(paint?w:base,bed)
  }
  return {land,prepare}
}
function median(rows,k){
  const values=rows.map(r=>r[k]).sort((a,b)=>a-b),i=values.length/2
  return +((values[Math.floor(i)]+values[Math.ceil(i)-1])/2).toFixed(1)
}
assert(process.argv[2],'Provide the baseline checkout')
const roots=[pathToFileURL(process.argv[2]+'/'),new URL('.',import.meta.url)]
const usePack=roots.every(root=>existsSync(new URL('dist/landscape.bin',root)))
try{
  const runs=[await start(roots[0]),await start(roots[1])]
  const [a,b]=runs.map(r=>r.land)
  for(const spec of cases){
    const actions=[await runs[0].prepare(spec),await runs[1].prepare(spec)]
    const data=[[],[]]
    for(let i=0;i<(all?2:10);i++)for(const paint of [true,false]){
      for(const index of i%2?[1,0]:[0,1]){
        const row=await actions[index](paint)
        if(i>=(all?1:2)&&paint)data[index].push(row)
      }
      for(const k of ['channels','bridges','lakes','plan','flows'])assert.deepEqual(a[k],b[k])
      for(const k of ['position','color','floorDrop'])assert.deepEqual(a.mesh.geometry.attributes[k].array,b.mesh.geometry.attributes[k].array)
      assert.deepEqual(a.snapshot().surface?.patch.xyz,b.snapshot().surface?.patch.xyz)
    }
    const [before,after]=data.map(rows=>Object.fromEntries(['ms','preview','jobs'].map(k=>[k,median(rows,k)])))
    console.log(JSON.stringify({name:spec.name,n:data[0].length,before,after}))
  }
}finally{
  for(const f of end)await f()
}
