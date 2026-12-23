import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from './dist/lib/three.module.min.js'
import {defaults} from './dist/atmosphere-settings.js'
import {drawActivity} from './dist/atmosphere.js'
import {stream} from './dist/atmosphere-mesh.js'
import {gust} from './dist/atmosphere-wind.js'

const site={p:[0,0],y:.4,seed:0,pixels:180}
const slope=(x,z)=>.4+x*.24-z*.15

test('Sand and snow have irregular passes, gentle fades and no jumps even after hours',()=>{
  for(const kind of ['snow','sand']){
    const s={...site,kind,seed:.195}
    const starts=[],gaps=[]
    let previous=0,ended,peak=0
    const grains=new Map()
    for(let frame=0;frame<24*180;frame++){
      const t=36000+frame/24
      let max=0
      gust({elevation:slope,speck(x,y,z,r,color,alpha){
        assert(y>slope(x,z)+r)
        assert(alpha<.8&&alpha>0)
        const last=grains.get(r)
        if(last?.frame===frame-1){
          assert(x>last.x)
          assert(Math.hypot(x-last.x,y-last.y,z-last.z)<.02)
          assert(Math.abs(alpha-last.alpha)<.034)
        }
        grains.set(r,{x,y,z,alpha,frame})
        max=Math.max(max,alpha)
      }},s,t,defaults,2)
      if(max&&!previous){
        starts.push(frame)
        if(ended)gaps.push(frame-ended)
      }
      if(!max&&previous)ended=frame
      peak=Math.max(max,peak)
      assert(Math.abs(max-previous)<.034)
      previous=max
    }
    assert(peak>.3&&starts.length>=8)
    assert(Math.min(...gaps)>24)
    assert(Math.max(...gaps)-Math.min(...gaps)>24*2)
  }
})

test('Wind speckles stay compact and soft at steep and shallow camera angles',()=>{
  const g=stream('wind'),cam=g.camera=new PerspectiveCamera(32,1,.2,350)
  const {attributes:{position,color},drawRange}=g.mesh.geometry
  const screen=i=>new Vector3().fromBufferAttribute(position,i).project(cam)
  for(const kind of ['sand','snow'])for(const eye of [[0,10,.05],[9,2,4],[2,7,-5]]){
    cam.position.set(...eye)
    cam.lookAt(0,0,0)
    cam.updateMatrixWorld()
    const active=[{...site,kind}]
    drawActivity(g,active,4,defaults,false)
    assert.equal(drawRange.count,18*18)
    for(let i=0;i<drawRange.count;i+=18){
      const center=screen(i),radii=[]
      assert(color.getW(i)<.8&&color.getW(i)>.1)
      for(let j=i;j<i+18;j+=3){
        assert(color.getW(j+1)<.1*color.getW(j))
        radii.push(screen(j+1).distanceTo(center))
      }
      assert(Math.min(...radii)>0)
      assert(Math.max(...radii)<1.01*Math.min(...radii))
    }
    for(const opt of [{wind:1},{activity:0},{weather:false}]){
      drawActivity(g,active,4,{...defaults,...opt},false)
      assert(!g.mesh.visible)
    }
  }
})

test('Sand skims the surface while snow lifts, and stronger wind travels farther',()=>{
  function measure(kind,wind,t){
    const grains=[]
    gust({speck(x,y,z){grains.push({x,y,z})}},{...site,kind},t,{...defaults,wind},2)
    return grains
  }
  const snow=measure('snow',0,4),sand=measure('sand',0,4)
  assert(snow.length&&snow.every(({y},i)=>y>sand[i].y))
  assert(sand.every(({y})=>y<site.y+.14))
  function speed(wind){
    const a=measure('sand',wind,4)[0],b=measure('sand',wind,4.1)[0]
    return Math.hypot(b.x-a.x,b.z-a.z)/.1
  }
  assert(speed(3)>speed(2)&&speed(3)<.22)
})
