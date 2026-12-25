import {hasReef} from './reef-sites.js'
import {palette,woodlandTint} from './ground-colors.js'
import {drylandPlan} from './drylands.js'
import {localRelief,ventShape} from './feature-relief.js'
import {reliefBrushes} from './landscape-terrain.js'
import {featureScale} from './peak-levels.js'
import {dryGround,frozenGround} from './climate.js'
import {landform} from './layers.js'
import {brush,center,key,rand,localSeed} from './world.js'
import {terrainGrade,summitPlan,peakHeight} from './ranges.js'
import {surfaces,iceId,isWater} from './biomes.js'

// Prepare seeded geometry once for all mesh samples influenced by this hex.
export function groundCell(world,q,r,baseId,detailScale,step){
  const k=key(q,r),f=world.features?.[k]
  const [x,z]=center(q,r),seed=localSeed(world,k)
  // Blend the base independently of the feature footprint.
  const b=f?.relief||f?.volcano?baseId:landform(world,k)??7
  const water=isWater(b)||b===17
  // Water depth only changes the submerged bed. Keep the reference
  // grade stable so repainting a bay cannot move a beach or a pier.
  const seaCell=isWater(baseId)&&!f?.volcano
  const shape=surfaces[seaCell?7:baseId]
  const depthScale=seaCell?surfaces[baseId].level/shape.level-1:0
  const dry=dryGround(baseId)
  const mountain=baseId===3
  const island=(f?.relief||f?.volcano)&&!mountain&&(water||!brush(q,r,1).some(([a,b])=>{
    const id=world.cells[key(a,b)]??7
    return (a!==q||b!==r)&&!isWater(id)&&id!==17
  }))
  const peak=peakHeight(x,z,q,r,world.seed,seed,f?.heights?.land)
  const scale=featureScale(f?.heights?.peak)
  const rim=!f?.volcano?0:mountain?1.17+peak:island?.48+.084*peak:
    shape.level+.46+.12*peak+(f.relief===3?.58*scale:f.relief===2?.3:0)
  const soil=palette[mountain?0:baseId],c=soil.clone(),shade=woodlandTint(baseId)
  if(dry&&f?.forest)c.lerp(shade,.66)
  const dx=(rand(q,r,seed+3)-.5)*.69,dz=(rand(q,r,seed+2)-.5)*.72
  const vent=ventShape(f,x,z,seed,step,dx,dz,mountain,rim)
  const amplitude=1.1+rand(q,r,seed)*1.65
  const shapeLocal=localRelief(f,x,z,seed,step,dx,dz,amplitude)
  const summits=summitPlan(world,k,q,r,detailScale,step)
  const dryland=baseId===27||baseId===33?drylandPlan(q,r,world.seed,seed,world.variants?.[k]):null
  return {x,z,b,dryland,reef:seaCell&&hasReef(world,k),vent,summits,
    paints:reliefBrushes(f,x,z,seed,baseId,step),shapeLocal,groves:f?.groves,gaps:f?.gaps,baseId,
    cleared:f?.forest===false,variant:world.variants?.[k]?seed:null,...terrainGrade(shape,baseId),
    temperate:baseId>=23&&![26,27,29,30,33,iceId].includes(baseId),
    lowland:!water&&shape.relief<.25&&b!==15&&b!==16&&!f?.volcano,
    water,depthScale,c,dry,rim,island,scale,local:f?.relief,soil,shade,cold:frozenGround(baseId),
    dx,dz,peak:amplitude}
}
