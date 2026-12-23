import {skyTint} from './sunlight.js'
import * as T from './lib/three.module.min.js'

const rim=Array.from({length:6},(_,i)=>[Math.cos(i*Math.PI/3),Math.sin(i*Math.PI/3)])

// Reserve room for all 12 gusts on Lively alongside birds and village motion.
export const motionTriangles=5120+12*28*6

// One reusable stream for articulated silhouettes, ribbons and particles.
// Moving vertices never write to the cached terrain depth buffer.
export function stream(name,moving=true,triangles=moving?motionTriangles:18000){
  const capacity=triangles*3
  const geo=new T.BufferGeometry()
  const xyz=new T.BufferAttribute(new Float32Array(capacity*3),3)
  const rgba=new T.BufferAttribute(new Uint8Array(capacity*4),4,true)
  for(const attr of [xyz,rgba])attr.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',xyz)
  geo.setAttribute('color',rgba)
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide,transparent:moving,depthWrite:!moving,vertexColors:true})
  mat.color=skyTint.value
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geo,mat)
  mesh.name=name
  mesh.layers.set(1)
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.renderOrder=2
  const palette=new Map()
  // Points are consumed immediately, before the next articulated part.
  // Reuse a small pool rather than allocating an array per moving vertex.
  const points=Array.from({length:256},()=>[0,0,0])
  let next=0,n=0
  function frame([x,z],y,angle=0,size=1){
    const c=Math.cos(angle)*size,s=Math.sin(angle)*size
    return (u,v,w)=>{
      const p=points[next++&255]
      p[0]=x+c*u-s*w;p[1]=y+v*size;p[2]=z+s*u+c*w
      return p
    }
  }
  function vertex(p,r,g,b,a){
    xyz.setXYZ(n,p[0],p[1],p[2])
    rgba.setXYZW(n++,r,g,b,a)
  }
  function tint(color){
    let rgb=palette.get(color)
    if(!rgb){rgb=new T.Color(color);palette.set(color,rgb)}
    return rgb
  }
  function tri(a,b,c,color,opacity=1,shade=1){
    if(n+3>capacity)throw Error('Atmosphere mesh budget exceeded')
    const rgb=tint(color)
    const r=Math.min(1,rgb.r*shade),g=Math.min(1,rgb.g*shade),blue=Math.min(1,rgb.b*shade)
    vertex(a,r,g,blue,opacity);vertex(b,r,g,blue,opacity);vertex(c,r,g,blue,opacity)
  }
  function quad(a,b,c,d,color,opacity,shade){
    tri(a,b,c,color,opacity,shade);tri(a,c,d,color,opacity,shade)
  }
  // A round silhouette with a translucent rim. Face the camera even at
  // grazing angles so a flake never flips edge-on or flashes as it turns.
  function speck(x,y,z,r,color,alpha,camera){
    if(n+18>capacity)throw Error('Atmosphere mesh budget exceeded')
    const rgb=tint(color),m=camera?.matrixWorld.elements
    const center=points[next++&255]
    center[0]=x;center[1]=y;center[2]=z
    let first,prev
    for(let i=0;i<=6;i++){
      const p=i===6?first:points[next++&255]
      if(i<6){
        const u=r*rim[i][0],v=r*rim[i][1]
        p[0]=x+(m?m[0]*u+m[4]*v:u)
        p[1]=y+(m?m[1]*u+m[5]*v:v)
        p[2]=z+(m?m[2]*u+m[6]*v:0)
      }
      if(i===0)first=p
      else{
        vertex(center,rgb.r,rgb.g,rgb.b,alpha)
        vertex(prev,rgb.r,rgb.g,rgb.b,alpha*.08)
        vertex(p,rgb.r,rgb.g,rgb.b,alpha*.08)
      }
      prev=p
    }
  }
  function finish(){
    geo.setDrawRange(0,n)
    mesh.visible=n>0
    if(n)for(const attr of [xyz,rgba]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,n*attr.itemSize)
      attr.needsUpdate=true
    }
    n=0
  }
  return {mesh,tri,quad,speck,finish,frame}
}

export function gem(g,f,x,y,z,r,h,b,color,alpha=1){
  const a=f(x-r,y,z),c=f(x+r,y,z),u=f(x,y,z-b),v=f(x,y,z+b),top=f(x,y+h,z),bottom=f(x,y-h,z)
  g.tri(a,u,bottom,color,alpha,.65);g.tri(u,c,bottom,color,alpha,.55)
  g.tri(c,v,bottom,color,alpha,.76);g.tri(v,a,bottom,color,alpha,.82)
  g.tri(a,u,top,color,alpha,.88);g.tri(u,c,top,color,alpha,.83)
  g.tri(c,v,top,color,alpha,.98);g.tri(v,a,top,color,alpha,1.14)
}
export function post(g,f,x,y,z,r,top,h,color,sides=8){
  let a=f(x+r,y,z),b=f(x+top,y+h,z)
  for(let i=1;i<=sides;i++){
    const t=i*2*Math.PI/sides,s=Math.sin(t),c=Math.cos(t)
    const next=f(x+r*c,y,z+r*s),end=f(x+top*c,y+h,z+top*s)
    g.quad(a,b,end,next,color,1,.84+.26*s)
    if(top)g.tri(b,end,f(x,y+h,z),color)
    a=next;b=end
  }
}
