import {clamp,mix} from './world.js'
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export const lerp=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)]
export const point=p=>[p.x,p.z]
export const vertex=([x,z])=>({x,z})
export const EPS=1e-6
export function project([x,z],{a,b}){
  const dx=b.x-a.x,dz=b.z-a.z
  const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1))
  const p=[a.x+t*dx,a.z+t*dz]
  return {p,d:Math.hypot(x-p[0],z-p[1])}
}
// Retain the original samples at turns, discarding only points within
// tolerance of the retained segments. Never move a bend or fit a spline.
export function simplifyStroke(points,tolerance){
  if(points.length<3)return points.slice()
  const end=points.length-1,keep=new Uint8Array(points.length)
  keep[0]=keep[end]=1
  const stack=[[0,end]]
  while(stack.length){
    const [lo,hi]=stack.pop()
    const [x,z]=points[lo],dx=points[hi][0]-x,dz=points[hi][1]-z
    const length2=dx*dx+dz*dz||1
    let far=tolerance*tolerance,split=-1
    for(let i=lo+1;i<hi;i++){
      const u=points[i][0]-x,v=points[i][1]-z,t=clamp((u*dx+v*dz)/length2)
      const d=(u-t*dx)**2+(v-t*dz)**2
      if(d>far){far=d;split=i}
    }
    if(split!==-1){
      keep[split]=1
      stack.push([lo,split],[split,hi])
    }
  }
  return points.filter((_,i)=>keep[i])
}

// Draw follows the pointer. Only the last sample can move to finish
// a snap, so tight turns immediately before a junction survive.
export function drawnRoad(samples,pointer,end=pointer){
  const points=samples.slice()
  if(points.length>1&&dist(points.at(-1),pointer)<.012)points.pop()
  if(dist(points.at(-1),end)>.005)points.push(end)
  if(points.length<2||points.length===2&&dist(points[0],points[1])<.025)return []
  return simplifyStroke(points,.012)
}
