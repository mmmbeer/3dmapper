import * as T from './lib/three.module.min.js'
import {bedPatches} from './bathymetry.js'
import {segmentAt} from './segments.js'
import {landscapeScale} from './scale.js'
import {root,clamp,noise} from './world.js'
import {instanceBatch} from './instances.js'

// A tuft consists of curved, tapering blades. Share the same mesh for every
// holdfast and move only the upper fronds in the current.
function fronds(){
  const xyz=[],colors=[],indices=[]
  for(let j=0;j<7;j++){
    const angle=j*2.4,h=1-.07*j,c=Math.cos(angle),s=Math.sin(angle)
    for(let i=0;i<=8;i++){
      const t=i/8,y=h*t,r=t*(.15+j*.095)+.1*Math.sin(7*t+j)*t
      const width=.035+.136*Math.sin(Math.PI*t)**.67
      const n=xyz.length/3
      for(const side of [-1,1]){
        xyz.push(c*r-s*side*width,y,s*r+c*side*width)
        colors.push(.33+t*.87,.53+t*.74,.55+t*.29)
      }
      if(i)indices.push(n-2,n-1,n,n,n-1,n+1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
const shapes={kelp:fronds(),columns:new T.CylinderGeometry(.74,1,1,6).translate(0,.5,0),boulders:new T.DodecahedronGeometry(1)}
const labels={kelp:'Kelp forest',columns:'Submerged pillars',boulders:'Submerged boulders'}
const colors={kelp:[0x4eb077,0x95b842,0x5aa454,0x428c46],columns:[0x57858a,0x557582,0x63878a],boulders:[0x70999a,0x497788,0x617979]}

export function seafloorSites(w,depth,blocked){
  const placed=new Map(),scale=clamp(landscapeScale(w).size,.65,1.2)
  bedPatches(w,({name,x,z,cx,cz,roll,seed,size,segment,mask,level,k})=>{
    if(!Object.hasOwn(shapes,name))return
    const kelp=name==='kelp',columns=name==='columns'
    const count=kelp?[0,16,35,62][level]:columns?12:[0,7,15,24][level]
    const limit=Math.ceil(count*(segment===undefined?1:.19)/scale)
    const group=placed.get(k)??[],start=group.length
    let used=0
    for(let j=0;j<limit*12&&used<limit;j++){
      const a=roll(j*8+4)*6.2832,d=size*Math.sqrt(roll(j*8+5))*(columns?.73:1)
      const u=x+Math.cos(a)*d,v=z+Math.sin(a)*d
      if(segment!==undefined&&segmentAt(u-cx,v-cz)!==segment)continue
      const radius=(kelp?.045:columns?.055:.078)*(.59+roll(j*8+6))*scale*(segment===undefined?1:.8)
      const dx=Math.abs(u-cx),dz=Math.abs(v-cz)
      if(Math.max(dx,.5*(dx+root*dz))+radius>root/2)continue
      const bed=depth(u,v)
      if(bed<.09||blocked(u,v,radius))continue
      if(kelp&&j>2&&noise(u*3,v*3,seed)<.39+.35*clamp(bed-.3))continue
      if(group.some(p=>(p.x-u)**2+(p.z-v)**2<(.79*(radius+p.radius))**2))continue
      const room=bed-.044
      const height=kelp?room*(.48+roll(j*8+7)*.49):
        Math.min(room,columns?(.15+.12*level)*(.48+.7*roll(j*8+7)):radius*(.66+.82*roll(j*8+7)))
      const palette=colors[name]
      const color=palette[Math.floor(roll(j*8+8)*palette.length)]
      group.push({name,x:u,z:v,radius,bed,height,color,angle:roll(j*8+9)*6.2832})
      used+=kelp?1+2.6*clamp(bed-.35):1
    }
    // Thin after sampling so cutting out a segment leaves the other plants in place.
    if(segment===undefined&&mask!==127)for(let i=group.length-1;i>=start;i--){
      if(!(mask&(1<<segmentAt(group[i].x-cx,group[i].z-cz))))group.splice(i,1)
    }
    if(group.length)placed.set(k,group)
  })
  return placed
}

export function bedScenery(scene){
  const group=new T.Group(),time={value:0}
  group.name='Seafloor features'
  scene.add(group)
  const stone=new T.MeshPhongMaterial({flatShading:true,specular:0})
  const blade=new T.MeshPhongMaterial({side:T.DoubleSide,depthWrite:false,vertexColors:true,specular:0})
  blade.onBeforeCompile=s=>{
    s.uniforms.currentTime=time
    s.vertexShader='uniform float currentTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float phase=currentTime*1.32+dot(instanceMatrix[3].xz,vec2(3.4,1.7));
      transformed.xz+=position.y*position.y*vec2(.47*sin(phase+position.y),.27*cos(phase));`)
  }
  function refresh(sites){
    for(const mesh of group.children)mesh.dispose()
    group.clear()
    const batch=instanceBatch()
    for(const list of sites.values())for(const p of list){
      const {name,x,z,radius:r,bed,height:h,angle,color}=p
      if(name==='boulders')batch.place(name,color,x,-bed,z,r,h,.83*r,angle)
      else batch.place(name,color,x,-bed-.018,z,r,h+.018,r,angle)
    }
    for(const [key,{matrices,colors,count}] of batch.parts){
      const mesh=new T.InstancedMesh(shapes[key],key==='kelp'?blade:stone,0)
      mesh.name=labels[key]
      if(key==='kelp')mesh.layers.set(1)
      mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices.subarray(0,count*16),16)
      mesh.instanceColor=new T.InstancedBufferAttribute(colors.subarray(0,count*3),3)
      mesh.count=count
      mesh.receiveShadow=true
      group.add(mesh)
    }
  }
  return {refresh,update(t){time.value=t}}
}
