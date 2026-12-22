import {onCrater} from './feature-clearance.js'
import {landform} from './layers.js'
import {radiusOf,siteFloor,lotFloor} from './biomes.js'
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
export function valleyPatch(site,world,ground,water,step=.2,carve=true,level=false){
  const [cx,cz]=site,poly=site[5],r=radiusOf(site),holes=site[6]?.holes??[]
  const range=(c,i)=>poly?[Math.min(...poly.map(p=>p[i])),Math.max(...poly.map(p=>p[i]))]:[c-r,c+r]
  const [left,right]=range(cx,0),[top,bottom]=range(cz,1)
  const candidates=[],levels=[],core=[],pad=step*.94
  const reach=site[6]?.level||!carve&&!site[6]?.valley ? step*.86+.62 : 1.35
  const lowland=site[6]?.level!==undefined||level&&!site[6]?.valley
  const minimum=lowland ? .02 : .14
  let rugged=false
  for(let j=Math.ceil((top-reach)/step);j*step<=bottom+reach;j++)
  for(let i=Math.ceil((left-reach)/step);i*step<=right+reach;i++){
    const x=i*step,z=j*step
    if(Math.max(Math.abs(x),Math.abs(z))>=31.95)continue
    const h=ground(x,z)
    if(h<minimum||holes.some(p=>inside([x,z],p))||water(x,z)||onCrater(world,x,z))continue
    const d=poly?(inside([x,z],poly)?0:gap(x,z,poly)):Math.max(0,Math.hypot(x-cx,z-cz)-r)
    if(d>reach)continue
    if(d<=pad){
      if(h>=.14)levels.push(h)
      if(lowland&&d<=step*.25&&h>=lotFloor)core.push(h)
      if(h>1.8||[3,15,16].includes(landform(world,key(...hex(x,z)),x,z)))rugged=true
    }
    candidates.push({x,z,h,d,i,j})
  }
  const saved=site[6]?.valley
  levels.sort((a,b)=>a-b)
  const steep=levels.at(-1)>.55&&levels.at(-1)-levels[0]>=.3
  if(!saved&&(site[6]?.level||!rugged&&!steep)){
    if(!lowland||!core.length)return
    core.sort((a,b)=>a-b)
    // Near the beach, favor the lower lots to keep room for a pier ramp.
    const fraction=core[0]<siteFloor ? .32 : .5
    const floor=site[6]?.level??clamp(core[Math.floor(core.length*fraction)],siteFloor+.008,1.8)
    return levelPatch(candidates,floor,step)
  }
  if(!levels.length||!saved&&!carve)return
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
  return {floor,changes,kind:'valley'}
}

// A town on gentle ground needs no excavation tint. Carry the level just
// past the outer lots so triangles under buildings have a common height.
// Ease back to the natural slope at the edge and leave the wet margin alone.
function levelPatch(candidates,floor,step){
  const changes=new Map()
  for(const {h,d,i,j} of candidates){
    const blend=.27+Math.min(.35,Math.abs(h-floor)*1.5)
    const edge=ease(clamp(1-(d-step*.86)/blend))
    const shore=ease(clamp((h-.02)/(lotFloor-.02)))
    const weight=edge*shore
    if(!weight)continue
    const k=(j+32/step)*(64/step+1)+i+32/step
    const target=clamp(floor,h-.29,h+Math.min(.22,h*1.25))
    changes.set(k,{h:Math.fround(mix(h,target,weight)),weight})
  }
  return {floor,changes,kind:'level'}
}

export function setGrade(site,kind,floor){
  // Variant zero keeps the original layout seed of a point settlement.
  site[4]??=kind==='level'?0:1
  site[5]??=null
  site[6]={holes:[],cores:[],...site[6],[kind]:floor}
}
