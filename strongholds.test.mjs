import {toolOptions} from "./dist/palette-options.js"
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,validate} from './dist/world.js'
import {toolState} from './dist/tool-state.js'
import {placeTile} from './dist/tiles.js'
import {buildPlaces} from './dist/settlements.js'
import {planPlaces,enoughLots} from './dist/settlements.js'
import {placement} from './dist/placement.js'
import {proposeTown} from './dist/town-region.js'
import {roadNetwork,connectVillages} from './dist/roads.js'
import {placeBuildings} from './dist/models.js'
import {groundDetail,soilMap} from './dist/ground-material.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution} from './dist/heightfield.js'
import {paving} from './dist/paving.js'
import {Scene,ShaderLib} from './dist/lib/three.module.min.js'

const flat=()=>.35,clear=()=>false
const map=()=>generate(128,'blank')
const layout=(w,height=flat,wet=clear)=>planPlaces(w,roadNetwork(w.paths),height,wet,wet,{noStops:true})
const road=z=>({type:'Road',kind:'dirt',width:.11,linear:true,points:[[-2,z],[2,z]]})
for(const type of ['Castle','Fort']){
  test(type+' uses single placement, survives save, rerolls and stays outside region merges',()=>{
    const w=map()
    const mode=Object.assign(toolState({drag:{autoRegion:true}}),{tool:'Places',townPaint:true,settlement:type})
    assert(mode.regionMode())
    assert.match(toolOptions(mode,w),new RegExp('data-place="'+type+'" aria-pressed="true"'))
    assert.notEqual(placeTile(type),placeTile('Village'))
    const land={elevation:flat,onRiver:clear,previewSite:site=>layout({...w,villages:[site]})}
    const stamp=()=>placement(w,land,[0,0],type,false)
    const {site,plan}=stamp()
    assert.deepEqual(site,[0,0,type,true])
    w.villages.push(site)
    const saved=validate(JSON.parse(JSON.stringify(w)))
    const again=layout(saved)
    assert.deepEqual(plan.walls,again.walls)
    assert.deepEqual(plan.lots,again.lots)
    assert.equal(again.gates.length,1)
    assert.equal(again.fields.length,0)
    assert(enoughLots(again,site))
    const shapes=new Set()
    placeBuildings(again,flat,(name,...args)=>{
      assert(args.every(Number.isFinite))
      shapes.add(name)
    })
    for(const key of ['wall','tower',type==='Castle'?'keep':'hall'])assert(shapes.has(key))
    assert.equal(shapes.has('spire'),type==='Castle')
    const parts=[]
    buildPlaces(again,flat,(shape,...values)=>{
      assert(values.every(Number.isFinite))
      parts.push(shape)
    })
    assert(parts.includes('trunk')&&parts.includes('cube'))
    const reroll=stamp()
    assert(reroll.repeat)
    assert.notDeepEqual(reroll.plan.walls,again.walls)
    const region=[[-1,-1],[1,-1],[1,1],[-1,1]]
    assert(proposeTown(w,land,region,'Town',false).reason)
    assert.deepEqual(validate({...w,villages:[[...site,1,region]]}).villages[0][5],region)
  })
  test(type+' faces its access road, opens through gates and rejects unsafe terrain',()=>{
    const w=map()
    w.villages=[[0,0,type,true]]
    w.paths=[road(.65)]
    const plan=layout(w)
    assert(Math.abs(plan.lanes[0].at(-1)[1]-.65)<1e-6)
    assert.equal(plan.gates.length,1)
    w.paths=[road(0)]
    const crossing=layout(w)
    assert.equal(crossing.gates.length,2)
    for(const lot of crossing.lots)assert(lot.corners.every(p=>Math.abs(p[1])>.02))
    assert.equal(layout(w,flat,(x,z)=>z>.08).walls.length,0)
    assert.equal(layout(w,(x,z)=>.45+x).gates.length,0)
  })
}
test('Connect places joins a fort and castle with usable entrance paths',()=>{
  const w=map()
  w.villages=[[0,0,'Castle',true],[2,0,'Fort',true]]
  const planner={island:()=>0,accessible:()=>true,route:(a,b)=>[a,b],indexRoad(){}}
  const {complete,added}=connectVillages(w,planner,'trail',.1)
  assert(complete&&added.length===1)
  w.paths=added
  const plan=layout(w)
  assert.equal(plan.gates.length,2)
  assert.equal(plan.districts.length,2)
  for(const lane of plan.lanes)assert(roadNetwork(added).nearest(lane.at(-1),.001))
})
test('All six road materials share a mipmapped detail map with independent grain, stone and grass channels',()=>{
  const tex=groundDetail()
  assert(tex.generateMipmaps)
  for(let i=0;i<4;i++)assert(new Set(tex.image.data.filter((_,k)=>k%4===i)).size>20)
  const kinds=['dirt','cart','trail','snow','gravel','stone']
  const w=map()
  w.paths=kinds.map((kind,i)=>({...road(i*.25),kind}))
  const layer=paving(new Scene(),roadNetwork(w.paths),w,flat,clear,[])
  const seen=new Set()
  for(const mesh of layer.group.children){
    const source={...ShaderLib.phong,uniforms:{}}
    mesh.material.onBeforeCompile(source)
    assert.equal(source.uniforms.surfaceDetail.value,tex)
    assert.match(source.fragmentShader,/float shoulder=/)
    seen.add(mesh.name)
  }
  assert.equal(seen.size,6)
  layer.dispose()
})
test('Repainting a marsh replaces the wet soil mask on the same texture',()=>{
  const w=map(),f=groundField(),n=resolution
  for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)w.cells[x+','+z]=6
  f.update(w)
  const soil=soilMap(f.fields,n),k=(n+1)*n/2+n/2
  soil.refresh()
  assert.equal(soil.map.image.data[k*4],255)
  const [red,green]=f.dryColors.slice(k*3,k*3+2)
  assert(green>red)
  const v=soil.map.version
  w.cells['0,0']=0
  f.update(w,[[0,0]])
  soil.refresh()
  assert(soil.map.version>v)
  // Neighbors still contribute some wet soil, just as in a fresh rebuild.
  const rebuilt=groundField()
  rebuilt.update(w)
  assert.equal(soil.map.image.data[k*4],rebuilt.marsh[k])
  assert(soil.map.image.data[k*4]>0&&soil.map.image.data[k*4]<128)
})

