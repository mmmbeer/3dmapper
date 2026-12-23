import * as T from './lib/three.module.min.js'
import {sampleGrid} from './generation-core.js'
import {clamp} from './world.js'

// Displace only the rendered terrain and its shadow caster. The ocean,
// picking, hydrology and grades share the original sea-level positions.
export function seabed(mesh,fields,n){
  const {depthBelow,pond}=fields
  const position=mesh.geometry.attributes.position
  const drop=new T.BufferAttribute(new Float32Array(position.count),1)
  mesh.geometry.setAttribute('floorDrop',drop)
  // Refined roadbeds use the same material with no submerged vertices.
  mesh.material.defaultAttributeValues={floorDrop:[0]}
  function displace(shader){
    shader.vertexShader='attribute float floorDrop;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      if(position.y<=0.)transformed.y-=floorDrop;`)
  }
  mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  mesh.customDepthMaterial.onBeforeCompile=displace
  function refresh(){
    for(let i=0;i<position.count;i++){
      const d=depthBelow[i]
      if(d<=0||pond[i]){drop.array[i]=0;continue}
      // Give shallow reefs room to grow. Ease back to the flat ocean at
      // the print boundary so an oversize export has no visible step.
      const edge=32-Math.max(Math.abs(position.getX(i)),Math.abs(position.getZ(i)))
      drop.array[i]=Math.min(.88,d+.145*clamp(d/.135))*clamp(edge/1.2)
    }
    drop.needsUpdate=true
  }
  const field={getY:i=>position.getY(i)>0?-position.getY(i):drop.array[i]}
  return {refresh,displace,depth:(x,z)=>sampleGrid(x,z,field,n)}
}
