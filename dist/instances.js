import * as T from './lib/three.module.min.js'
import {sceneryShapes} from './details.js'
const shapes={
 ...sceneryShapes,
 millCap:new T.ConeGeometry(1,1,8),
 pine:new T.ConeGeometry(1,1,7),
 trunk:new T.CylinderGeometry(.72,1,1,6),
 rock:new T.DodecahedronGeometry(1,0),
 crag:new T.IcosahedronGeometry(1,0),
 cube:new T.BoxGeometry(),
 roof:new T.ConeGeometry(1,1,4).rotateY(Math.PI/4),
}
const material=new T.MeshPhongMaterial({flatShading:true,specular:0x000000,side:T.DoubleSide})
const detailed=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0x000000,side:T.DoubleSide})

// Collect directly into packed instance buffers. Only the final meshes
// survive the pass. Avoid cloning a Matrix4 and Color for every tree.
export function instanceBatch(){
  const parts=new Map(),dummy=new T.Object3D(),color=new T.Color()
  function grow(array){
    const next=new Float32Array(array.length*2)
    next.set(array)
    return next
  }
  function place(shape,tint,x,y,z,sx,sy,sz,angle=0,tilt=0,rise=0){
    dummy.position.set(x,y,z)
    dummy.rotation.set(0,angle,tilt,'YXZ')
    dummy.scale.set(sx,sy,sz)
    dummy.updateMatrix()
    // Transfer bank elevation differences to the deck along local Z.
    dummy.matrix.elements[9]+=rise
    let part=parts.get(shape)
    if(!part){
      part={count:0,matrices:new Float32Array(16*32),colors:new Float32Array(3*32)}
      parts.set(shape,part)
    }
    if(part.count*16===part.matrices.length){
      part.matrices=grow(part.matrices)
      part.colors=grow(part.colors)
    }
    dummy.matrix.toArray(part.matrices,part.count*16)
    color.set(tint).toArray(part.colors,part.count*3)
    part.count++
  }
  return {place,parts}
}

// The worker transfers these buffers. Bind the active ranges directly.
export function attachInstances(group,models,parts){
  for(const [name,{count,matrices,colors}] of parts){
    const model=models?.[name]
    const mesh=new T.InstancedMesh(model??shapes[name],model?detailed:material,0)
    mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices.subarray(0,count*16),16)
    mesh.instanceColor=new T.InstancedBufferAttribute(colors.subarray(0,count*3),3)
    mesh.count=count
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
}
