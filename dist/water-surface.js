import {sampleGrid} from './generation-core.js'
import * as T from './lib/three.module.min.js'
import {shoreline} from './shoreline.js'
import {waveExposure} from './wave-exposure.js'
import {iceLayer} from './ice-layer.js'
import {waterMaterial} from './water-shader.js'

// Share terrain positions so the water tracks coast edits, lake levels
// and new basalt. Keep wave displacement on the GPU, out of the height
// samples used for picking, navigation, settlement and river generation.
export function waterSurface(scene,terrain,depth,atlas,n,shoreRock,shoreDepth=depth,pond){
  const geometry=new T.BufferGeometry()
  const position=terrain.attributes.position
  const bed=new T.BufferAttribute(depth,1)
  const sea=new T.BufferAttribute(new Uint8Array(position.count),1)
  const shore=new T.BufferAttribute(new Int16Array(position.count*4),4,true)
  geometry.setAttribute('shore',shore)
  // The seabed uses the identical shoreline distance and rock fraction.
  terrain.setAttribute('bedCoast',shore)
  const exposure=new T.BufferAttribute(new Uint8Array(position.count*3),3,true)
  geometry.setAttribute('exposure',exposure)
  const pool=new T.BufferAttribute(new Uint8Array(position.count),1)
  geometry.setAttribute('position',position)
  geometry.setAttribute('depthBelow',bed)
  geometry.setAttribute('floorDrop',terrain.attributes.floorDrop??bed)
  geometry.setAttribute('connected',sea)
  geometry.setAttribute('pool',pool)
  const raised=new T.BufferAttribute(pond??new Uint8Array(position.count),1)
  geometry.setAttribute('raised',raised)
  geometry.setIndex(terrain.index.clone())
  geometry.boundingSphere=terrain.boundingSphere
  const mesh=new T.Mesh(geometry,waterMaterial(atlas))
  mesh.name='Ocean and lake surfaces'
  mesh.layers.set(1)
  mesh.renderOrder=-1
  mesh.visible=false
  scene.add(mesh)
  const ice=iceLayer(mesh,n)

  // Cull inland views without projecting every sample or scheduling
  // animation frames when no part of the water layer can be visible.
  const bounds=[],lakeBounds=[],matrix=new T.Matrix4(),frustum=new T.Frustum()
  const block=16,step=64/n
  function refresh(connected,lakes,fields){
    if(sea.array!==connected)refreshSea(connected,fields)
    if(lakeBounds.length||lakes?.size){
      lakeBounds.length=0
      pool.array.fill(0)
      if(lakes)for(const lake of lakes){
        const box=new T.Box3()
        for(const k of lake.cells){
          pool.array[k]=1
          box.expandByPoint(point.fromBufferAttribute(position,k))
        }
        lakeBounds.push(box.expandByScalar(step+.01))
      }
      pool.needsUpdate=true
    }
    mesh.visible=!!(bounds.length||lakeBounds.length)
  }
  const point=new T.Vector3()
  function refreshSea(connected,fields){
    if(!fields?.keep){
      shore.array=fields?.shore??shoreline(connected,shoreDepth,shoreRock,n)
      exposure.array=fields?.exposure??waveExposure(connected,n)
      shore.needsUpdate=exposure.needsUpdate=sea.needsUpdate=true
    }
    sea.array=connected
    bed.needsUpdate=raised.needsUpdate=true
    bounds.length=0
    for(let z=0;z<=n;z+=block)for(let x=0;x<=n;x+=block){
      let wet=false
      for(let j=z;!wet&&j<=n&&j<z+block;j++){
        let k=j*(n+1)+x
        for(let i=x;i<=n&&i<x+block;i++,k++){
          if(depth[k]>0){wet=true;break}
        }
      }
      if(!wet)continue
      bounds.push(new T.Box3(
        new T.Vector3((x-1)*step-32,-.02,(z-1)*step-32),
        new T.Vector3((x+block)*step-32,1.7,(z+block)*step-32)))
    }
  }
  function visible(camera){
    if(!mesh.visible)return false
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    return bounds.some(box=>frustum.intersectsBox(box))||lakeBounds.some(box=>frustum.intersectsBox(box))
  }
  const shoreDistance={getY:i=>shore.getZ(i)*2.4}
  return {
    distance:(x,z)=>sampleGrid(x,z,shoreDistance,n),
    refresh,visible,ice,
    refreshDepth(){bed.needsUpdate=true;ice.refresh()},
    hide(){mesh.visible=false},
    update(seconds){mesh.material.uniforms.seconds.value=seconds}
  }
}
