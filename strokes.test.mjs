import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mergePaths,clearPaths} from './dist/strokes.js'
import {roadNetwork} from './dist/roads.js'
import {rivers} from './dist/rivers.js'
import {generate,validate} from './dist/world.js'
import {editHistory} from './dist/history.js'
const river=(...points)=>({type:'River',width:.48,points})
const road=(...points)=>({type:'Road',kind:'dirt',width:.26,points})
const water=paths=>rivers(paths,(x,z)=>.52-.01*z,()=>false)
const network=paths=>roadNetwork(paths)
for(const draw of [river,road]){
  const main=draw([0,0],[0,6])
  test(main.type+' retraces in either direction reuse the existing path',()=>{
    for(const p of [draw([0,0],[0,6]),draw([.05,5],[.03,3],[-.02,1]),draw([0,6],[0,0])]){
      const old=structuredClone(main)
      const result=mergePaths([main],[p])
      assert.deepEqual(result,[old])
      assert.equal(result[0],main)
      assert.deepEqual(mergePaths([],[main,p]),[old])
    }
  })
  test(main.type+' partial retraces extend either end as one path',()=>{
    for(const [a,b] of [[2,8],[8,2],[-2,4],[4,-2],[-2,8],[8,-2]]){
      const result=mergePaths([main],[draw([0,a],[0,b])])
      assert.equal(result.length,1)
      const {points}=result[0]
      assert.deepEqual(points[0],[0,Math.min(a,b,0)])
      assert.deepEqual(points.at(-1),[0,Math.max(a,b,6)])
      assert.ok(points.every((p,i)=>!i||p[1]>points[i-1][1]))
      const w={...generate(12,'blank'),paths:result}
      assert.deepEqual(validate(JSON.parse(JSON.stringify(w))),w)
    }
  })
  test(main.type+' preserves separate nearby lines, crossings and true branches',()=>{
    for(const points of [[[.5,0],[.5,6]],[[-3,2],[3,2]]]){
      const independent=draw(...points)
      assert.deepEqual(mergePaths([main],[independent]),[main,independent])
    }
    for(const points of [[[-4,1],[0,2],[0,5]],[[0,5],[0,2],[-4,1]]]){
      const result=mergePaths([main],[draw(...points)])
      assert.equal(result.length,2)
      assert.ok(result[1].points.every(p=>p[1]<2.1))
      assert.ok(result[1].points.some(p=>p[0]===0))
      if(main.type==='Road')assert.deepEqual(network(result).junctions.map(n=>n.angles.length),[3])
    }
  })
}
test('Retracing a river adds no runoff, while a new tributary feeds it just once',()=>{
  const main=river([0,0],[0,6])
  const result=mergePaths([main],[river([.04,5],[.04,1])])
  assert.deepEqual(water(result),water([main]))
  const branch=river([-3,2],[0,2],[0,5])
  const joined=mergePaths([main],[branch])
  const terminal=paths=>water(paths).filter(r=>r.path===main).at(-1).samples[1].flow
  assert.ok(terminal(joined)>terminal([main]))
  assert.ok(Math.abs(terminal(joined)-terminal([main,river([-3,2],[0,2])]))<.003)
  assert.equal(terminal(mergePaths(joined,[branch])),terminal(joined))
})
test('An overlapping middle section leaves both branches and a single shared road',()=>{
  const main=road([0,0],[0,7])
  const result=mergePaths([main],[road([-3,1],[0,2],[0,5],[3,6])])
  assert.equal(result.length,3)
  assert.deepEqual(network(result).junctions.map(n=>n.angles.length),[3,3])
  assert.equal(new Set(result.map((_,i)=>network(result).component(i))).size,1)
})
test('Road route anchors reuse the same road across an intervening junction',()=>{
  const net=network([road([0,0],[0,6]),road([-1,3],[0,3])])
  assert.equal(net.sameRoad(net.snap([.12,1]),net.snap([.08,5])),true)
  assert.equal(net.sameRoad([0,2],[-.6,3]),false)
})
test('Merging respects layers and retains the original material on a shared section',()=>{
  const main=road([0,0],[0,6]),other=river([0,0],[0,6])
  const update={...road([0,2],[0,5]),kind:'stone',width:.41}
  assert.deepEqual(mergePaths([main],[other,update]),[main,other])
  assert.deepEqual(mergePaths([],generate().paths),generate().paths)
})
test('Clear roads, rivers or both, undo, refresh and redo without changing other map data',()=>{
  for(const kind of ['Road','River','Both']){
    const w=generate(),history=editHistory(),before=JSON.stringify(w)
    const remaining=clearPaths(w.paths,kind)
    assert.equal(remaining.length,kind==='Both'?0:kind==='Road'?3:4)
    assert.ok(remaining.every(p=>p.type!==kind))
    const after=JSON.stringify({...w,paths:remaining})
    history.commit(before,after)
    assert.deepEqual(history.step(false,after),w)
    const saved=history.pack(before),reload=editHistory()
    reload.load(saved,before)
    assert.equal(JSON.stringify(reload.step(true,before)),after)
    assert.equal(reload.canRedo,false)
    assert.equal(JSON.stringify(reload.step(false,after)),before)
    assert.equal(reload.commit(before,before),false)
    assert.equal(reload.canRedo,true)
    reload.commit(before,JSON.stringify({...w,name:'Changed'}))
    assert.equal(reload.canRedo,false)
    const different=editHistory()
    different.load(saved,after)
    assert.equal(different.canRedo,false)
  }
})
test('Reversed freehand retraces of every curved example path add no geometry',()=>{
  const {paths}=generate()
  for(const p of paths){
    const repeat={...p,points:p.points.map(([x,z])=>[x+.04,z-.02]).reverse()}
    assert.deepEqual(mergePaths(paths,[repeat]),paths)
  }
})
test('Undo of one merge restores the original geometry and redo restores both new branches',()=>{
  const w=generate(11,'blank')
  w.paths=[road([0,0],[0,7])]
  const h=editHistory(),before=JSON.stringify(w)
  w.paths=mergePaths(w.paths,[road([-3,1],[0,2],[0,5],[3,6])])
  const after=JSON.stringify(w)
  h.commit(before,after)
  assert.equal(JSON.stringify(h.step(false,after)),before)
  assert.deepEqual(h.step(true,before),w)
})

test('A short outlet from the tip of a loop reaches water in either direction exactly once',()=>{
  for(const [width,d] of [[.32,.14],[.48,.21],[.86,.39],[.32,.29]]){
    const loop={type:'River',linear:true,width,points:[[0,-2],[.2,-.8],[.2,-.2],[.1,-.1],[0,0],[-.1,-.1],[-.2,-.2],[-.2,-.8],[0,-2]]}
    const tip=[-d*.68,d*.73]
    for(const points of [[[0,0],tip],[tip,[0,0]]]){
      const connector={type:'River',linear:true,width:.32,points}
      const paths=mergePaths([loop],[connector])
      assert.equal(paths.length,2)
      assert.deepEqual(mergePaths(paths,[connector]),paths)
      assert.deepEqual(mergePaths(paths,[{...connector,points:points.toReversed()}]),paths)
      const h=(x,z)=>z>=d*.68?0:.3-z*.05
      const link=rivers(paths,h,()=>false).filter(c=>c.path===connector)
      assert(link.length)
      assert(link.every(c=>c.samples[0].z<c.samples[1].z))
      assert(link.some(c=>c.samples[1].h===0))
      assert(!link.some(c=>c.delta))
    }
  }
})
