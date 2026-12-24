import {gradeChannels} from './river-grade.js'
import * as T from './lib/three.module.min.js'
import {carve,floodWeight} from './rivers.js'
import {noise,rand,clamp} from './world.js'
import {sampleGrid} from './generation-core.js'
import {heightfield,resolution} from './heightfield.js'
import {valleyPatch} from './valleys.js'
import {terrainCrossings} from './line-crossings.js'

const C=h=>new T.Color(h)
const fertile=C('#61ac42'),bank=C('#9ac556'),sand=C('#ffdc93'),shallows=C('#46d7cf')

// Worker-side lattice with the same rounded coordinates as PlaneGeometry.
export function lattice(heights,n){
  const stride=n+1,step=64/n
  return {
    count:heights.length,
    getX:k=>Math.fround((k%stride)*step-32),
    getZ:k=>Math.fround(Math.floor(k/stride)*step-32),
    getY:k=>heights[k],setY:(k,v)=>{heights[k]=v}
  }
}

export function groundField(){
  const count=(resolution+1)**2
  return heightfield(lattice(new Float32Array(count),resolution),
    new T.BufferAttribute(new Float32Array(count*3),3))
}

export function townGrade(site,world,natural,protectedBank,n,carve,level,footprint){
  const step=64/n,field={getY:i=>natural[i]}
  // Include rejected sites and all four interpolation corners. A new
  // height or pond can bring an otherwise empty valley back into use.
  return valleyPatch(site,world,(x,z)=>{
    if(footprint){
      const k=Math.floor((x+32)/step)+(n+1)*Math.floor((z+32)/step)
      footprint[k]=footprint[k+1]=footprint[k+n+1]=footprint[k+n+2]=1
    }
    return sampleGrid(x,z,field,n)
  },
    (x,z)=>protectedBank[Math.round((z+32)/step)*(n+1)+Math.round((x+32)/step)],step,carve,level)
}

// All height and color inputs are read-only. This pass can run identically
// on a worker or during an immediate synchronous export.
export function shapeMesh(world,{base,dryColors,arid,pond},{channels,network,water},N,footprint,tinted){
  const stride=N+1,step=64/N
  const heights=base.slice(),pos=lattice(heights,N)
  const color=new T.BufferAttribute(dryColors.slice(),3),col=C(0)
  const wet=new Float32Array(pos.count),natural=new Float32Array(pos.count)
  const protectedBank=new Uint8Array(pos.count)
  carve(channels,base,pos,N)
  gradeChannels(channels,base,heights,N)
  colorBanks()
  levelTowns()
  const crossing=terrainCrossings(network,channels,(x,z)=>{
    if(footprint){
      const k=Math.floor((x+32)/step)+stride*Math.floor((z+32)/step)
      footprint[k]=footprint[k+1]=footprint[k+stride]=footprint[k+stride+1]=1
    }
    return sampleGrid(x,z,pos,N)
  },world.terrainLines)
  return {heights,colors:color.array,wet,natural,protectedBank,bridges:crossing.bridges,strokes:crossing.network.strokes}

  function colorBanks(){
    // Keep this layer reversible. Moving or erasing a channel restores the
    // original dune colors and never modifies the saved biome decisions.
    water?.fill(pos,protectedBank,wet)
    // Color the permanently wet soil too. It shows at the margins of
    // the water texture and greens the exposed edges of desert lakes.
    if(water?.lakes.size)for(let k=0;k<pos.count;k++){
      if(!protectedBank[k])continue
      if(footprint)footprint[k]=1
      if(wet[k]&&arid[k])col.fromArray(dryColors,k*3).lerp(bank,.88*arid[k])
      else if(!wet[k])col.copy(shallows)
      else continue
      color.setXYZ(k,col.r,col.g,col.b)
    }
    if(pond)for(let k=0;k<pond.length;k++)if(pond[k]){
      heights[k]=base[k]
      protectedBank[k]=1
      if(footprint)footprint[k]=1
    }
    natural.set(heights)
    for(const {samples} of channels)for(const p of samples){
      if(p.h<.002&&!p.estuary)continue
      const reach=1.21+p.width*1.3+.43*(p.bend??0)
      const u=(p.x+32)/step,v=(p.z+32)/step,d=reach/step
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(N,v+d);j++)
      for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(N,u+d);i++){
        const k=j*stride+i
        // Includes every potential cut and inlet, even on dry soil
        // where a later desert edit could introduce a new floodplain.
        if(footprint)footprint[k]=1
        // Only arid soil uses the continuous falloff. Other vertices
        // need a single squared-distance test for the protected bank.
        const squared=((i-u)**2+(j-v)**2)*step*step
        if(squared<(p.width*.7+.19)**2)protectedBank[k]=1
        if(!arid[k])continue
        if(tinted)tinted[k]=1
        const distance=Math.hypot(i-u,j-v)*step
        if(distance>reach)continue
        const f=floodWeight(p,distance,base[k],arid[k],noise(i*.37,j*.37,world.seed+412)-.5)
        if(f<=wet[k])continue
        wet[k]=f
        col.fromArray(dryColors,k*3).lerp(bank,clamp(f*1.8)).lerp(fertile,f*f)
        color.setXYZ(k,col.r,col.g,col.b)
      }
    }
    // Let shallow water cut into the beach on both sides of the channel.
    // Keep only the strongest tint at a vertex shared by multiple reaches.
    const inlets=new Map()
    for(const {samples} of channels)for(const p of samples){
      if(!p.estuary)continue
      const reach=.16+Math.min(.26,1.18*p.width)
      const u=(p.x+32)/step,v=(p.z+32)/step,d=reach/step
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(N,v+d);j++)
      for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(N,u+d);i++){
        const k=j*stride+i
        if(tinted)tinted[k]=1
        if(base[k]<=0||base[k]>.16)continue
        const weight=p.estuary*clamp(1.4-Math.hypot(i-u,j-v)/d*1.4)
        if(weight>(inlets.get(k)??0))inlets.set(k,weight)
      }
    }
    for(const [k,weight] of inlets){
      col.fromBufferAttribute(color,k).lerp(shallows,weight)
      color.setXYZ(k,col.r,col.g,col.b)
    }
  }
  function levelTowns(){
    const occupied=new Map()
    const meadow=C('#a2b969'),scree=C('#90857c')
    for(const site of world.villages){
      if(!site[6]?.valley&&!site[6]?.level)continue
      const patch=townGrade(site,world,natural,protectedBank,N,undefined,undefined,footprint)
      if(!patch)continue
      for(const [k,{h,weight}] of patch.changes){
        if(weight<=(occupied.get(k)??0))continue
        occupied.set(k,weight)
        pos.setY(k,h)
        if(patch.kind==='level'){
          col.fromArray(dryColors,k*3)
          color.setXYZ(k,col.r,col.g,col.b)
          continue
        }
        col.fromArray(dryColors,k*3).lerp(weight>.91?(arid[k]>.4?sand:meadow):scree,weight*.86)
        col.multiplyScalar(.92+.15*rand(k,0,world.seed))
        color.setXYZ(k,col.r,col.g,col.b)
      }
    }
  }
}