import {inside} from './dist/outlines.js'
import {regionGesture} from './dist/gesture.js'
for(const type of ['Castle','Fort']){
  test(type+' respects a drawn notch, roads, saved walls, and rerolls inside the same lasso',()=>{
    const w=map()
    w.paths=[road(0)]
    const network=roadNetwork(w.paths)
    const land={network,elevation:flat,onRiver:clear,previewSite:site=>{
      const plan=layout({...w,villages:[site]})
      if(enoughLots(plan,site))return plan
    }}
    const outline=[[-.85,-.65],[.85,-.65],[.85,.24],[.23,.24],[.23,.65],[-.85,.65]]
    const samples=[...outline,outline[0]].map(p=>p.map(n=>n*140))
    const item=regionGesture(samples,type,p=>p.map(n=>n/140),true)
    const {site,plan}=proposeTown(w,land,item[3],type,false)
    assert(site[3]&&plan.gates.length===2&&plan.walls.length>20)
    assert.equal(plan.lots[0].role,type==='Castle'?'keep':'hall')
    assert(plan.lots.length>=4&&plan.fields.length===0)
    for(const lot of plan.lots)for(const p of lot.corners)assert(inside(p,outline)&&Math.abs(p[1])>.02)
    for(const wall of plan.walls)assert(inside(wall.p,outline)&&wall.stronghold===type)
    w.villages.push(site)
    const save=validate(JSON.parse(JSON.stringify(w)))
    assert.deepEqual(layout(save).walls,plan.walls)
    const reroll=placement(w,land,[0,0],type,false)
    assert(reroll.repeat)
    assert.deepEqual(reroll.site[5],site[5])
    assert.notDeepEqual(reroll.plan.lots,plan.lots)
    assert.throws(()=>validate({...w,villages:[[0,0,type,false,1,outline]]}))
  })
}
