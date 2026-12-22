import {snowyAt} from './climate.js'
import {groundDetail} from './ground-material.js'
import {roadWear} from './road-wear.js'
import {kit} from './optional-kit.js'
import * as T from './lib/three.module.min.js'
import {hex,key,rand,mix,clamp,noise} from './world.js'
import {catalog} from './path-models.js'
import {onBridge} from './bridges.js'

export const defaultScale=2.4
const surfaceFor=kind=>kind==='cart'||kind==='trail'?'dirt':kind
// Vary the length and orientation without moving intersections or edges. Always use the bridge-clipped
// polylines. A shared cross section at every seam prevents holes on bends.
export function tilesAlong(road,world,height,wet,bridges,limit=18000,scale=defaultScale){
  const {samples,width,kind='dirt'}=road,source=surfaceFor(kind)
  if(!catalog[source]||samples.length<2)return []
  const line=[{...samples[0],s:0}]
  let length=0
  for(const p of samples.slice(1)){
    const prev=line.at(-1),d=Math.hypot(prev.x-p.x,prev.z-p.z)
    if(d<1e-6)continue
    length+=d
    line.push({x:p.x,z:p.z,s:length})
  }
  if(length<width*.35)return []
  const pitch=width*catalog[source].aspect*clamp(scale,1,4)
  const seed=rand(Math.round(line[0].x*911),Math.round(line[0].z*911),world.seed??17)*1e8|0
  function at(s){
    let l=0,r=line.length-1
    while(r>l+1){
      const i=(l+r)>>1
      if(line[i].s<s)l=i
      else r=i
    }
    const a=line[l],b=line[r],t=clamp((s-a.s)/(b.s-a.s))
    return [mix(a.x,b.x,t),mix(a.z,b.z,t)]
  }
  function section(s){
    const [x,z]=at(s),[a,b]=at(s-width*.42),[c,d]=at(s+width*.42)
    // Vary both shoulders together without moving the saved route. The
    // footprint stays inside the graded bed and remains shared at seams.
    const weather=noise(x*4.2,z*4.2,(world.seed??17)+122)-.5
    const verge=kind==='trail'?.27:source==='dirt'?.20:kind==='gravel'?.13:.045
    const scale=width*.52*(1+verge*weather)/Math.max(1e-6,Math.hypot(d-b,c-a))
    const u=(d-b)*scale,v=(a-c)*scale
    const h=height(x,z),left=height(x-u,z-v),right=height(x+u,z+v)
    if(!Number.isFinite(h+left+right)||Math.min(h,left,right)<.06||wet(x,z)||wet(x-u,z-v)||wet(x+u,z+v))return
    return {x,z,u,v,h,left,right}
  }
  const tiles=[]
  let start=section(0),s=0
  for(let i=0;s<length-1e-7&&i<limit;i++){
    let step=pitch*(.79+.42*rand(i,seed,31))
    if(length-s<step+pitch*.48)step=length-s
    let mid,end
    // Use shorter pieces on hairpins, banks and sharp changes of grade.
    for(let split=0;split<=4;split++){
      end=section(s+step)
      mid=section(s+step*.5)
      if(split===4||step<width*.7||start&&mid&&end&&
        start.u*end.u+start.v*end.v>width*width*.185&&
        Math.hypot(mid.x-(start.x+end.x)*.5,mid.z-(start.z+end.z)*.5)<width*.085&&
        Math.abs(mid.h-(start.h+end.h)*.5)<.005)break
      if(!start&&!mid&&!end)break
      step*=.5
    }
    if(start&&mid&&end&&start.u*end.u+start.v*end.v>0&&
      Math.hypot(end.x-start.x,end.z-start.z)>step*.66&&!onBridge(bridges,mid.x,mid.z)){
      const cold=kind==='stone'&&snowyAt(world,mid.x,mid.h,mid.z,world.cells[key(...hex(mid.x,mid.z))])
      tiles.push({start,mid,end,width,kind:cold?'snow':kind,variation:rand(i,seed,84)})
    }
    s+=step
    start=end
  }
  return tiles
}

