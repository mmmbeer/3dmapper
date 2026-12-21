import {landform} from './layers.js'
import {radiusOf} from './biomes.js'
import {clamp,mix,noise,hex,key} from './world.js'
import {inside} from './outlines.js'

const ease=t=>t*t*(3-2*t)
function gap(x,z,poly){
  let best=Infinity
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[j],b=poly[i],dx=b[0]-a[0],dz=b[1]-a[1]
    const u=x-a[0],v=z-a[1],t=clamp((u*dx+v*dz)/(dx*dx+dz*dz||1))
    best=Math.min(best,(u-t*dx)**2+(v-t*dz)**2)
  }
  return Math.sqrt(best)
}

// Sample the same lattice for the preview and the final terrain. Save only
// the floor elevation. A reroll or an extension keeps the existing level.
export function valleyPatch(site,world,ground,water,step=.2){
  const [cx,cz]=site,poly=site[5],r=radiusOf(site),holes=site[6]?.holes??[]
  const range=(c,i)=>poly?[Math.min(...poly.map(p=>p[i])),Math.max(...poly.map(p=>p[i]))]:[c-r,c+r]
  const [left,right]=range(cx,0),[top,bottom]=range(cz,1)
  const candidates=[],levels=[],pad=step*.94
  let rugged=false
  for(let j=Math.ceil((top-1.35)/step);j*step<=bottom+1.35;j++)
  for(let i=Math.ceil((left-1.35)/step);i*step<=right+1.35;i++){
    const x=i*step,z=j*step
    if(Math.max(Math.abs(x),Math.abs(z))>=31.95)continue
    const h=ground(x,z)
    if(h<.14||holes.some(p=>inside([x,z],p))||water(x,z))continue
    const d=poly?(inside([x,z],poly)?0:gap(x,z,poly)):Math.max(0,Math.hypot(x-cx,z-cz)-r)
    if(d>1.35)continue
    if(d<=pad){
      levels.push(h)
      if(h>1.8||[3,15,16].includes(landform(world,key(...hex(x,z)),x,z)))rugged=true
    }
    candidates.push({x,z,h,d,i,j})
  }
  if(!levels.length)return
  levels.sort((a,b)=>a-b)
  const saved=site[6]?.valley
  if(!saved&&!rugged&&levels.at(-1)-levels[0]<.17)return
  // Favor lower ground without dragging a whole hillside down to a beach.
  const floor=saved??Math.max(.23,levels[Math.floor(levels.length*.26)]-.035)
  const changes=new Map()
  for(const {x,z,h,d,i,j} of candidates){
    const side=.51+Math.min(.45,Math.abs(h-floor)*.38)+.17*noise(x*2,z*2,world.seed)
    const weight=ease(clamp(1-(d-pad)/side))*ease(clamp((h-.14)/.09))
    if(!weight)continue
    const k=(j+32/step)*(64/step+1)+i+32/step
    changes.set(k,{h:Math.fround(mix(h,floor,weight)),weight})
  }
  return {floor,changes}
}

export function setValley(site,level){
  site[4]??=1
  site[5]??=null
  site[6]={holes:[],cores:[],...site[6],valley:level}
}
