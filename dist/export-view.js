import {Vector3} from './lib/three.module.min.js'
import {span,gridExtent} from './world.js'

export const minSide=256,maxSide=4096,maxPixels=12_000_000
export function sizeError(w,h){
  if(![w,h].every(n=>Number.isInteger(n)&&n>=minSide&&n<=maxSide))return 'Enter whole numbers from 256 to 4,096 pixels.'
  if(w*h>maxPixels)return 'Reduce the image to 12 megapixels or less.'
  if(Math.max(w,h)>6*Math.min(w,h))return 'Keep the longest side within six times the shorter side.'
  return ''
}
export function outputSize(w,h,illustrated){
  const scale=Math.min((illustrated?3200:Math.min(maxSide,Math.max(w,h)))/Math.max(w,h),Math.sqrt(maxPixels/(w*h)))
  const width=Math.floor(w*scale),height=Math.floor(h*scale)
  return [Math.max(width,minSide,Math.ceil(height/6)),Math.max(height,minSide,Math.ceil(width/6))]
}

// Solve the four perspective frustum inequalities in camera space. Include
// the foot and top of each dry vertex so the near shore and summits fit
// even when the editor is looking almost horizontally across the map.
function fitLand(cam,land,map){
  const {fields,n}=land.cartography(),step=span/n
  const tanY=Math.tan(cam.fov*Math.PI/360)/cam.zoom*.86,tanX=tanY*cam.aspect
  const inverse=cam.quaternion.clone().invert(),p=new Vector3()
  let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity,near=-Infinity,far=Infinity
  function include(x,y,z){
    p.set(x,y,z).applyQuaternion(inverse)
    left=Math.min(left,p.x-tanX*p.z);right=Math.max(right,p.x+tanX*p.z)
    bottom=Math.min(bottom,p.y-tanY*p.z);top=Math.max(top,p.y+tanY*p.z)
    near=Math.max(near,p.z);far=Math.min(far,p.z)
  }
  const pos=land.mesh?.geometry.attributes.position
  for(let k=0;k<fields.base.length;k++){
    const h=Math.max(fields.base[k],pos?.getY(k)??0)
    if(h<=0)continue
    const x=k%(n+1)*step-span/2,z=Math.floor(k/(n+1))*step-span/2
    include(x,0,z);include(x,h+.45,z)
  }
  if(!Number.isFinite(left)){
    const [x,z]=gridExtent(map)
    for(const a of [-x,x])for(const b of [-z,z])include(a,0,b)
  }
  const distance=Math.max(near+1,(right-left+2*step)/(2*tanX),(top-bottom+2*step)/(2*tanY))
  cam.position.set((left+right)/2,(top+bottom)/2,distance).applyQuaternion(cam.quaternion)
  cam.far=Math.max(cam.far,distance-far+50)
}

export function exportView(view,map,{width:W,height:H,topDown,fit}){
  const cam=view.cam.clone(),offset=cam.view
  if(topDown){
    const ray=cam.getWorldDirection(new Vector3()),distance=-cam.position.y/ray.y
    const right=new Vector3(1,0,0).applyQuaternion(cam.quaternion)
    const target=cam.position.clone().addScaledVector(ray,distance)
    cam.position.copy(target);cam.position.y=distance
    cam.up.set(-right.z,0,-right.x)
    cam.lookAt(target)
  }
  cam.clearViewOffset()
  cam.aspect=W/H
  if(fit)fitLand(cam,view.land,map)
  else if(view.cam.view?.enabled){
    cam.setViewOffset(W,H,offset.offsetX*W/offset.fullWidth,offset.offsetY*H/offset.fullHeight,W,H)
  }
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  return {cam,W,H,land:view.land}
}
