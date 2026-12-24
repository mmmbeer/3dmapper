// node benchmark-forests.mjs /path/to/v131
import {pathToFileURL} from 'node:url'
import {existsSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {forestCrossing} from './forest-crossing.mjs'

const end=[]
async function setupRun(root,baseline){
  const load=file=>import(new URL(file,root))
  const {setup}=await load('worker-fixture.mjs')
  const {unpackModels}=await load('dist/models.js')
  const {editCell,paintCell}=await load('dist/layers.js')
  let preview,start
  const {land,run,updates}=setup({after:f=>end.push(f)},()=>{preview=performance.now()-start})
  if(usePack)land.setModels(unpackModels(new Uint8Array(readFileSync(new URL('dist/landscape.bin',root))).buffer))
  const w=forestCrossing()
  await run(()=>land.rebuild(w))
  assert(land.bridges.length&&land.channels.length&&land.lakes.length)
  const paint=id=>assert(paintCell(w,'0,0',editCell(w,'0,0',id,false,'Land')))
  async function edit(id){
    if(!id){
      w.cells['0,0']=0
      delete w.features['0,0']
    }else if(baseline&&id===10){
      // The old alpine brush made snow flats. Time the equivalent wooded
      // mountain using the two layers committed in one worker request.
      paint(3)
      paint(1)
    }else paint(id)
    preview=undefined
    start=performance.now()
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    return {ms:performance.now()-start,preview,vertices:updates.at(-1).vertices}
  }
  return {land,edit}
}
const median=list=>{
  const sorted=list.slice().sort((a,b)=>a-b),i=sorted.length/2
  return +((sorted[i-1]+sorted[i])/2).toFixed(1)
}
assert(process.argv[2],'Provide the baseline checkout')
const roots=[pathToFileURL(process.argv[2]+'/'),new URL('.',import.meta.url)]
const usePack=roots.every(root=>existsSync(new URL('dist/landscape.bin',root)))
try{
  const runs=[await setupRun(roots[0],true),await setupRun(roots[1],false)]
  for(const id of [25,10]){
    const data=[[],[]]
    for(let i=0;i<12;i++)for(const action of [id,0]){
      for(const index of i%2?[1,0]:[0,1]){
        const row=await runs[index].edit(action)
        if(i>=2&&action)data[index].push(row)
      }
      for(const field of ['channels','bridges','lakes','plan'])assert.deepEqual(runs[0].land[field],runs[1].land[field])
      assert.deepEqual(runs[0].land.snapshot().array,runs[1].land.snapshot().array)
    }
    const [before,after]=data.map(rows=>Object.fromEntries(['ms','preview','vertices'].map(k=>[k,median(rows.map(row=>row[k]))])))
    console.log({id,strokes:data[0].length,before,after})
  }
}finally{
  for(const f of end)await f()
}
