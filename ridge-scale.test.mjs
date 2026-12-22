import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,brush,key,center} from './dist/world.js'
import {useScale} from './dist/scale.js'
import {groundField,lattice,shapeMesh} from './dist/mesh-generation.js'
import {resolution as n} from './dist/heightfield.js'
import {sampleGrid,solveRoutes} from './dist/generation-core.js'
import {drainage} from './dist/drainage.js'
import {currentLines} from './dist/currents.js'

function cluster(features){
  const w=generate(931,'blank')
  for(const c of brush(0,0,5))w.cells[key(...c)]=0
  w.features={}
  for(const c of brush(0,0,2)){
    if(features)w.features[key(...c)]={relief:3}
    else w.cells[key(...c)]=3
  }
  return w
}

for(const features of [false,true])test('All 42 passes in a dense '+(features?'feature':'land')+' range stay above the valley floor',()=>{
  const w=cluster(features),field=groundField()
  for(const hexMiles of [60,120]){
    field.update({...w,hexMiles})
    const mesh=lattice(field.base,n)
    const h=(x,z)=>sampleGrid(x,z,mesh,n)
    let edges=0
    for(const [q,r] of brush(0,0,2)){
      const [x,z]=center(q,r)
      for(const [a,b] of [[1,0],[0,1],[-1,1]]){
        const k=key(q+a,r+b)
        if(w.cells[k]!==3&&!w.features[k])continue
        const [u,v]=center(q+a,r+b),low=Math.min(h(x,z),h(u,v))
        for(let i=1;i<12;i++){
          const y=h(x+(u-x)*i/12,z+(v-z)*i/12)
          assert(y>low*(hexMiles===60?.7:.59),[k,q,r,i,hexMiles,y,low])
        }
        edges++
      }
    }
    assert.equal(edges,42)
  }
})

test('An existing mountain spring keeps one continuous current through scale changes and undo',t=>{
  t.after(()=>useScale())
  const w=cluster(false),field=groundField()
  let original,stroke
  for(const mi of [60,120,90,30,240,60]){
    useScale(mi)
    w.hexMiles=mi
    const {vents}=field.update(w),base=field.base
    const basin=drainage(k=>base[k],n,w.seed)
    if(!stroke){
      w.paths=[{type:'River',linear:true,width:.32,points:basin.trace([0,0])}]
      stroke=structuredClone(w.paths)
    }
    const routes=solveRoutes(w,vents,base,n,basin)
    const {heights}=shapeMesh(w,field,routes,n)
    const mesh=lattice(heights,n),h=(x,z)=>sampleGrid(x,z,mesh,n)
    const main=routes.channels.filter(c=>!c.delta)
    const lines=currentLines(main,h)
    assert.equal(lines.length,1,mi+' mi/hex')
    assert.deepEqual([lines[0][0].x,lines[0][0].z],[0,0])
    assert(lines[0].at(-1).h<=.001)
    assert.deepEqual(w.paths,stroke)
    if(!original)original=heights
    else if(mi===60)assert.deepEqual(heights,original)
  }
})
