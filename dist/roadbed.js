import * as T from './lib/three.module.min.js'
import {clamp,mix} from './world.js'
import {inSite} from './outlines.js'

const grade={stone:.24,snow:.23,gravel:.33,cart:.31,dirt:.35,trail:.49}
const length=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
const ease=t=>t*t*(3-2*t)

// Follow the saved horizontal alignment exactly. Two passes bound the
// longitudinal grade from opposite ends. Average the upper and lower
// envelopes to balance excavation and fill on unavoidable steep climbs.
export function profile(road,height){
  const {samples,kind}=road,points=[]
  let run=0
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],len=length(a,b)
    if(len<1e-7)continue
    const n=Math.min(Math.ceil(len/.074),Math.max(1,Math.floor(80000/samples.length)))
    for(let j=points.length?1:0;j<=n;j++){
      const x=mix(a.x,b.x,j/n),z=mix(a.z,b.z,j/n)
      const h=Math.max(0,height(x,z)||0)
      points.push({x,z,h,low:h,high:h,run:run+len*j/n})
    }
    run+=len
  }
  for(const dir of [1,-1]){
    for(let i=dir>0?1:points.length-2;points[i];i+=dir){
      const a=points[i-dir],b=points[i]
      if(Math.min(a.h,b.h)<.13)continue
      const rise=grade[kind]*length(a,b)
      b.low=Math.min(b.low,a.low+rise)
      b.high=Math.max(b.high,a.high-rise)
    }
  }
  for(const p of points){
    const shift=(p.low+p.high)*.5-p.h
    p.y=p.h+clamp(shift,-.48,.29)
  }
  // Round vertical crests and sags. Feather the ends into bridge landings.
  for(let i=0;i<points.length;i++){
    const p=points[i],a=points[i-1]??p,b=points[i+1]??p
    const smoothed=(p.y*2+a.y+b.y)/4
    p.bed=mix(p.h,smoothed,ease(clamp(Math.min(p.run,run-p.run)/.39)))
  }
  return points
}

// Replace only quads touched by a cut. Original triangles outside the
// corridor retain their exact height and color, including at tile seams.
export function roadSurface(scene,geometry,material,network,height,wet,villages,n){
  const patch=gradeRoads(geometry.attributes.color.array,network,height,wet,villages,n)
  return attachRoads(scene,geometry,material,patch)
}

// A road profile can propagate a brush edit along a slope. Compare the
// actual segments contributing to each tile, including junction order.
function sameProfile(a,b){
  if(a.length!==b.length)return false
  for(let i=0;i<a.length;i++){
    const s=a[i],t=b[i]
    if(s.a.x!==t.a.x||s.a.z!==t.a.z||s.dx!==t.dx||s.dz!==t.dz||
      s.a.bed!==t.a.bed||s.b.bed!==t.b.bed||s.strength!==t.strength||
      s.half!==t.half||s.reach!==t.reach)return false
  }
  return true
}

