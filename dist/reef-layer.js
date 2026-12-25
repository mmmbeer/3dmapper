import {bedScenery,seafloorSites,naturalForests} from './bed-scenery.js'
import {skyTint} from './sunlight.js'
import * as T from './lib/three.module.min.js'
import {instanceBatch} from './instances.js'
import {center,localSeed} from './world.js'
import {hasReef,reefColonies} from './reef-sites.js'
import {corals} from './optional-corals.js'

// Share one indexed mesh per scan across the map. The source specimens
// are dry skeletons. Grade living colors from shaded roots to pale tips.
// Keep all five silhouettes inside the same unit footprint and height as scans.
function colony(kind){
  const shape=new T.SphereGeometry(1,24,10)
  const pos=shape.attributes.position,colors=[]
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),h=(pos.getY(i)+1)*.5
    const lobe=.5+.5*Math.cos((6+kind)*Math.atan2(z,x)+kind)
    const r=.5*(kind===4?1:.75+.25*lobe)
    const y=kind<3?h*(1-(1-lobe)*Math.min(1,Math.hypot(x,z)*3)*.56)
      :kind===3?h*.48+Math.hypot(x,z)*(.36+.16*lobe):h
    pos.setXYZ(i,x*r,y,z*r)
    colors.push(.29+.9*y,.42+.73*y,.54+.66*y)
  }
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  shape.computeVertexNormals()
  return shape
}

function geometry({count,data},kind){
  if(!data)return colony(kind)
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
  const xyz=new Float32Array(count*3),colors=new Float32Array(count*3)
  const view=new DataView(bytes.buffer,xyz.length)
  const index=new Uint16Array(view.byteLength/2)
  for(let i=0;i<index.length;i++)index[i]=view.getUint16(2*i,true)
  for(let i=0;i<xyz.length;i+=3){
    const h=bytes[i+1]/255
    xyz[i]=bytes[i]/255-.5
    xyz[i+1]=h
    xyz[i+2]=bytes[i+2]/255-.5
    colors[i]=.29+.9*h
    colors[i+1]=.42+.73*h
    colors[i+2]=.54+.66*h
  }
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.BufferAttribute(xyz,3))
  shape.setAttribute('color',new T.BufferAttribute(colors,3))
  shape.setIndex(new T.BufferAttribute(index,1))
  shape.computeVertexNormals()
  return shape
}
const palettes=[
  [0xff7861,0xffac65,0xe46284,0xffba90,0xc18bd1],
  [0xd977aa,0xf7927e,0xffbd83,0xae8de0,0xff856a],
  [0xffc469,0xf58859,0xff9982,0xe76c64,0xffdfa0]
]
const stone=[0x437e80,0x427477,0x57968b,0x628e88,0x446b75]
const material=new T.MeshPhongMaterial({flatShading:true,side:T.DoubleSide,specular:0,vertexColors:true})
material.onBeforeCompile=s=>{
  s.vertexShader='varying float submersion;\n'+s.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    submersion=-(instanceMatrix*vec4(position,1.)).y;
  `)
  s.uniforms.skyTint=skyTint
  s.fragmentShader='uniform vec3 skyTint; varying float submersion;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
    float haze=clamp(.095+submersion*.98,.1,.72);
    outgoingLight=mix(outgoingLight,skyTint*vec3(.012,.37,.44),haze);
    #include <opaque_fragment>
  `)
}
const rock=new T.DodecahedronGeometry(1)
const rockMaterial=new T.MeshPhongMaterial({flatShading:true,specular:0})
let shapes

// A reef samples its own hex, the radius of a coral head and the
// enclosing terrain triangle. Include that margin for neighboring land.
function habitatFootprint(cells,n){
  const used=new Uint8Array((n+1)**2)
  for(const k of cells){
    const [x,z]=center(...k.split(',').map(Number))
    const col=(x+32)*n/64,row=(z+32)*n/64,r=Math.ceil(1.5*n/64)+1
    const lo=Math.max(0,Math.floor(col-r)),hi=Math.min(n,Math.ceil(col+r))
    for(let j=Math.max(0,Math.floor(row-r));j<=Math.min(n,row+r);j++)
      used.fill(1,j*(n+1)+lo,j*(n+1)+hi+1)
  }
  return used
}

export function reefLayer(scene,depth,distance,n){
  const flora=bedScenery(scene)
  const group=new T.Group()
  group.name='Submerged reefs'
  scene.add(group)
  let habitat,footprint,previous
  function refresh(w,blocked,ports=[],indices,models){
    const reefs=Object.keys(w.cells).filter(k=>hasReef(w,k))
    const bed=Object.keys(w.features??{}).filter(k=>w.features[k].bed)
    const forests=naturalForests(w),stands=Object.keys(forests)
    const signature=JSON.stringify([w.seed,w.hexMiles,w.sceneryPercent,ports,!!models?.reeds,
      stands.map(k=>[k,localSeed(w,k),forests[k].bed.kelp[0]]),
      reefs.map(k=>[k,localSeed(w,k)]),bed.map(k=>[k,localSeed(w,k),w.features[k]])])
    // The caller supplies indices only for unchanged water and routes.
    if(indices&&signature===previous&&footprint&&!indices.some(i=>footprint[i]))return
    if(n&&signature!==previous)footprint=habitatFootprint([...reefs,...bed,...stands],n)
    previous=signature
    for(const mesh of group.children)mesh.dispose()
    group.clear()
    const batch=instanceBatch()
    function occupied(x,z,radius){
      return blocked(x,z)||ports.some(p=>[p.boat,p.base].some(t=>t&&Math.hypot(x-t[0],z-t[1])<radius+.19))
    }
    const floor=seafloorSites(w,depth,occupied,forests)
    flora.refresh(floor,models)
    habitat={depth,distance,occupied,colonies:new Map(),floor}
    for(const k of reefs){
      const objects=floor.get(k)
      const clear=objects?(x,z,r)=>occupied(x,z,r)||objects.some(p=>(x-p.x)**2+(z-p.z)**2<(r+p.radius)**2):occupied
      const sites=reefColonies(w,k,depth,clear,distance)
      if(sites.length)habitat.colonies.set(k,sites)
      for(const c of sites){
        const {x,z,bed,radius:r,shape,height,rise,angle,shade,palette}=c
        const top=rise-bed
        // Overlapping limestone footings bridge gaps on sloping beds.
        batch.place('rock',stone[shade],x,-bed,z,r*1.45,rise+.012,r*1.19,angle)
        batch.place(shape,palettes[palette][shade],x,top-.012,z,2*r,height+.012,2*r,angle)
      }
    }
    for(const [id,{matrices,colors,count}] of batch.parts){
      shapes??=corals.map(geometry)
      const base=id==='rock'
      const mesh=new T.InstancedMesh(base?rock:shapes[id],base?rockMaterial:material,0)
      mesh.name=base?'Reef limestone':corals[id].name
      mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices.subarray(0,count*16),16)
      mesh.instanceColor=new T.InstancedBufferAttribute(colors.subarray(0,count*3),3)
      mesh.count=count
      mesh.receiveShadow=true
      group.add(mesh)
    }
  }
  return {refresh,update:flora.update,get habitat(){return habitat}}
}