// Clip a strip out of the larger mesh so no enlarged stone projects
// beyond the original verge. Only run once per model, not per instance.
export function cropSurface(tile,scale){
  if(tile.kind==='dirt'||scale<=1)return tile
  const {xyz,tri}=tile,vertices=[],faces=[],index=new Map()
  const left=.5-.5/scale,right=1-left
  function clip(poly,bound,side){
    const result=[]
    for(let i=0;i<poly.length;i++){
      const a=poly.at(i-1),b=poly[i],u=(a[0]-bound)*side,v=(b[0]-bound)*side
      if((u<0)!==(v<0)){
        const t=u/(u-v)
        result.push([bound,mix(a[1],b[1],t),mix(a[2],b[2],t)])
      }
      if(v>=0)result.push(b)
    }
    return result
  }
  function vertex([x,y,z]){
    const point=[clamp((x-left)*scale),y,z].map(n=>Math.round(65535*n))
    const key=point.join(',')
    if(!index.has(key)){
      index.set(key,vertices.length/3)
      vertices.push(...point)
    }
    return index.get(key)
  }
  for(let i=0;i<tri.length;i+=3){
    const poly=[]
    for(let j=0;j<3;j++){
      const k=tri[i+j]*3
      poly.push([xyz[k]/65535,xyz[k+1]/65535,xyz[k+2]/65535])
    }
    const slice=clip(clip(poly,left,1),right,-1)
    if(slice.length<3)continue
    const ids=slice.map(vertex)
    for(let k=2;k<ids.length;k++)if(new Set([ids[0],ids[k-1],ids[k]]).size===3)
      faces.push(ids[0],ids[k-1],ids[k])
  }
  if(!faces.length)return tile
  return {...tile,xyz:new Uint16Array(vertices),tri:new Uint16Array(faces)}
}

const tones={stone:[0x81796e,0xcac0ac],snow:[0x9096a0,0xf5f9ff],gravel:[0xa09481,0xbfb298],
  dirt:[0xc38850,0xc38850],cart:[0xe1b97a,0xe1b97a],trail:[0xc18a53,0xc18a53]}
// Each instance carries left, center and right ground heights at the start,
// middle and end. Bend the source mesh with the road and keep its own relief.
function batch(tile,entries){
  const geo=new T.InstancedBufferGeometry()
  const {xyz,tri}=tile,{kind}=entries[0],soil=tile.kind==='dirt'
  const colors=new Float32Array(xyz.length),[lo,hi]=tones[kind].map(v=>new T.Color(v))
  const tone=new T.Color()
  for(let i=0;i<xyz.length;i+=3){
    const t=kind==='gravel'?.66:xyz[i+1]/65535
    tone.copy(lo).lerp(hi,.14+.86*t).multiplyScalar(soil||kind==='gravel'?1:.94+.12*rand(xyz[i]>>13,xyz[i+2]>>13,85)).toArray(colors,i)
  }
  geo.setIndex(new T.BufferAttribute(tri,1))
  geo.setAttribute('position',new T.BufferAttribute(xyz,3,true))
  geo.setAttribute('color',new T.BufferAttribute(colors,3))
  const fields=['start','mid','end']
  for(const name of fields){
    const pos=new Float32Array(entries.length*4),grades=new Float32Array(entries.length*3)
    entries.forEach((e,i)=>{
      const {x,z,u,v,h,left,right}=e[name]
      pos.set([x,z,u,v],4*i);grades.set([left,h,right],3*i)
    })
    geo.setAttribute(name+'Pose',new T.InstancedBufferAttribute(pos,4))
    geo.setAttribute(name+'Grade',new T.InstancedBufferAttribute(grades,3))
  }
  geo.setAttribute('variation',new T.InstancedBufferAttribute(Float32Array.from(entries,e=>e.variation),1))
  geo.instanceCount=entries.length
  const material=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide,specular:0,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  material.customProgramCacheKey=()=>kind
  material.onBeforeCompile=s=>{
    s.vertexShader=`
      attribute float variation;
      varying vec3 pavement;
      attribute vec4 startPose, midPose, endPose;
      attribute vec3 startGrade, midGrade, endGrade;
      vec3 sectionPoint(vec4 pose, vec3 grade, float t){
        vec2 pos=pose.xy+pose.zw*t;
        float y=mix(grade.y,t<0.?grade.x:grade.z,abs(t));
        return vec3(pos.x,y,pos.y);
      }
    `+s.vertexShader.replace('#include <begin_vertex>',`
      float lateral=(position.x*2.-1.)*(variation<.5?-1.:1.);
      float along=(position.z*2.-1.)*(fract(variation*4.)<.5?-1.:1.);
      float interior=(1.-lateral*lateral)*(1.-along*along);
      lateral+=interior*(variation-.5)*.36;
      along+=interior*(fract(variation*17.)-.5)*.27;
      vec3 a=sectionPoint(startPose,startGrade,lateral);
      vec3 b=sectionPoint(midPose,midGrade,lateral);
      vec3 c=sectionPoint(endPose,endGrade,lateral);

      vec3 transformed=mix(b,along<0.?a:c,abs(along));
      float lift=position.y*${soil?'.009':kind==='gravel'?'.006':(catalog[tile.kind].relief*1.6).toFixed(3)};
      transformed.y+=.0015+length(midPose.zw)*lift;
      ${kind==='gravel'?'transformed.y+=.0005;':''}
      pavement=vec3(transformed.xz,lateral);
    `)
    s.uniforms.surfaceDetail={value:groundDetail()}
    s.fragmentShader='varying vec3 pavement; uniform sampler2D surfaceDetail;\n'+
      s.fragmentShader.replace('#include <color_fragment>',roadWear(kind))
  }
  const mesh=new T.Mesh(geo,material)
  mesh.receiveShadow=true
  mesh.name='Paving '+kind
  mesh.userData.source=tile.source
  const box=new T.Box3()
  for(const {mid} of entries)box.expandByPoint(new T.Vector3(mid.x,mid.h,mid.z))
  geo.boundingSphere=box.expandByScalar(.55).getBoundingSphere(new T.Sphere())
  return mesh
}

