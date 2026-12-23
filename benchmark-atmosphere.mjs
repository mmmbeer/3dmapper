import {setup} from './worker-fixture.mjs'
import {generate,key} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {atmosphere} from './dist/atmosphere.js'
import {PerspectiveCamera,Scene} from './dist/lib/three.module.min.js'
import {existsSync,readFileSync} from 'node:fs'
import {unpackModels} from './dist/models.js'
const end=[]
const {land,run,sent}=setup({after:f=>end.push(f)})
const w=generate(),session={map:w,drag:null}
const pack=new URL('./dist/landscape.bin',import.meta.url)
if(existsSync(pack))land.setModels(unpackModels(new Uint8Array(readFileSync(pack)).buffer))
const cam=new PerspectiveCamera(32,1.5,.2,350),scene=new Scene()
cam.position.set(0,13,11);cam.lookAt(0,0,0);cam.updateMatrixWorld()
const air=atmosphere(scene,session,land,cam)
await run(()=>land.rebuild(w))
const data=[[],[]],jobs=[[],[]],frames=[]
for(let round=0;round<32;round++){
  const enabled=[0,1,1,0][round%4]
  if(enabled)delete w.atmosphere;else w.atmosphere={activity:0}
  const ready=performance.now()
  if(enabled){
    await new Promise(resolve=>air.prepare(900,false,false,resolve))
    for(let i=0;i<4;i++){
      const start=performance.now()
      air.update(i*.05)
      frames.push(performance.now()-start)
    }
  }
  else air.prepare(900,false,false,()=>{throw Error('Unexpected activation')})
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,350-(performance.now()-ready))))
  session.drag={mode:'edit'}
  air.suspend()
  for(let i=0;i<14;i++){
    const k=key(11+i%4,-5+Math.floor(i/4))
    const edit=editCell(w,k,round%2===0?0:21,false,'Land')
    paintCell(w,k,edit)
    const count=sent.length
    const start=performance.now()
    await run(()=>{land.brushGround(w);land.paths(w.paths)})
    if(air.update(performance.now()/1000)||scene.children.some(x=>x.visible))throw Error('animation during stroke')
    if(i>=3){
      data[enabled].push(performance.now()-start)
      jobs[enabled].push(sent.length-count)
    }
  }
  session.drag=null
}
for(const f of end)await f()
// Match terrain, idle interval and brush duration in both groups. Skip
// three warm-up stamps in each burst. These are CPU and worker times.
for(const [label,v] of Object.entries({off:data[0],subtle:data[1],offJobs:jobs[0],subtleJobs:jobs[1],animationCPU:frames})){
  v.sort((a,b)=>a-b)
  console.log(label,v.length,v[Math.floor(v.length/2)],v[Math.floor(v.length*.95)])
}
