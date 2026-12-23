// Usage: node benchmark-paired.mjs /path/to/baseline
// Append --towns for the seven-town farm planning comparison.
// Append --lake for seven towns on a map with a river-fed lake.
// Add --long for 24 measured edits per brush after four warmups.
// Start a separate worker and independent scene for each version. Reverse
// the order every two actions to balance paint and erase across both slots.
import {pathToFileURL} from 'node:url'
import {readFileSync,existsSync} from 'node:fs'
import {lakeTowns} from './lake-towns.mjs'
import assert from 'node:assert/strict'

const end=[]
async function start(root,scenario){
  const load=name=>import(new URL(name,root))
  const {setup}=await load('worker-fixture.mjs')
  const {editCell,paintCell}=await load('dist/layers.js')
  const {generate,brush,key,center}=await load('dist/world.js')
  const {unpackModels}=await load('dist/models.js')
  const file=new URL('dist/landscape.bin',root)
  const models=existsSync(file)?unpackModels(new Uint8Array(readFileSync(file)).buffer):null
  const {land,run,sent,updates}=setup({after:f=>end.push(f)})
  if(models)land.setModels(models)
  const w=generate(931,['Woodland','Blank','Towns','Lake'].includes(scenario)?'blank':'example')
  if(scenario==='Lake')lakeTowns(land,w,brush,key,center)
  if(scenario==='Towns'){
    for(const p of brush(0,0,7))w.cells[key(...p)]=0
    w.villages=[[0,0,'Town',false]]
    for(let i=0;i<6;i++)w.villages.push([7*Math.cos(i*Math.PI/3),7*Math.sin(i*Math.PI/3),'Town',false])
  }
  if(scenario==='Woodland')for(const p of brush(0,0,10)){
    const k=key(...p)
    w.cells[k]=0
    paintCell(w,k,editCell(w,k,1,false,'Features'))
  }
  await run(()=>land.rebuild(w))
  if(scenario==='Lake')assert(land.lakes.length&&land.plan.districts.length===7)
  async function editBrush(category,i){
    const remove=i%2===1
    let k=scenario==='Lake'?'12,0':scenario==='Towns'?'1,0':'2,0',edit
    if(category==='Woodland'){
      k=key(i%7-3,Math.floor(i/7))
      edit=editCell(w,k,1,true,'Features',i%7)
    }else if(category==='Blank'||category==='Remote'){
      k=key(11+i%4,-5+Math.floor(i/4))
      edit=editCell(w,k,0,false,'Land')
    }else edit=category==='Land'?editCell(w,k,remove?0:23,false,category):editCell(w,k,1,remove,category)
    assert(paintCell(w,k,edit))
    const jobs=sent.length,t=performance.now()
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    return {ms:performance.now()-t,jobs:sent.length-jobs,vertices:updates.at(-1).vertices??land.mesh.geometry.attributes.position.count}
  }
  return {editBrush,land}
}

function median(data,key){
  const sorted=data.map(d=>d[key]).sort((a,b)=>a-b)
  return +((sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2).toFixed(1)
}

assert(process.argv[2],'Provide the path to a baseline checkout')
for(const scenario of process.argv.includes('--lake')?['Lake']:process.argv.includes('--towns')?['Towns']:['City','Remote','Woodland','Blank']){
  try{
    const runs=[await start(pathToFileURL(process.argv[2]+'/'),scenario),await start(new URL('.',import.meta.url),scenario)]
    for(const name of ['City','Towns','Lake'].includes(scenario)?['Land','Features']:[scenario]){
      const data=[[],[]]
      const count=process.argv.includes('--long')?28:scenario==='City'?20:14
      for(let i=0;i<count;i++){
        for(const id of i%4<2?[0,1]:[1,0]){
          const result=await runs[id].editBrush(name,i)
          if(i>=4)data[id].push(result)
        }
        if(scenario==='Lake'){
          assert.deepEqual(runs[1].land.lakes,runs[0].land.lakes)
          assert.deepEqual(runs[1].land.channels,runs[0].land.channels)
        }
        if(scenario==='Towns'||scenario==='Lake')assert.deepEqual(runs[1].land.plan,runs[0].land.plan)
      }
      const [before,after]=data.map(rows=>Object.fromEntries(['ms','jobs','vertices'].map(k=>[k,median(rows,k)])))
      console.log(JSON.stringify({name,count:data[0].length,before,after}))
    }
  }finally{
    for(const fn of end.splice(0))await fn()
  }
}
