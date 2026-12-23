// Run with node benchmark-clouds.mjs. Measures main-thread cloud preparation in Node 24.
// Version changes count requests to upload instance data, not GL calls.
import {generate,inGrid} from './dist/world.js'
import {cloudLayer} from './dist/cloud-layer.js'
import {Scene,PerspectiveCamera} from './dist/lib/three.module.min.js'

const island=generate(931,'blank'),example=generate(),dense=generate(931,'blank')
island.cells['0,0']=0
for(let q=-30;q<=30;q++)for(let r=-20;r<=20;r++)
  if(inGrid(dense,q,r))dense.cells[q+','+r]=0

function measure(label,w,mode,d=100){
  const scene=new Scene(),cam=new PerspectiveCamera(32,1.6,.2,350)
  const layer=cloudLayer(scene),samples=[]
  let revision=0,uploads=0,version=0
  for(let i=-100;i<500;i++){
    const x=mode==='pan'?4*Math.sin(i*.025):0
    const a=mode==='rotate'?i*.01:0
    cam.position.set(x+d*.6*Math.sin(a),d*.8,d*.6*Math.cos(a))
    cam.lookAt(x,0,0)
    cam.updateMatrixWorld()
    if(mode==='paint'){w.cells['0,0']=i&1?0:3;revision++}
    if(mode==='coast'){
      if(i&1)w.cells['10,0']=0
      else delete w.cells['10,0']
      revision++
    }
    const start=performance.now()
    layer.prepare(w,cam,revision,(i+100)*60)
    const elapsed=performance.now()-start
    const buffer=scene.children[0]?.geometry.attributes.bank.data
    if(i>=0){
      samples.push(elapsed)
      if(buffer?.version!==version)uploads++
    }
    version=buffer?.version
  }
  samples.sort((a,b)=>a-b)
  console.log(label,'median',samples[250].toFixed(3),'ms, p95',samples[475].toFixed(3),'ms, uploads',uploads)
}
measure('Island pan',island,'pan')
measure('Island rotate',island,'rotate')
measure('Island coast edit',island,'coast')
measure('Emerald Reach pan',example,'pan',42)
measure('Emerald Reach repaint',example,'paint',42)
measure('Full grid repaint',dense,'paint')


// Build a fresh scene each time. Alternate seeds to include first placement,
// approach visibility, lobe construction and initial instance packing.
for(const d of [40,100]){
  const cam=new PerspectiveCamera(32,1.6,.2,350),samples=[]
  cam.position.set(0,d*.8,d*.6)
  cam.lookAt(0,0,0)
  cam.updateMatrixWorld()
  let puffs=0
  for(let i=-20;i<60;i++){
    const w=generate(931+i,'blank'),scene=new Scene(),layer=cloudLayer(scene)
    w.cells['0,0']=0
    const start=performance.now()
    layer.prepare(w,cam,1,10)
    const elapsed=performance.now()-start
    if(i>=0){
      samples.push(elapsed)
      puffs+=scene.children[0].geometry.instanceCount
    }
  }
  samples.sort((a,b)=>a-b)
  console.log('First placement at',d,'median',samples[30].toFixed(3),'ms, mean puffs',Math.round(puffs/60))
}
