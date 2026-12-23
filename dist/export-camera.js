// An export owns its camera for the lifetime of the dialog. All coordinates
// from pointer events are fractions of the visible image, excluding gutters.
import {Vector3} from './lib/three.module.min.js'
import {exportView} from './export-view.js'
import {clamp} from './world.js'

const vertical=Math.PI/2
const center={x:.5,y:.5}
const pitchOf=cam=>Math.asin(clamp(-cam.getWorldDirection(new Vector3()).y,-1,1))
const yawOf=cam=>Math.atan2(-cam.matrixWorld.elements[2],cam.matrixWorld.elements[0])

export function ground(cam,{x,y}){
  const ray=new Vector3(2*x-1,1-2*y,0).unproject(cam).sub(cam.position)
  // A captured pointer can travel outside the frame and past the horizon.
  const depth=-ray.dot(cam.getWorldDirection(new Vector3()))
  return cam.position.clone().addScaledVector(ray,-cam.position.y/Math.min(ray.y,depth*.05))
}

function align(cam,anchor,point){
  const after=ground(cam,point),focus=ground(cam,center)
  for(const axis of ['x','z']){
    const value=focus[axis]+anchor[axis]-after[axis]
    cam.position[axis]+=clamp(value,-42,42)-focus[axis]
  }
  cam.updateMatrixWorld()
}

export function exportCamera(view,map){
  const original=view.cam.clone(),land=view.land
  let cam=original,shot,fitBase,previousPitch,previousYaw
  const pitch=()=>pitchOf(cam),yaw=()=>yawOf(cam)
  const top=()=>pitch()>vertical-1e-6
  const north=()=>Math.abs(yaw())<1e-6
  function frame(width,height){
    if(!shot||width!==shot.W||height!==shot.H){
      const base=fitBase?.clone()??cam
      if(fitBase)base.zoom=1
      shot=exportView({cam:base,land},map,{width,height,fit:!!fitBase})
      cam=shot.cam
    }
    return shot
  }
  function replace(next){
    cam=next
    const {W,H}=shot
    shot=null
    return frame(W,H)
  }
  function orbit(angle,bearing){
    const base=fitBase??cam,anchor=ground(base,center)
    const next=base.clone(),forward=base.getWorldDirection(new Vector3())
    const radius=-base.position.y/forward.y
    const target=base.position.clone().addScaledVector(forward,radius)
    next.position.set(Math.sin(bearing)*Math.cos(angle),Math.sin(angle),Math.cos(bearing)*Math.cos(angle))
      .multiplyScalar(radius).add(target)
    next.up.set(-Math.sin(bearing)*Math.sin(angle),Math.cos(angle),-Math.cos(bearing)*Math.sin(angle))
    next.lookAt(target);next.updateMatrixWorld()
    align(next,anchor,center)
    if(fitBase)fitBase=next
    replace(next)
  }
  return {
    frame,
    get current(){return shot},
    get bearing(){return yaw()},
    get tilt(){return Math.round(pitch()*180/Math.PI)},
    get topDown(){return top()},
    get northUp(){return north()},
    get canNorth(){return !north()||previousYaw!==undefined},
    get fitted(){return !!fitBase},
    move(from=center,to=from,factor=1){
      const next=cam.clone()
      if(from.x===to.x&&from.y===to.y&&factor===1)return
      const anchor=ground(cam,from)
      // Widen the view by backing away, keeping the horizon off the page.
      // For close-ups narrow the lens so peaks never pierce the near plane.
      const ray=cam.getWorldDirection(new Vector3()),d=-cam.position.y/ray.y
      const distance=clamp(d/(cam.zoom*factor),Math.min(d,10),Math.max(400,d))
      next.position.addScaledVector(ray,d-distance)
      next.zoom=clamp(distance*cam.zoom*factor/d,1,12)
      next.updateProjectionMatrix();next.updateMatrixWorld()
      align(next,anchor,to)
      fitBase=null
      replace(next)
    },
    orbitBy(turn,rise=0){
      const angle=clamp(pitch()+rise,.35,vertical)
      if(angle===pitch()&&!turn)return
      // Orbit the current framing, including a fit, without solving the
      // whole terrain bounding volume for each change in bearing.
      fitBase=null
      if(angle===vertical&&!top())previousPitch=pitch()
      if(turn)previousYaw=undefined
      orbit(angle,yaw()+turn)
    },
    tiltBy(delta){this.orbitBy(0,delta)},
    snap(axis){
      // Keep a small downward angle on side views. A horizontal camera
      // has no finite intersection with the ocean at the view center.
      fitBase=null
      if(axis==='Y'){
        if(!top())previousPitch=pitch()
        orbit(vertical,yaw())
      }else{
        previousYaw=north()?undefined:yaw()
        orbit(Math.PI/6,axis==='X'?vertical:0)
      }
    },
    toggleTop(){
      if(!top())previousPitch=pitch()
      orbit(top()?previousPitch??pitchOf(original):vertical,yaw())
    },
    toggleNorth(){
      if(!north())previousYaw=yaw()
      orbit(pitch(),north()?previousYaw??0:0)
    },
    toggleFit(){
      if(fitBase){
        const base=fitBase
        fitBase=null
        replace(base)
      }else{
        fitBase=cam
        replace(cam)
      }
    },
    reset(){
      fitBase=previousPitch=previousYaw=undefined
      replace(original)
    }
  }
}
