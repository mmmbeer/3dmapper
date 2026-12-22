import {test} from 'node:test'
import assert from 'node:assert/strict'
import {coastPlan} from './dist/coast.js'
import {generate,validate,brush,hex,key,center} from './dist/world.js'
import {terrain} from './dist/terrain.js'
import {Scene} from './dist/lib/three.module.min.js'

const cape=()=>({...generate(931,'blank'),cells:{'0,0':3,'-1,0':2,'-2,0':0}})
const fromTip=w=>coastPlan(w).islets.filter(p=>p.source==='0,0')

test('Relief creates directional cliffs, rocky foreshores and soft lowlands',()=>{
  const edges=(cells)=>coastPlan({seed:931,cells}).edges.filter(e=>e.source==='0,0')
  for(const id of [2,3,5,8,9,10]){
    const coast=edges({'0,0':id,'-1,0':3})
    assert.equal(coast.length,5)
    assert(coast.every(e=>e.wet&&e.dx>-.99))
    if(id===3)assert(coast.every(e=>e.cliff))
    if(id===9)assert(coast.some(e=>!e.cliff))
  }
  for(const id of [0,1,4,6,11,12,13,14,17,21])assert.deepEqual(edges({'0,0':id}),[])
  const bench=edges({'0,0':0,'-1,0':2})
  assert.equal(bench.length,1)
  assert(bench[0].wet&&!bench[0].cliff&&bench[0].dx===1)
  const inland=edges({'0,0':3,'1,0':0}).find(e=>e.dx===1)
  assert.equal(inland,undefined,'ordinary foothills replace inland cliff walls')
  const volcano=coastPlan({seed:931,cells:{'0,0':0,'1,0':0},features:{'0,0':{volcano:true}}})
  assert(!volcano.edges.some(e=>e.dx===1&&!e.wet),'low cones drain into their foothills')
  assert(!edges({'0,0':3,'1,0':2}).some(e=>e.dx===1))
})

test('Shore islets stay close, respect painted features and avoid lakes',()=>{
  const w=cape(),islets=fromTip(w)
  assert(islets.length>=1&&islets.length<=2)
  assert(islets.every(p=>p.rocky&&Math.hypot(p.x,p.z)<2.1))
  const k=key(...hex(islets[0].x,islets[0].z))
  for(const id of [7,17,18,20,0]){
    w.cells[k]=id
    assert(!fromTip(w).some(p=>key(...hex(p.x,p.z))===k))
  }
  w.cells[k]=19
  assert.deepEqual(fromTip(w),islets)
  for(const [q,r] of brush(0,0,7)){
    if(Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))===7)w.cells[key(q,r)]=0
  }
  assert.deepEqual(fromTip(w),[])
  const flat=generate(931,'blank')
  for(const [q,r] of brush(0,0,8))if(center(q,r)[0]<=0)flat.cells[key(q,r)]=3
  assert.deepEqual(fromTip(flat),[])
})

test('Seeded coasts survive paint order and JSON round trips without writing new biomes',()=>{
  for(const mode of ['example','island','archipelago']){
    let singles=0,pairs=0
    for(let seed=931;seed<941;seed++){
      const w=generate(seed,mode),before=JSON.stringify(w)
      const plan=coastPlan(w)
      assert.equal(JSON.stringify(w),before)
      assert(!Object.values(w.cells).some(id=>id===15||id===16))
      const copy=validate(JSON.parse(before))
      copy.cells=Object.fromEntries(Object.entries(copy.cells).reverse())
      assert.deepEqual(coastPlan(copy),plan)
      const groups=Object.groupBy(plan.islets,p=>p.source)
      for(const [source,group] of Object.entries(groups)){
        const [x,z]=center(...source.split(',').map(Number))
        assert(group.length===1||group.length===2)
        if(group.length===1)singles++
        else{
          pairs++
          assert(Math.hypot(group[0].x-group[1].x,group[0].z-group[1].z)<2.46)
        }
        for(const p of group){
          assert(Math.hypot(x-p.x,z-p.z)<2.1)
          const [q,r]=hex(p.x,p.z),[a,b]=hex(x,z)
          assert.equal(Math.max(Math.abs(q-a),Math.abs(r-b),Math.abs(q+r-a-b)),1)
          assert([7,19].includes(w.cells[key(...hex(p.x,p.z))]??7))
        }
      }
    }
    assert(singles>pairs&&pairs>0)
  }
})

test('Editing a cape removes its islets and matches a full rebuild, including color',t=>{
  // Only the terrain mesh is needed here. No WebGL context or path atlas.
  const previous=globalThis.document
  t.after(()=>{globalThis.document=previous})
  globalThis.document={createElement:()=>({getContext:()=>({})})}
  const land=terrain(new Scene()),w=cape(),islets=fromTip(w)
  const colors=()=>land.mesh.geometry.attributes.color.array.slice()
  land.ground(w)
  const initial=land.snapshot().array,paint=colors()
  for(const {x,z} of islets){
    assert(land.hasIslet(...hex(x,z)))
    assert(land.elevation(x,z)>.04)
  }
  const slope=Array.from({length:7},(_,i)=>land.elevation(i*.2,0))
  assert(slope[0]>1&&slope.at(-1)===0)
  assert(slope.slice(1).every((h,i)=>h<=slope[i]&&slope[i]-h<.55))
  delete w.cells['0,0']
  land.ground(w,[[0,0]])
  const edited=land.snapshot().array,tints=colors()
  // The old islets disappear with the headland.
  assert.equal(land.elevation(islets.at(-1).x,islets.at(-1).z),0)
  land.ground(w)
  assert.deepEqual(edited,land.snapshot().array)
  assert.deepEqual(tints,colors())
  w.cells['0,0']=3
  land.ground(w,[[0,0]])
  assert.deepEqual(initial,land.snapshot().array)
  assert.deepEqual(paint,colors())
  w.cells={'0,0':17,'5,0':15,'10,0':16}
  land.ground(validate(w))
  for(const q of [0,5,10])assert(land.elevation(...center(q,0))>.1)
})

test('Low banks grade toward a painted inlet without turning a backed beach into cliffs',async()=>{
  const {groundField}=await import('./dist/mesh-generation.js')
  const w=generate(931,'blank')
  for(const c of brush(0,0,7))w.cells[key(...c)]=0
  const f=groundField()
  f.update(w)
  const inland=f.base[160*321+180]
  const bay=[[-1,0],[0,0],[1,0]]
  for(const c of bay)w.cells[key(...c)]=19
  f.update(w,bay)
  const {base,shoreDepth}=f
  assert.equal(base[160*321+180],inland)
  assert.equal(base[160*321+160],0)
  let count=0
  for(let i=144;i<=176;i++)for(let j=152;j<=168;j++){
    const k=j*321+i
    if(!base[k])continue
    for(const d of [1,-1,321,-321])if(!base[k+d]){
      count++
      assert(base[k]<.115)
      assert(base[k-d]<.19)
    }
  }
  assert(count>50)
  const rebuilt=groundField()
  rebuilt.update(w)
  assert.deepEqual(base,rebuilt.base)
  for(const c of bay)w.cells[key(...c)]=18
  rebuilt.update(w,bay)
  assert.deepEqual(shoreDepth,rebuilt.shoreDepth)
  for(const c of brush(0,0,7))w.cells[key(...c)]=c[1]<0?2:c[1]===0?0:19
  const {coast}=f.update(w)
  assert(coast.edges.some(e=>e.bench))
  for(let i=150;i<=170;i++)for(let j=160;j<=164;j++)assert.equal(f.shoreRock[j*321+i],0)
})
