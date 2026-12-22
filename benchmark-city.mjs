// Compare repeated terrain and canopy edits beside the Emerald Reach city.
// The worker fixture uses a synthetic route canvas and no GPU.
import {setup} from './worker-fixture.mjs'
import {generate} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {unpackModels} from './dist/models.js'
import {existsSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const file=new URL('./dist/landscape.bin',import.meta.url)
const pack=existsSync(file)?unpackModels(new Uint8Array(readFileSync(file)).buffer):null
const end=[],{land,run,sent}=setup({after:f=>end.push(f)})
const w=generate(931,'example'),cell='2,0'
if(pack)land.setModels(pack)
try{
  await run(()=>land.rebuild(w))
  for(const category of ['Land','Features']){
    const times=[],jobs=[]
    for(let i=0;i<10;i++){
      const remove=i%2===1
      const edit=category==='Land'?editCell(w,cell,remove?0:23,false,category):editCell(w,cell,1,remove,category)
      assert(paintCell(w,cell,edit))
      const t=performance.now(),count=sent.length
      await run(()=>{land.brushGround(w);land.paths(w.paths)})
      if(i<3)continue
      times.push(Math.round(performance.now()-t))
      jobs.push(sent.length-count)
    }
    console.log(JSON.stringify({category,times,jobs,median:times.toSorted((a,b)=>a-b)[3]}))
  }
}finally{
  for(const f of end)await f()
}