export function gradeRoads(color,network,height,wet,villages,n,memo){
  const step=64/n,stride=n+1,tiles=new Map(),clearance=[]
  const inTown=(x,z)=>villages.some(v=>inSite(v,[x,z],.14))
  for(const road of network.strokes){
    const {kind,width}=road,trail=kind==='trail'
    const half=width*.72+(trail?.018:.032),points=profile(road,height)
    let last=-1
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,len=length(a,b)
      const x=(a.x+b.x)/2,z=(a.z+b.z)/2
      if(len<1e-7||Math.min(a.h,b.h)<.14||Math.max(Math.abs(x),Math.abs(z))>31.6)continue
      const nx=dz/len,nz=-dx/len,probe=half+.12
      const left=height(x-nx*probe,z-nz*probe),right=height(x+nx*probe,z+nz*probe)
      const cross=Math.abs(left-right)/(probe*2),slope=Math.abs(b.h-a.h)/len
      const strength=ease(clamp((Math.max(cross,slope,Math.abs(a.h-a.bed)*6)-.16)/.32))
      if(!strength||wet(x,z)||inTown(x,z))continue
      const reach=half+(trail?.125:.18)+Math.min(.16,Math.abs(a.h-a.bed)*.55)
      const seg={a,b,dx,dz,sq:len*len,len,half,reach,strength}
      for(let row=Math.floor((32+Math.min(a.z,b.z)-reach)/step);row<=(32+Math.max(a.z,b.z)+reach)/step;row++)
      for(let col=Math.floor((32+Math.min(a.x,b.x)-reach)/step);col<=(32+Math.max(a.x,b.x)+reach)/step;col++){
        if(row<0||row>=n||col<0||col>=n)continue
        const key=row*n+col
        if(!tiles.has(key))tiles.set(key,[])
        tiles.get(key).push(seg)
      }
      if(strength<.65||a.run-last<.115||clearance.length>12000)continue
      last=a.run
      // Leave room for the graded banks without placing any props on them.
      clearance.push({x,z,half})
    }
  }
  const previous=memo?.tiles
  if(memo)memo.tiles=undefined
  if(!tiles.size)return
  // Limit extra triangles on dense imported road networks.
  const div=clamp(Math.floor(Math.sqrt(390000/tiles.size)),2,7)
  const side=div+1,count=tiles.size*side*side
  const xyz=new Float32Array(count*3),rgb=new Float32Array(count*3)
  const index=new Uint32Array(tiles.size*div*div*6)
  const cache=new Map()
  // Bound retained weights on large imports. Keep only the last pass.
  const retained=memo&&count<=400000?(memo.tiles=new Map()):null
  // Preserve the signed soil tint for repainting an unchanged grade.
  if(memo)memo.tints=retained?new Float64Array(count):undefined
  const reusable=retained&&memo.n===n&&memo.div===div?previous:null
  if(memo){memo.n=n;memo.div=div;memo.hits=0}
  let offset=0,face=0
  for(const [id,segments] of tiles){
    const row=Math.floor(id/n),col=id%n,k=row*stride+col
    cache.set(id,offset)
    const old=reusable?.get(id)
    const hit=old&&sameProfile(old.segments,segments)
    const values=hit?old.values:retained&&new Float64Array(3*side*side)
    if(hit)memo.hits++
    if(retained)retained.set(id,{values,segments})
    for(let j=0;j<=div;j++)for(let i=0;i<=div;i++){
      const u=i/div,v=j/div,x=(col+u)*step-32,z=(row+v)*step-32
      const base=height(x,z)
      let sum=0,target=0,weight=0,bed=-Infinity
      const at=(j*side+i)*3
      if(hit){
        weight=values[at]
        target=values[at+1]
        bed=values[at+2]
      }else if(retained||base>.115)for(const s of segments){
        const {a,b,dx,dz,sq,half,reach,strength}=s
        const ax=x-a.x,az=z-a.z,t=clamp((ax*dx+az*dz)/sq)
        const d=Math.sqrt((ax-t*dx)**2+(az-t*dz)**2)
        if(d>=reach)continue
        const influence=ease(clamp((reach-d)/(reach-half)))*strength
        // Weight by projected distance and sample spacing. Intersections
        // share the same surface even when the profiles differ in height.
        const ratio=d/(half*.62),square=ratio*ratio
        const w=influence*s.len/(1+square*square)
        sum+=w
        weight=Math.max(weight,influence)
        bed=Math.max(bed,half-d)
        target+=w*(mix(a.bed,b.bed,t)+.004*clamp((half-d)/half))
      }
      if(sum)target/=sum
      // Only the horizontal projection and target grade are reusable.
      // Reapply the current river mask, terrain height and soil color.
      if(values&&!hit){
        values[at]=weight
        values[at+1]=target
        values[at+2]=bed
      }
      // Outside the actual embankment the terrain passes through unchanged.
      if(weight&&(base<=.115||wet(x,z))){weight=target=0;bed=-Infinity}
      weight*=ease(clamp((base-.115)/.11))
      const y=mix(base,target,weight),p=3*offset
      xyz[p]=x;xyz[p+1]=y;xyz[p+2]=z
      // Expose soil on the embankment and weathered rock in the backslope.
      const tint=ease(clamp(-bed/.06))*clamp(Math.abs(y-base)*6)*.62
      const signed=y>base?tint:-tint
      if(memo?.tints)memo.tints[offset]=signed
      paintGrade(rgb,p,color,k,stride,u,v,signed)
      if(i<div&&j<div){
        index[face++]=offset;index[face++]=offset+side;index[face++]=offset+1
        index[face++]=offset+side;index[face++]=offset+side+1;index[face++]=offset+1
      }
      offset++
    }
  }
  return {cache,xyz,div,n,index,rgb,clearance}
}