// Reuse each cropped mesh until the user changes the paving size.
// With no local pack, bend a small generated grid over the same three
// cross sections. All six materials still use the world-space wear shader.
const ribbons=new Map()
function ribbon(kind){
  if(ribbons.has(kind))return ribbons.get(kind)
  const xyz=[],tri=[]
  for(let row=0;row<=4;row++)for(let col=0;col<=4;col++){
    const k=row*5+col
    xyz.push(Math.round(65535*col/4),32768,Math.round(65535*row/4))
    if(row&&col)tri.push(k-6,k-1,k-5,k-1,k,k-5)
  }
  const tile={kind,xyz:Uint16Array.from(xyz),tri:Uint16Array.from(tri)}
  ribbons.set(kind,tile)
  return tile
}
const crops=new WeakMap()
function preparedModel(kind,scale){
  const raw=kit[surfaceFor(kind)]
  if(!raw)return ribbon(surfaceFor(kind))
  const cached=crops.get(raw)
  if(cached?.scale===scale)return cached.tile
  const tile=cropSurface(raw,scale)
  crops.set(raw,{tile,scale})
  return tile
}

export function paving(scene,net,world,height,wet,bridges,scale=defaultScale){
  const bins=new Map(),group=new T.Group()
  group.name='Road surfaces'
  let available=18000
  for(const road of net.strokes){
    if(!available)break
    for(const tile of tilesAlong(road,world,height,wet,bridges,available,scale)){
      const {mid,kind}=tile
      const k=[kind,Math.floor(mid.x/3),Math.floor(mid.z/3)].join('/')
      if(!bins.has(k))bins.set(k,[])
      bins.get(k).push(tile)
      available--
    }
  }
  for(const entries of bins.values()){
    const {kind}=entries[0]
    const mesh=batch(preparedModel(kind,scale),entries)
    mesh.userData.width=Math.max(...entries.map(e=>e.width))
    group.add(mesh)
  }
  scene.add(group)
  function update(camera,h){
    const pixels=h*.5*camera.projectionMatrix.elements[5]
    for(const mesh of group.children){
      const sphere=mesh.geometry.boundingSphere
      const distance=Math.max(.01,camera.position.distanceTo(sphere.center)-sphere.radius)
      mesh.visible=mesh.userData.width*pixels/distance>1.65
    }
  }
  function dispose(){
    scene.remove(group)
    for(const mesh of group.children){mesh.geometry.dispose();mesh.material.dispose()}
  }
  return {dispose,update,group}
}
