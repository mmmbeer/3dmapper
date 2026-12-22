import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {brush,generate,validate} from './dist/world.js'
import {toolState,tools,brushRoadWidths} from './dist/tool-state.js'
import {toolOptions} from './dist/palette-options.js'
import {styles,roadNetwork} from './dist/roads.js'
import {roadWeight} from './dist/scale.js'
import {mergePaths} from './dist/strokes.js'

test('The main tools live in the header and the palette only shows controls',()=>{
  const page=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
  assert.match(page,/<header>[\s\S]*id="tools"[\s\S]*<\/header>/)
  assert.doesNotMatch(page,/id="(heading|hint|action)"/)
  const mode=toolState({})
  for(const tool of tools){
    mode.tool=tool
    const html=toolOptions(mode,{villages:[]})
    assert.doesNotMatch(html,/<p>|Brush size|undefined/)
    if(tool==='Move')assert.equal(html,'')
    if(tool==='River'||tool==='Road')assert.match(html,/id="size"/)
  }
})
test('Terrain and terrain erasure offer only one and seven hexes, plus feature segments',()=>{
  const mode=toolState({})
  for(const tool of ['Terrain','Erase']){
    mode.tool=tool
    mode.erasing='Terrain'
    for(const radius of [0,1]){
      mode.radius=radius
      const html=toolOptions(mode,{})
      assert.deepEqual([...html.matchAll(/data-radius="(\d)"/g)].map(m=>Number(m[1])),[0,1])
      assert.match(html,new RegExp('data-radius="'+radius+'"[^>]*aria-pressed="true"'))
      assert.doesNotMatch(html,/type="range"/)
      assert.equal(brush(0,0,radius).length,radius===0?1:7)
    }
  }
  Object.assign(mode,{tool:'Terrain',category:'Features',biome:1,segmentBrush:true,removeFeature:true})
  assert.match(toolOptions(mode,{}),/data-feature="Remove"[^>]*aria-pressed="true"[^>]*><i[^>]*data-lucide="minus"/)
  assert.match(toolOptions(mode,{}),/data-scope="segment"[^>]*aria-pressed="true"/)
  mode.biome=22
  assert.match(toolOptions(mode,{}),/data-scope="segment"[^>]*disabled/)
})
test('New roads use half width on each surface, and new rivers use a quarter of the previous flow',()=>{
  const mode=toolState({})
  assert.equal(mode.widths.Road,.09)
  assert.equal((mode.widths.River/.32)**2,.25)
  for(const [kind,{width}] of Object.entries(styles)){
    assert.equal(brushRoadWidths[kind],width/2)
    assert(roadWeight(brushRoadWidths[kind])<=roadWeight(width,false)*.501)
  }
})
test('Narrow legacy paths keep their rendered width when a new fine stroke is added and saved',()=>{
  const path={type:'Road',width:.1,kind:'cart',linear:true,points:[[0,0],[1,0]]}
  const w=generate(1,'blank')
  w.paths=mergePaths([path],[{...path,fine:true,points:[[1,0],[2,0]]}])
  const net=roadNetwork(validate(JSON.parse(JSON.stringify(w))).paths)
  assert.equal(net.strokes.length,2)
  assert.equal(net.strokes[0].width,.033)
  assert.equal(net.strokes[1].width,roadWeight(.1))
  assert(net.strokes[1].width<net.strokes[0].width)
})
