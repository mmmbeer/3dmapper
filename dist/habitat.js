import {dryGround,frozenGround,climateAt,coverAt,highland,treeline,ease} from './climate.js'
import {isWater,barren,wetland} from './biomes.js'
import {wooded} from './layers.js'
import {localSegment} from './segments.js'
import {clamp,hex,key,noise} from './world.js'

// A scatter cell supplies candidate positions only. A trunk can land across
// a hex face, on a different underlying soil or inside a cleared segment.
export function habitat(w,cover,wetAt){
  return (x,y,z,source='scatter')=>{
    const k=key(...hex(x,z)),id=w.cells[k]??7,f=w.features?.[k]
    if(isWater(id)||id===17||y<.12)return
    if(f?.gaps||f?.groves||f?.pools){
      const bit=1<<localSegment(k,x,z)
      if(f.gaps&bit||source==='scatter'&&(f.groves|f.pools)&bit)return
    }
    const patch=noise(x*1.8,z*1.8,w.seed+831)-.5
    const high=highland(y,patch),growth=treeline(y,patch)
    const dry=cover?.dry(x,z)??Number(dryGround(id))
    const cold=cover?.frost?.(x,z)??climateAt(w,x,z).cold
    const frost=frozenGround(id)?1:cold
    // Dry flats use sparse native plants. An explicitly wooded peak on
    // that same soil is already covered by the alpine forest pass.
    if(dryGround(id)&&source!=='stand'&&wooded(w,k,x,z)&&
      (f?.relief===3||f?.peaks&(1<<localSegment(k,x,z))))return
    const desert=dryGround(id)||dry>=.5
    const marsh=wetland(id)
    const grove=source==='grove'
    const stand=source==='stand'
    // Arid paint contributes native trees locally, never a stand on nearby grass.
    const trees=grove||stand||dryGround(id)&&f?.forest?1:cover?.trees(x,z)??Number(wooded(w,k))
    const rain=(grove||stand)&&w.climate&&!desert&&!frozenGround(id)&&id!==21&&(id<23||id===26)?
      climateAt(w,x,z).warm*(1-high):cover?.rain(x,z)??coverAt(w,k,x,z).jungle*(1-high)
    const open=cover?.savanna?.(x,z)??Number(id===21)
    const swamp=cover?.marsh?.(x,z)??Number(marsh)
    const oasis=source==='pool'||source==='oasis'
    const palms=(desert||id===13)&&frost<.33&&y<.88&&(oasis||wetAt(x,z)>.24)
    return {id,patch,high,growth,dry,frost,desert,marsh,grove,stand,trees,rain,open,swamp,palms,y}
  }
}

// Species and density are separate. Painting more forest cannot override
// a dry, frozen or exposed site. Random draws are local to one candidate.
export function plantAt(site,roll,kind){
  const {id,patch,high,growth,dry,frost,desert,marsh,grove,trees,rain,open,swamp,palms,y}=site
  if(site.painted){
    if(id===32)return roll<.43+.28*patch?'snag':undefined
    // Natural forest stops at the treeline. Explicit alpine groves grow
    // in smaller stands even on high ridges, thinning toward the summit.
    if(site.alpine){
      if(roll>.43+.34*growth+.14*patch-.25*ease((y-2.45)/1.12))return
      return frost>.56||y>1.92+.34*patch?'snow':'conifer'
    }
  }
  if(id===15||id===16||barren(id))return
  if(!site.stand&&!grove&&growth&&frost<.6&&dry<.5){
    if(id===24&&roll<.54*growth)return 'heather'
    if(id===34&&roll<.51*growth)return 'scrub'
    if(id===23&&roll<.17*growth)return 'scrub'
  }
  if(desert){
    if(palms&&roll<.34*trees)return 'palm'
    if(frost>.58||!growth)return
    if(!grove&&roll>=(.10+.49*trees)*growth*(1-frost))return
    if(kind<.26)return 'thorn'
    return kind<.59+patch*.35?'yucca':'acacia'
  }
  if(y<.18&&!marsh)return
  const snow=id===5||id===10
  const tundra=id===12||!snow&&frost>.78
  // Forest survival was sampled once in map space. Sparse biome details
  // only fill the remainder, without another cutoff at the painted cell.
  const natural=Math.max(snow?.21:id===21?.19:id===6?.24:id===13?.08:0,rain*.93)
  const cover=site.stand||grove?clamp(.93+.23*patch):natural*(1-trees)
  // Thin the first ranks on the greener side of the boundary. Warm,
  // low edges transition through low scrub before reaching bare sand.
  const stress=ease(Math.sqrt(dry*2))
  const density=cover*growth*(1-stress)*(1-.48*open)*(1-.22*swamp)*
    (tundra?.13:snow?.84:1-.62*frost)
  if(roll>=density){
    if(!site.stand&&!grove&&frost<.25&&high<.3&&roll<density+.17*stress*growth)return 'scrub'
    if(!snow&&!site.stand&&!grove&&growth&&frost>.42&&roll<density+.32*frost*growth)return 'tundra'
    return
  }
  if(id===25&&frost<.66)return 'conifer'
  if(snow||tundra||frost>.66)return 'snow'
  if(high>.72||frost>.4||id===3)return 'conifer'
  if(id===21)return 'savanna'
  if(marsh){
    if((id===6||id===26)&&frost<.22&&kind<.28+.36*rain+.19*patch)return 'mangrove'
    return kind>.62-.24*patch?'cypress':'willow'
  }
  if(frost<.25&&high<.3&&kind<stress*.85)return 'savanna'
  if(id===11||kind<rain*(1-frost))return 'jungle'
  if(kind<open)return 'savanna'
  if(kind>1-swamp)return 'willow'
  return kind<.31+.66*Math.max(high,frost*2)+patch*.36?'conifer':'oak'
}

// Fruit trees need unfrozen soil, including the last row of a plot that
// crosses a biome boundary. Other painted crops keep their existing rules.
export function orchardGround(w,[x,z]){
  const id=w.cells?.[key(...hex(x,z))]
  return !barren(id)&&!dryGround(id)&&!frozenGround(id)&&!isWater(id)&&id!==17&&
    (!w.climate||climateAt(w,x,z).cold<.4)
}
