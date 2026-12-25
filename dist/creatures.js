import {hasCreatures,dragon,kraken,shark} from './optional-creatures.js'
import {drawFacets} from './animal-facets.js'
import {track} from './whale-sites.js'
import {ease} from './climate.js'
import {mix} from './world.js'

const tau=2*Math.PI
export const sharkLimit=2
// A waterline cut can turn a triangle into a quad on either layer.
export const marineTriangles=hasCreatures?2*(kraken.faces.length+sharkLimit*shark.faces.length)/4:0
export const creatureTriangles=hasCreatures?marineTriangles+dragon.faces.length/4+48:0

// Each pose is consumed before the next animal reuses its model. Decode
// only when a habitat is visible. No scene objects or rigs per creature.
const cache=new Map()
function model(data){
  if(cache.has(data))return cache.get(data)
  const {count,faces,colors}=data
  const poses=Int8Array.from(atob(data.poses),c=>c.charCodeAt(0))
  const points=Array.from({length:count},()=>[0,0,0]),facets=[]
  for(let i=0;i<faces.length;i+=4){
    facets.push({a:points[faces[i]],b:points[faces[i+1]],c:points[faces[i+2]],
      color:colors[faces[i+3]],closed:true})
  }
  const mesh={points,facets,poses,frames:poses.length/(count*3)}
  cache.set(data,mesh)
  return mesh
}

function animate(g,data,pose,phase,scale){
  const {points,facets,poses,frames}=model(data)
  const {x,y,z,yaw,roll,pitch}=pose
  const c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale
  const cr=Math.cos(roll),sr=Math.sin(roll),cp=Math.cos(pitch),sp=Math.sin(pitch)
  const f=phase*frames,first=Math.floor(f),blend=f-first
  let a=first%frames*points.length*3,b=(first+1)%frames*points.length*3
  for(const p of points){
    const u=mix(poses[a++],poses[b++],blend),v=mix(poses[a++],poses[b++],blend),w=mix(poses[a++],poses[b++],blend)
    const along=u*cp-v*sp,up=u*sp+v*cp,side=w*cr+up*sr
    p[0]=x+c*along-s*side
    p[1]=y+scale*(up*cr-w*sr)
    p[2]=z+s*along+c*side
  }
  drawFacets(g,facets,data===shark)
}

export function dragonPose(s,t){
  const a=tau*(s.seed+s.turn*t/s.period),sin=Math.sin(a),cos=Math.cos(a)
  const lift=2*a+s.seed*13
  return {x:s.p[0]+1.12*cos,z:s.p[1]+.93*sin,y:s.y+.105*Math.sin(lift),
    yaw:Math.atan2(s.turn*.93*cos,-s.turn*1.12*sin),
    roll:s.turn*(.29+.085*cos),pitch:-.45+s.turn*.11*Math.cos(lift)}
}
export function flyDragon(g,s,t){
  if(!hasCreatures)return
  // Ease into the extended-wing pose between pairs of wingbeats.
  const cycle=t/(5.8+s.seed)+s.seed,part=(cycle%1)*2
  animate(g,dragon,dragonPose(s,t),.35+ease(part),.00365)
}

export function sharkPose(s,t){
  const route=track(s,s.length*s.seed+s.speed*t)
  const a=t*.77+s.seed*13
  return {...route,y:s.y+.024*Math.sin(a),roll:.056*Math.sin(a*2),pitch:.035*Math.cos(a)}
}
export function swimShark(g,s,t){
  if(!hasCreatures)return
  animate(g,shark,sharkPose(s,t),t*s.speed*3.6+s.seed,.00197)
}

export function surfaceKraken(g,s,t){
  if(!hasCreatures)return
  const {poses,points,facets}=model(kraken)
  const age=((t/s.period+s.seed+.5)%1-.5)*s.period
  const rise=ease((10-Math.abs(age))/5.5)
  const yaw=s.seed*tau+.14*t+.24*Math.sin(t*.24)
  const c=Math.cos(yaw),sn=Math.sin(yaw)
  const x=s.p[0]+.04*Math.sin(t*.37),z=s.p[1]+.04*Math.cos(t*.31)
  const y=mix(-.579,-.105,rise)+.012*Math.sin(t*1.45)
  let i=0
  for(const p of points){
    const u=poses[i++]*.00448,v=poses[i++]*.00448,w=poses[i++]*.00448
    // Flex only the arms. The wave travels from the mantle to each tip.
    const radius=Math.hypot(u,w),weight=ease((radius-.075)/.34)*ease((.35-v)/.18)
    const wave=t*1.75-radius*10+3*Math.atan2(w,u)
    const curl=weight*Math.sin(wave)
    const along=u-w*.14*curl,side=w+u*.14*curl
    p[0]=x+c*along-sn*side
    p[1]=y+v+weight*(.047+.056*Math.cos(wave))*(.24+.76*rise)
    p[2]=z+sn*along+c*side
  }
  if(Math.abs(age)<8)ripples(g,x,z,yaw,t,age)
  drawFacets(g,facets,true)
}

function ripples(g,x,z,yaw,t,age){
  const frame=g.frame([x,z],.012,yaw)
  for(let i=0;i<24;i++){
    const a=i*tau/24,r=.33+.055*Math.sin(3*a+t)+.021*Math.sin(7*a-t*2)
    const dot=(angle,d)=>frame(d*Math.cos(angle),0,d*Math.sin(angle))
    g.quad(dot(a,r),dot(a+.17,r),dot(a+.17,r+.005),dot(a,r+.016),0xb0eff2,.52*ease((8-Math.abs(age))/3))
  }
}
