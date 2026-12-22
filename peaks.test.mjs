import {optionPanel} from './dist/brush-options.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {brush,center,generate,key,validate} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {groundField} from './dist/mesh-generation.js'
import {groundChange} from './dist/history-change.js'
import {peakLevels} from './dist/peak-levels.js'
import {toolState} from './dist/tool-state.js'
import {toolOptions} from './dist/palette-options.js'
import {snowCover} from './dist/climate.js'

function plain(){
  const w=generate(931,'blank')
  for(const c of brush(0,0,8))w.cells[key(...c)]=0
  return w
}
const paint=(w,level,category='Land',index,id=3,remove=false,k='0,0')=>
  paintCell(w,k,editCell(w,k,id,remove,category,index,level))
const middle=160*321+160

test('Natural summits stay bare near the equator, with only the highest caps in a temperate range',()=>{
  const w=plain(),f=groundField()
  const row=brush(0,0,6).filter(([,r])=>Math.abs(r)<=2)
  for(const c of row)w.cells[key(...c)]=3
  function caps(climate){
    w.climate=climate
    f.update(w)
    return row.filter(c=>{
      const [x,z]=center(...c).map(n=>Math.round(n*5))
      for(let i=x-3;i<=x+3;i++)for(let j=z-3;j<=z+3;j++){
        const k=middle+i+321*j
        if(f.base[k]>1.4&&f.dryColors[k*3]>.65)return true
      }
      return false
    })
  }
  const normal=caps(undefined),heights=f.base.slice()
  assert(normal.length>0&&normal.length<row.length*.4)
  assert.equal(caps({equator:0,width:8}).length,0)
  assert.deepEqual(f.base,heights)
  const polar=caps({north:1,south:1})
  assert(polar.filter(([,r])=>Math.abs(r)===2).length>row.length*.25)
  assert.deepEqual(f.base,heights)
  assert(snowCover(4.5,1)>.9)
  assert(snowCover(1.5,0,1)>.9)
})

test('Repainting reshapes the same ridge, feature or segment and restores the seeded terrain',()=>{
  const w=plain(),f=groundField()
  for(const [category,index] of [['Land'],['Features'],['Features',0]]){
    assert(paint(w,0,category,index))
    f.update(w)
    const original=f.base.slice()
    let prev=0
    for(let level=1;level<peakLevels.length;level++){
      const before=structuredClone(w)
      assert(paint(w,level,category,index))
      assert(!paint(w,level,category,index))
      const change=groundChange(before,w)
      assert.deepEqual(change.cells,[[0,0]])
      f.update(w,change.cells)
      assert(f.base[middle]>prev+.1)
      prev=f.base[middle]
      const loaded=validate(JSON.parse(JSON.stringify(w)))
      assert.deepEqual(loaded,w)
      if(level===4){
        const snapshot=f.base.slice(),colors=f.dryColors.slice()
        f.update(loaded)
        assert.deepEqual(f.base,snapshot)
        assert.deepEqual(f.dryColors,colors)
      }
    }
    assert(paint(w,0,category,index))
    f.update(w,[[0,0]])
    assert.deepEqual(f.base,original)
    if(category==='Land')paint(w,0,'Land',undefined,0)
    else paint(w,0,category,index,3,true)
  }
})

test('A mixed-height ridge uses both crests and incremental edits match a full reload',()=>{
  const w=plain(),f=groundField()
  for(let q=-2;q<=2;q++)paint(w,1,'Land',undefined,3,false,key(q,0))
  f.update(w)
  const before=f.base.slice()
  paint(w,4)
  f.update(w,[[0,0]])
  assert(f.base[middle]>before[middle]+1.5)
  assert(f.base[middle+4]>before[middle+4]+.5)
  const snapshot=f.base.slice(),colors=f.dryColors.slice()
  f.update(validate(JSON.parse(JSON.stringify(w))))
  assert.deepEqual(f.base,snapshot)
  assert.deepEqual(f.dryColors,colors)
})

test('Independent heights survive cover edits and are removed with the corresponding layer',()=>{
  const w=plain()
  paint(w,2)
  paint(w,4,'Features',1)
  paint(w,1,'Features',4)
  paint(w,0,'Features',undefined,1)
  const get=()=>validate(w).features['0,0'].heights
  assert.deepEqual(get(),{land:2,1:4,4:1})
  paint(w,3,'Features',4)
  paint(w,0,'Features',1,2)
  assert.deepEqual(get(),{land:2,4:3})
  paint(w,0,'Land',undefined,0)
  assert.deepEqual(get(),{4:3})
  paint(w,0,'Features',4,3,true)
  assert.deepEqual(validate(w).features['0,0'],{forest:true,hills:2})
  for(const heights of [{land:1},{peak:3},{2:2},null,[],{}]){
    w.features['0,0']={heights}
    assert.throws(()=>validate(w))
  }
  for(const peak of [-1,0,5,1.2,'2']){
    w.features['0,0']={relief:3,heights:{peak}}
    assert.throws(()=>validate(w))
  }
})

test('Land and segment mountain tiles offer comparable heights before selection',()=>{
  const mode=toolState({})
  assert.match(toolOptions(mode,{}),/data-options="3"/)
  assert.doesNotMatch(toolOptions(mode,{}),/id="peakLevel"/)
  assert.match(optionPanel(3,mode),/data-value="0" aria-pressed="true".*Natural/)
  Object.assign(mode,{category:'Features',segmentBrush:true,peakLevel:4})
  assert.match(toolOptions(mode,{}),/data-options="3"/)
  assert.match(optionPanel(3,mode),/data-value="4" aria-pressed="true".*Towering/)
  for(const category of ['Land','Features']){
    mode.category=category
    const heights=[...optionPanel(3,mode).matchAll(/translate\(44 63\) scale\(([.0-9]+)\)/g)].map(m=>Number(m[1]))
    assert.equal(heights.length,4)
    assert(heights.every((n,i)=>!i||n>heights[i-1]))
  }
  mode.category='Features'
  mode.removeFeature=true
  assert.doesNotMatch(toolOptions(mode,{}),/data-options=/)
})
