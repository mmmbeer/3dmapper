import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshLambertMaterial,PerspectiveCamera,PlaneGeometry,ShaderLib,Vector2,Vector3} from './dist/lib/three.module.min.js'
import {brush,generate,grids,gridCount,inGrid,key,setGrid,validate} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'
import {groundChange} from './dist/history-change.js'
import {outputSize,sizeError,exportView} from './dist/export-view.js'
import {hexLines} from './dist/print-scale.js'
import {groundField} from './dist/mesh-generation.js'
import {resolution as n} from './dist/heightfield.js'

import {framing} from './dist/regional-map.js'
import {printOcean,hexShader} from './dist/print-ocean.js'

test('Grid presets bound painting, shelf and file loads, preserving the standard grid',()=>{
  assert.equal(gridCount('standard'),1415)
  assert.deepEqual(generate(2,'island','standard'),generate(2,'island'))
  for(const gridSize of Object.keys(grids)){
    const w=generate(79,'blank',gridSize)
    const cells=brush(0,0,50,w)
    assert.equal(cells.length,gridCount(gridSize))
    assert(cells.length<=1415)
    const widths=cells.map(([q,r])=>brush(q,r,1,w).length-1)
    for(const [i,[q,r]] of cells.entries())if(widths[i]<6){
      const k=key(q,r)
      paintCell(w,k,editCell(w,k,3,false,'Land'))
    }
    validate(w)
    for(const kind of ['island','archipelago']){
      const sample=generate(135,kind,gridSize)
      assert.deepEqual(validate(JSON.parse(JSON.stringify(sample))),sample)
    }
  }
  const w=generate(78,'blank','pocket')
  assert(editCell(w,'8,0',3,false,'Land').reason)
  assert.throws(()=>validate({...w,cells:{'8,0':3}}))
  for(const gridSize of ['huge','__proto__',null,[]])assert.throws(()=>validate({...w,gridSize}))
})

test('Shrinking is non-destructive and expanding unlocks real brush locations',()=>{
  const w=generate(3,'blank')
  w.cells['10,0']=3
  const original=structuredClone(w)
  assert(!setGrid(w,'pocket'))
  assert.deepEqual(w,original)
  assert(setGrid(w,'medium'))
  assert.equal(groundChange(original,w).layer,'world')
  assert(!inGrid(w,16,0))
  assert(setGrid(w,'standard'))
  assert(inGrid(w,16,0))
  assert.equal(w.cells['10,0'],3)
  for(const item of [{paths:[{points:[[9,0]]}]},{villages:[[9,0]]},{labels:[{x:9,z:0}]},{rural:[[9,0,'Farm']]},{moves:{'w:1':[9,0]}}]){
    assert(!setGrid({...generate(3,'blank'),...item},'pocket'))
  }
})

test('Export sizes are bounded before allocating a canvas',()=>{
  for(const [w,h] of [[1,1],[2000,800],[99999,99999],[8000,300],[375,840]]){
    for(const mode of [true,false])assert.equal(sizeError(...outputSize(w,h,mode)),'')
  }
  assert.equal(sizeError(4096,2400),'')
  for(const [w,h] of [[0,480],[NaN,2000],[1920,480.5],[4200,3200],[4096,4096],[3600,256]])assert(sizeError(w,h))
})

test('Export framing includes distant shores at any bearing, protects the editor camera and handles empty maps',()=>{
  const world=generate(15,'blank')
  Object.assign(world.cells,{'15,0':3,'-14,0':0,'0,17':3,'1,-18':0})
  const field=groundField()
  field.update(world)
  const land={cartography:()=>({fields:field.fields,n})}
  const cam=new PerspectiveCamera(32,1.5,.2,350)
  cam.setViewOffset(1200,800,-100,-14,1200,800)
  cam.position.set(15,7,24)
  cam.lookAt(1,0,-2)
  cam.updateMatrixWorld()
  const before=cam.toJSON()
  const current=exportView({cam,land},world,{width:1200,height:800})
  assert.deepEqual(current.cam.projectionMatrix,cam.projectionMatrix)
  for(const northUp of [false,true])for(const topDown of [false,true])for(const [width,height] of [[2500,800],[800,2500],[1600,1600]]){
    const result=exportView({cam,land},world,{width,height,topDown,northUp,fit:true})
    if(topDown)assert(result.cam.getWorldDirection(new Vector3()).y<-.999999)
    const p=new Vector3()
    field.base.forEach((h,k)=>{
      if(h<=0)return
      for(const y of [0,h]){
        p.set(k%(n+1)*64/n-32,y,Math.floor(k/(n+1))*64/n-32).project(result.cam)
        assert(Math.abs(p.x)<.9&&Math.abs(p.y)<.9&&Math.abs(p.z)<1)
      }
    })
  }
  assert.deepEqual(cam.toJSON(),before)
  field.base.fill(0)
  const empty=exportView({cam,land},world,{width:960,height:540,topDown:true,fit:true})
  assert(empty.cam.position.toArray().every(Number.isFinite))
})

