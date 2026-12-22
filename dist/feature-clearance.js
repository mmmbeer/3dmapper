import {anchors} from './segments.js'
import {inSite} from './outlines.js'
import {roadWeight} from './scale.js'
import {centerline} from './strokes.js'
import {center,hex,key} from './world.js'

// Edited strokes replace their path object. Keep the sampled curve and
// bounds with that object so hovering a brush skips distant roads.
const curves=new WeakMap()
function curve(path){
  if(!curves.has(path)){
    const points=centerline(path)
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
    for(const [x,z] of points){
      left=Math.min(left,x);right=Math.max(right,x)
      top=Math.min(top,z);bottom=Math.max(bottom,z)
    }
    curves.set(path,{points,left,right,top,bottom})
  }
  return curves.get(path)
}

// Protect the water footprint and the active crater in either edit order.
// Keep paths free to cross dry banks and the outer slopes of the cone.
export function obstruction(w,k,id,index,level){
  if(!w.villages?.length&&!w.paths?.length)return
  const [x,z]=center(...k.split(',').map(Number)),[u,v]=anchors[index??0]
  const p=[x+u,z+v]
  const radius=id===22?.65:id===14?(index===undefined?.46:.26):
    (index===undefined?[0,.43,.56,.72]:[0,.23,.27,.33])[level]
  if(w.villages?.some(site=>inSite(site,p,radius)))return 'Choose open ground outside the settlement'
  for(const path of w.paths??[]){
    if(path.type!=='Road')continue
    const margin=radius+roadWeight(path.width,path.fine===true)*.65
    const {points,left,right,top,bottom}=curve(path)
    if(p[0]<left-margin||p[0]>right+margin||p[1]<top-margin||p[1]>bottom+margin)continue
    for(let j=1;j<points.length;j++){
      const [a,b]=points[j-1],[c,d]=points[j]
      if(p[0]<Math.min(a,c)-margin||p[0]>Math.max(a,c)+margin||
         p[1]<Math.min(b,d)-margin||p[1]>Math.max(b,d)+margin)continue
      const dx=c-a,dz=d-b
      const t=Math.max(0,Math.min(1,((p[0]-a)*dx+(p[1]-b)*dz)/(dx*dx+dz*dz||1)))
      if(Math.hypot(a+dx*t-p[0],b+dz*t-p[1])<margin)return 'Leave room for the road'
    }
  }
}
export function overlapsCrater(w,[x,z],radius){
  if(!w.features)return false
  const [q,r]=hex(x,z)
  for(let i=q-2;i<=q+2;i++)for(let j=r-2;j<=r+2;j++){
    if(!w.features[key(i,j)]?.volcano)continue
    const [u,v]=center(i,j)
    if(Math.hypot(x-u,z-v)<.65+radius)return true
  }
  return false
}
export function onCrater(w,x,z){
  if(!w.features)return false
  const cell=hex(x,z)
  if(!w.features[key(...cell)]?.volcano)return false
  const [a,b]=center(...cell)
  return Math.hypot(x-a,z-b)<.65
}
