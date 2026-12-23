import * as T from './lib/three.module.min.js'
import {sunPosition,direction} from './sun.js'

// The editor and its tiled PNG render use the same scene and uniforms.
export const skyTint={value:new T.Color(0xffffff)}
export const skyDirection={value:new T.Vector3(-18,28,11).normalize()}
export const skyGlint={value:1}
const ramp=T.MathUtils.smoothstep
const color=hex=>new T.Color(hex)
const day=color(0xfff5e0),warm=color(0xff9550),moon=color(0x91baff)
const sky=color(0xe3f2ff),ground=color(0xa9b7d4),white=color(0xffffff)
const twilight=color(0xffb69b),nightSky=color(0x7799d9),nightGround=color(0x556baf)
const nightTint=color(0x405e94),duskTint=color(0xf9b493),background=color(0x237baa)

export function sunlight(scene){
  const sun=new T.DirectionalLight(),fill=new T.HemisphereLight()
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.00016
  sun.shadow.normalBias=.034
  scene.add(sun,fill)
  scene.background=background.clone()
  function update(settings,minute,extent){
    const pos=sunPosition(settings,minute)
    const {night,height}=pos
    const elevation=night?-height:height
    const daylight=ramp(elevation,-9,18)
    const warmth=1-ramp(elevation,3,36)
    const strength=ramp(height,0,13)
    skyDirection.value.fromArray(direction(pos))
    sun.position.copy(skyDirection.value).multiplyScalar(58)
    // Keep the shadow camera stable at the zenith. Cover all four map
    // corners, even when the sun looks down a diagonal of the largest grid.
    const angle=pos.bearing*Math.PI/180
    const a=Math.abs(Math.sin(angle)),b=Math.abs(Math.cos(angle))
    const [x,z]=extent
    const w=Math.ceil(x*b+z*a+1)
    const h=Math.ceil((x*a+z*b)*skyDirection.value.y+6*Math.cos(height*Math.PI/180)+1)
    const cam=sun.shadow.camera
    cam.up.set(-Math.sin(angle)*skyDirection.value.y,Math.cos(height*Math.PI/180),Math.cos(angle)*skyDirection.value.y)
    Object.assign(cam,{left:-w,right:w,bottom:-h,top:h,near:1,far:115})
    cam.updateProjectionMatrix()
    sun.color.copy(night?moon:day)
    if(!night)sun.color.lerp(warm,warmth)
    sun.intensity=strength*(night ? .39 : 2.32)
    skyGlint.value=strength*(night ? .42 : 1)
    fill.color.copy(nightSky).lerp(sky,daylight).lerp(twilight,warmth*daylight*.42)
    fill.groundColor.copy(nightGround).lerp(ground,daylight)
    fill.intensity=.56+.96*daylight
    skyTint.value.copy(nightTint).lerp(white,daylight).lerp(duskTint,warmth*daylight*.74)
    scene.background.copy(background).multiply(skyTint.value)
    return pos
  }
  return {sun,fill,update}
}
