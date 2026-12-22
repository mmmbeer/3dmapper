import {setup} from './worker-fixture.mjs'
import {editCell,paintCell} from './dist/layers.js'
import assert from 'node:assert/strict'
import {generate,brush,key} from './dist/world.js'
import {existsSync,readFileSync} from 'node:fs'
import {unpackModels} from './dist/models.js'
const pack=new URL('./dist/landscape.bin',import.meta.url)
const models=existsSync(pack)?unpackModels(new Uint8Array(readFileSync(pack)).buffer):null
for(const name of ['Emerald Reach','Woodland','Blank']){
  const end=[],patches=[]
  let start,preview
  const {land,run,sent}=setup({after:f=>end.push(f)},()=>{preview=Math.round(performance.now()-start)})
  if(models)land.setModels(models)
  const world=generate(931,name==='Emerald Reach'?'example':'blank')
  if(name==='Woodland')for(const p of brush(0,0,10)){
    const k=key(...p)
    world.cells[k]=0
    paintCell(world,k,editCell(world,k,1,false,'Features'))
  }
  await run(()=>land.rebuild(world))
  const times=[],jobs=[]
  for(let i=0;i<14;i++){
    const k=name==='Woodland'?key(i%7-3,Math.floor(i/7)):key(11+i%4,-5+Math.floor(i/4))
    const edit=name==='Woodland'?editCell(world,k,1,true,'Features',i%7):editCell(world,k,0,false,'Land')
    assert(paintCell(world,k,edit))
    const count=sent.length
    preview=null
    start=performance.now()
    await run(()=>{land.brushGround(world);land.paths(world.paths)})
    if(i>=3){
      patches.push(preview)
      times.push(Math.round(performance.now()-start))
      jobs.push(sent.length-count)
    }
  }
  console.log(JSON.stringify({name,scenery:models?'local pack':'procedural',times,patches,jobs}))
  for(const f of end)await f()
}
