import * as T from './lib/three.module.min.js'
import {sampleGrid} from './generation-core.js'
import {sculptBed} from './bathymetry.js'
import {clamp,noise} from './world.js'

// Displace only the rendered terrain and its shadow caster. The ocean,
// picking, hydrology and grades share the original sea-level positions.
export function seabed(mesh,fields,n){
  const {depthBelow,pond}=fields
  const position=mesh.geometry.attributes.position
  const drop=new T.BufferAttribute(new Float32Array(position.count),1)
  const sand=new T.BufferAttribute(new Float32Array(position.count),1)
  const rough=new Float32Array(position.count)
  let lastSeed
  mesh.geometry.setAttribute('floorDrop',drop)
  mesh.geometry.setAttribute('floorSand',sand)
  // Refined roadbeds use the same material with no submerged vertices.
  mesh.material.defaultAttributeValues={floorDrop:[0],floorSand:[0]}
  function displace(shader){
    shader.vertexShader='attribute float floorSand; varying float bottomSand; attribute float floorDrop;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      bottomSand=floorSand; if(position.y<=0.)transformed.y-=floorDrop;`)
  }
  mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  mesh.customDepthMaterial.onBeforeCompile=displace
  function refresh(w){
    sand.array.fill(0)
    if(w.seed!==lastSeed){
      lastSeed=w.seed
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),z=position.getZ(i)
        const bend=noise(x*.41,z*.41,w.seed+6201)-.5
        rough[i]=.115*bend+.044*(noise(x*1.75+bend,z*2.1,w.seed+6202)-.5)
      }
    }
    for(let i=0;i<position.count;i++){
      const d=depthBelow[i]
      if(d<=0||pond[i]||position.getY(i)>0){drop.array[i]=0;continue}
      // Give shallow reefs room to grow. Ease back to the flat ocean at
      // the print boundary so an oversize export has no visible step.
      const edge=32-Math.max(Math.abs(position.getX(i)),Math.abs(position.getZ(i)))
      drop.array[i]=Math.min(.88,d+(.145+rough[i])*clamp(d/.135))*clamp(edge/1.2)
    }
    sculptBed(w,n,drop.array,sand.array)
    drop.needsUpdate=sand.needsUpdate=true
  }
  const field={getY:i=>position.getY(i)>0?-position.getY(i):drop.array[i]}
  return {refresh,displace,depth:(x,z)=>sampleGrid(x,z,field,n)}
}

// Depth tint and sand ripples follow the actual bottom, including at grazing angles.
export const floorColor=`
    if(land.y<0.){
      float depth=-land.y;
      float grain=texture2D(surfaceDetail,land.xz*.68).g;
      float ripples=sin(land.z*67.+land.x*17.+3.2*sin(land.x*6.+land.z*3.));
      vec3 shelf=mix(vec3(.07,.61,.53),vec3(.006,.076,.24),smoothstep(.12,.80,depth));
      shelf=mix(shelf,vec3(.45,.60,.39)*(.91+.09*ripples),bottomSand*.87);
      float edge=1.-smoothstep(29.,32.,max(abs(land.x),abs(land.z)));
      diffuseColor.rgb=mix(diffuseColor.rgb,shelf*(.89+.22*grain),edge*.63*smoothstep(0.,.13,depth));
    }
`
