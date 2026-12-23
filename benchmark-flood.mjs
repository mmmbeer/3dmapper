// Compare a full priority flood and local repair on the same elevation edits.
// Run with Node 24. Optionally supply a version 117 checkout for comparison.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {repairFlood,floodPatch,applyFloodPatch} from './dist/flood.js'
import {watershed,restoreWatershed} from './dist/lakes.js'
import {drainage} from './dist/drainage.js'

const original=process.argv[2]?(await import(pathToFileURL(process.argv[2]+'/dist/lakes.js'))).watershed:null
const n=320,s=n+1
function median(a){
  const sorted=a.toSorted((a,b)=>a-b)
  return (sorted[Math.floor((a.length-1)/2)]+sorted[Math.floor(a.length/2)])/2
}
for(const radius of [61,149]){
  const base=Float32Array.from({length:s*s},(_,k)=>{
    const x=k%s-n/2,z=Math.floor(k/s)-n/2,r=Math.hypot(x,z)
    if(r>=radius)return 0
    return .32+.32*(1-r/radius)+.11*Math.sin(x*.13)*Math.cos(z*.21)+.03*Math.sin(.47*x+.24*z)
  })
  const {sea}=drainage(k=>base[k],n)
  let old=watershed(base,n,null,sea)
  const times={full:[],local:[],vertices:[]}
  if(original)times.v117=[]
  for(let i=0;i<40;i++){
    const previous=base.slice(),changed=new Set()
    const angle=(i>>1)*2.4,x=Math.round(160+radius*.42*Math.cos(angle)),z=Math.round(160+radius*.42*Math.sin(angle))
    for(let a=-7;a<=7;a++)for(let b=-7;b<=7;b++){
      const r=Math.hypot(a,b)
      if(r>=7)continue
      const k=(z+b)*s+x+a
      base[k]+=(i%2?-.18:.18)*(1-r/7)
      changed.add(k)
    }
    const ops={
      full:()=>watershed(base,n,null,sea).snapshot(),
      local:()=>repairFlood(old,base,previous,sea,changed)
    }
    if(original)ops.v117=()=>original(base,n,null,sea).snapshot()
    const results={},order=Object.keys(ops)
    if(i%4<2)order.reverse()
    for(const key of order){
      const start=performance.now()
      results[key]=ops[key]()
      if(i>=8)times[key].push(performance.now()-start)
    }
    const {field,indices}=results.local
    if(i>=8)times.vertices.push(indices.length)
    assert.deepEqual(field,results.full)
    if(original){
      assert.deepEqual(field.level,results.v117.level)
      assert.deepEqual(field.labels,results.v117.labels)
    }
    const patch=floodPatch(old,field,indices)
    assert.deepEqual(applyFloodPatch(old,structuredClone(patch)),field)
    old=restoreWatershed(base,n,field)
  }
  console.log({land:sea.length-sea.reduce((a,b)=>a+b),samples:times.full.length,
    ...Object.fromEntries(Object.entries(times).map(([k,v])=>[k,+median(v).toFixed(2)]))})
}