test('North up preserves focus, distance and pitch. Top down alone preserves bearing',()=>{
  const target=new Vector3(-7,0,13)
  for(const yaw of [-2.38,.73,1.92]){
    const cam=new PerspectiveCamera(32,1.5,.2,350)
    cam.position.set(31*Math.sin(yaw),18,31*Math.cos(yaw)).add(target)
    cam.setViewOffset(1200,800,-100,-14,1200,800)
    cam.lookAt(target)
    cam.updateMatrixWorld()
    const before=cam.toJSON(),focus=target.clone().project(cam)
    for(const topDown of [true,false])for(const northUp of [true,false]){
      const shot=exportView({cam},{},{width:1200,height:800,northUp,topDown})
      const projected=target.clone().project(shot.cam)
      assert(Math.abs(framing(shot).north-(northUp?0:yaw))<1e-8)
      assert(projected.distanceTo(focus)<1e-8)
      assert(Math.abs(shot.cam.position.distanceTo(target)-Math.hypot(31,18))<1e-8)
      assert(Math.abs(shot.cam.position.y-(topDown?Math.hypot(31,18):18))<1e-8)
    }
    assert.deepEqual(cam.toJSON(),before)
  }
})

test('Grid crosses all four frame edges beyond the terrain with no duplicate strokes',()=>{
  for(const [w,h,yaw,tilt,d,topDown] of [[2048,512,.61,.65,85,true],[512,2048,-1.18,.6,125,false],[1600,900,2.12,.35,75,false]]){
    const cam=new PerspectiveCamera(32,w/h,.2,350)
    cam.setViewOffset(w,h,-65,-14,w,h)
    const target=new Vector3(23,0,-26)
    cam.position.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt)).multiplyScalar(d).add(target)
    cam.lookAt(target)
    const shot=exportView({cam},generate(2,'blank','pocket'),{width:w,height:h,topDown})
    const {width,height,project}=framing(shot)
    const edges=[0,0,0,0],seen=new Set()
    for(const {x,z,depth} of shot.corners){
      const p=project(x,z)
      assert(depth<shot.cam.far)
      assert(Math.min(Math.abs(p.x),Math.abs(p.x-width))<1e-6)
      assert(Math.min(Math.abs(p.y),Math.abs(p.y-height))<1e-6)
    }
    for(const [x,y,u,v] of hexLines(project,width,height,shot.corners)){
      const key=[[x,y],[u,v]].map(pair=>pair.map(a=>Math.round(a*1e5)).join(',')).sort().join('/')
      assert(!seen.has(key))
      seen.add(key)
      for(const [index,k] of [x*u,(width-x)*(width-u),y*v,(height-y)*(height-v)].entries())if(k<0)edges[index]++
    }
    assert(edges.every(e=>e>2),edges.join(','))
  }
})

test('3D print water reaches far corners, shares the terrain grid and restores the editor',()=>{
  const material=new MeshLambertMaterial(),ocean=new Mesh(new PlaneGeometry(600,600),material)
  ocean.position.y=-.02
  const grid={value:0},limit={value:new Vector2(5,7)},begin=printOcean(ocean,grid,limit)
  for(const show of [true,false]){
    const restore=begin([{x:-830,z:31},{x:140,z:902}],show)
    const shader={...ShaderLib.phong,uniforms:{}}
    ocean.material.onBeforeCompile(shader)
    assert.equal(shader.uniforms.grid,grid)
    assert.equal(grid.value,Number(show))
    assert(shader.fragmentShader.includes(hexShader))
    assert(shader.vertexShader.includes('modelMatrix*vec4(position'))
    assert(limit.value.x>902&&limit.value.y>902)
    assert(300*ocean.scale.x>902)
    assert.equal(ocean.position.y,0)
    restore()
    assert.equal(grid.value,0)
    assert.deepEqual(limit.value.toArray(),[5,7])
    assert.equal(ocean.material,material)
    assert.equal(ocean.position.y,-.02)
    assert.equal(ocean.scale.x,1)
  }
})
