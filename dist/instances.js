import {biomeTrees} from './biome-trees.js'
import * as T from './lib/three.module.min.js'
import {sceneryShapes} from './details.js'
import {floatingRock,hover} from './floating-rocks.js'
import {bergShape} from './ice-geometry.js'
const bergs=Object.fromEntries([1,2,3,4].map(i=>['berg'+i,bergShape(i)]))
const iceMaterial=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0x81c4d2,shininess:45})
const shapes={
 floating:floatingRock(),
 ...bergs,
 ...sceneryShapes,
 millCap:new T.ConeGeometry(1,1,8),
 pine:new T.ConeGeometry(1,1,7),
 trunk:new T.CylinderGeometry(.72,1,1,6),
 rock:new T.DodecahedronGeometry(1,0),
 crag:new T.IcosahedronGeometry(1,0),
 cube:new T.BoxGeometry(),
 roof:new T.ConeGeometry(1,1,4).rotateY(Math.PI/4),
}
// The animation pass restores color but retains the static terrain depth.
// Test against the mountain without leaving last frame's bob in the buffer.
const hovering=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0,depthWrite:false})
const jewel=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide,specular:0xb9b4fc,shininess:23,emissive:0x180e2c})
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
  let recording
  function reserve(shape,count){
    let part=parts.get(shape)
    if(!part){
      part={count:0,matrices:new Float32Array(16*32),colors:new Float32Array(3*32)}
      parts.set(shape,part)
    }
    while((part.count+count)*16>part.matrices.length){
      part.matrices=grow(part.matrices)
      part.colors=grow(part.colors)
    }
    return part
  }
  // Copy only the newly written ranges. The batch itself is transferred
  // to the renderer, so keeping views into its buffers would detach them.
  function capture(generate){
    recording=new Map()
    generate()
    const chunk=recording
    recording=null
    for(const [shape,start] of chunk){
      const {matrices,colors,count}=parts.get(shape)
      chunk.set(shape,{count:count-start,matrices:matrices.slice(start*16,count*16),colors:colors.slice(start*3,count*3)})
    }
    return chunk
  }
  function append(chunk){
    for(const [shape,{matrices,colors,count}] of chunk){
      const part=reserve(shape,count)
      part.matrices.set(matrices,part.count*16)
      part.colors.set(colors,part.count*3)
      part.count+=count
    }
  }
  function place(shape,tint,x,y,z,sx,sy,sz,angle=0,tilt=0,rise=0){
    dummy.position.set(x,y,z)
    dummy.rotation.set(0,angle,tilt,'YXZ')
    dummy.scale.set(sx,sy,sz)
    dummy.updateMatrix()
    // Transfer bank elevation differences to the deck along local Z.
    dummy.matrix.elements[9]+=rise
    const part=reserve(shape,1)
    if(recording&&!recording.has(shape))recording.set(shape,part.count)
    dummy.matrix.toArray(part.matrices,part.count*16)
    color.set(tint).toArray(part.colors,part.count*3)
    part.count++
  }
  return {place,parts,capture,append}
}

// The worker transfers these buffers. Bind the active ranges directly.
export function attachInstances(group,models,parts,ice){
  let floating
  for(const [name,{count,matrices,colors}] of parts){
    if(ice&&bergs[name]){
      ice.attach(group,bergs[name],{count,matrices})
      continue
    }
    const model=models?.[name]??biomeTrees[name]
    const gem=name.startsWith('crystal'),cave=name.startsWith('cave')
    const geometry=model??shapes[name]??(gem?shapes.pine:cave?shapes.crag:null)
    const surface=name==='floating'?hovering:bergs[name]?iceMaterial:gem&&model?jewel:model?detailed:material
    const mesh=new T.InstancedMesh(geometry,surface,0)
    if(gem||cave||name==='floating')mesh.name=gem?'crystals':cave?'cave':'floating'
    mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices.subarray(0,count*16),16)
    mesh.instanceColor=new T.InstancedBufferAttribute(colors.subarray(0,count*3),3)
    mesh.count=count
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
    if(name==='floating')floating=hover(mesh)
  }
  return floating
}