const fill=[.36,.226,.116],cut=[.245,.208,.174]
function paintGrade(rgb,p,color,k,stride,u,v,signed){
  const shade=signed>0?fill:cut
  for(let c=0;c<3;c++){
    const a=3*k+c,b=a+stride*3
    const raw=u+v<=1?color[a]*(1-u-v)+color[a+3]*u+color[b]*v:
      color[a+3]*(1-v)+color[b]*(1-u)+color[b+3]*(u+v-1)
    rgb[p+c]=mix(raw,shade[c],Math.abs(signed))
  }
}

// The main thread holds the geometry and index. Only send new colors
// when every height, mask and profile input still matches.
export function recolorRoads({n,cache,div},color,tints){
  const rgb=new Float32Array(tints.length*3)
  for(const [id,start] of cache){
    const k=id+Math.floor(id/n)
    let offset=start
    for(let j=0;j<=div;j++)for(let i=0;i<=div;i++,offset++)
      paintGrade(rgb,3*offset,color,k,n+1,i/div,j/div,tints[offset])
  }
  return rgb
}

export function attachRoads(scene,geometry,material,data){
  if(!data)return
  const {cache,xyz,div,n,index,rgb,clearance}=data
  const original=geometry.index.array,removed=new Uint32Array(cache.size*6)
  let at=0
  for(const id of cache.keys()){
    removed.set(original.subarray(id*6,id*6+6),at)
    original.fill(0,id*6,id*6+6)
    at+=6
  }
  geometry.index.needsUpdate=true
  const refined=new T.BufferGeometry()
  refined.setAttribute('position',new T.BufferAttribute(xyz,3))
  refined.setAttribute('color',new T.BufferAttribute(rgb,3))
  refined.setIndex(new T.BufferAttribute(index,1))
  const mesh=new T.Mesh(refined,material)
  mesh.name='Graded roadbeds'
  mesh.castShadow=mesh.receiveShadow=true
  scene.add(mesh)
  const patch={cache,xyz,div,n}
  const sample=roadSampler(patch)
  function dispose(){
    scene.remove(mesh)
    refined.dispose()
    let start=0
    for(const id of cache.keys()){
      original.set(removed.subarray(start,start+6),id*6)
      start+=6
    }
    geometry.index.needsUpdate=true
  }
  function recolor(rgb){
    const attribute=refined.attributes.color
    attribute.array.set(rgb)
    attribute.needsUpdate=true
  }
  return {sample,dispose,clearance,patch,recolor,geometry:refined}
}

export function roadSampler({cache,xyz,div,n}){
  const step=64/n,side=div+1
  return function sample(x,z){
    const u=(32+x)/step,v=(32+z)/step,i=Math.floor(u),j=Math.floor(v)
    const start=cache.get(j*n+i)
    if(start===undefined)return
    const a=(u-i)*div,b=(v-j)*div,r=Math.floor(a),s=Math.floor(b)
    const f=a-r,g=b-s,k=(start+s*side+r)*3+1,l=k+3*side
    return f+g<=1?xyz[k]*(1-f-g)+xyz[k+3]*f+xyz[l]*g:
      xyz[k+3]*(1-g)+xyz[l]*(1-f)+xyz[l+3]*(f+g-1)
  }
}
