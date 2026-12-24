import {reliefIndex,sculpt} from './terrain-lines.js'
import {hasReef} from './reef-sites.js'
import {capIslet,palette,woodlandTint} from './ground-colors.js'
import {glacierSurface} from './glacier.js'
import {patchRelief,localRelief,ventShape} from './feature-relief.js'
import {reliefBrushes,landscapeSample,applyLandscape} from './landscape-terrain.js'
import {featureScale} from './peak-levels.js'
import {featureJoins,joinSurface} from './feature-joins.js'
import {forestField} from './forest.js'
import {segmentAt,patchStrength} from './segments.js'
import {ease,snowCover,climateAt,jungleAt,dryGround,frozenGround,treeline,highland} from './climate.js'
import {landform} from './layers.js'
import * as T from './lib/three.module.min.js'
import {brush,center,key,span,root,noise,rand,localSeed,mix,clamp} from './world.js'
import {landscapeScale} from './scale.js'
import {terrainGrade,summitRise,summitPlan,rangeBins,rangeHeight,peakHeight} from './ranges.js'
import {coastPlan,coastBins,binAt} from './coast.js'
import {surfaces,iceId,isWater,lotFloor,wetland as isWetland} from './biomes.js'
export const resolution=320
const N=resolution, stride=N+1, step=span/N
const bankReach=2.2
const C=h=>new T.Color(h)
const steppe=C('#c7bb64')
const granite=C('#a18d79'),shale=C('#61616d')
const basalt=C('#54515b'),cinder=C('#852e22')
const abyss=C('#103469'),reef=C('#22b7ae'),oasis=C('#35bdd0'),bank=C('#9ac556'),slate=C('#686a78')
const sand=C('#ffdc93'), foam=C('#caf9e9'),shallows=C('#46d7cf'),sea=C('#176995'),deep=C('#17588a'),rock=C('#837e87'),snow=C('#f6ffff')
// Only this layer owns the uncarved terrain. Later passes may change the
// displayed mesh, but never write their cuts back into the source field.
export function heightfield(pos,color){
  const base=new Float32Array(pos.count),depthBelow=new Float32Array(pos.count),pond=new Uint8Array(pos.count),drifts=new Uint8Array(pos.count)
  const shoreRock=new Uint8Array(pos.count),shoreDepth=new Float32Array(pos.count)
  const dryColors=new Float32Array(color.array.length),arid=new Float32Array(pos.count)
  // Sample the blended soil, climate and canopy at each trunk position.
  const treeCover=new Float32Array(pos.count),rainCover=new Float32Array(pos.count)
  const lava=new Uint8Array(pos.count),glacial=new Uint8Array(pos.count),snowfield=new Uint8Array(pos.count)
  const frost=new Uint8Array(pos.count),marsh=new Uint8Array(pos.count),savanna=new Uint8Array(pos.count)
  let lines,lineKey
  function prepareLines(w){
    const key=JSON.stringify(w.terrainLines)
    if(key===lineKey)return
    lines=reliefIndex(w.terrainLines,N)
    lineKey=key
  }
  let detailScale,cells=[],seed,world,coast,bins,ranges,woods,joins
  const idx=(q,r)=>(r+25)*96+q+48
  function setCell(q,r,baseId){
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
    return cells[idx(q,r)]={x,z,b,reef:seaCell&&hasReef(world,k),vent,summits,paints:reliefBrushes(f,x,z,seed,baseId,step),shapeLocal,groves:f?.groves,gaps:f?.gaps,baseId,cleared:f?.forest===false,variant:world.variants?.[k]?seed:null,...terrainGrade(shape,baseId),
      temperate:baseId>=23&&![26,27,29,30,33,iceId].includes(baseId),
      lowland:!water&&shape.relief<.25&&b!==15&&b!==16&&!f?.volcano,
      water,depthScale,c,dry,rim,island,scale,local:f?.relief,soil,shade,cold:frozenGround(baseId),
      dx,dz,peak:amplitude}
  }
  const col=C(0)
  function compute(i,j,bedOnly=false){
    const k=j*stride+i,x=pos.getX(k),z=pos.getZ(k)
    const rough=noise(x*2.4,z*2.4,seed)-.5,detail=rand(i,j,seed)-.5
    const m=noise(.56*x,.56*z,seed+30)-.5
    const u=x+.48*m+.17*rough,v=z+.47*(noise(.66*x,.66*z,seed+16)-.5)+.17*detail
    const r=Math.round(v/1.5)
    let depthChange=0,h=0,rr=0,g=0,b=0,sum=0,summitDetail=0,peaks=0,stone=0,relief=0,land=0
    let lavaWeight=0,dunes=0,mesa=0,gullies=0,pack=0,glacier=0,powder=0,temperate=0
    let lowland=0,waterDist2=bankReach**2
    let local=0,narrow=0,wide=0,crest=0,rugged=0,wall=0
    const forest=woods.density(x,z)
    let vent=Infinity,cap=0,rain=0,feature,facet=0
    let painted,tint,tintWeight=0,woodChange=0,wetland=0,grass=0,cliffs=0,shore=0,desert=0,coral=0,pool=0,cold=0,support=0,weightSum=0
    for(let y=r-1;y<=r+1;y++){
      const q=Math.round(u/root-y/2)
      for(let a=q-1;a<=q+1;a++){
        const cell=cells[idx(a,y)]??setCell(a,y,world.cells[key(a,y)]??7)
        const dx=u-cell.x,dz=v-cell.z
        // Use unwarped distance for broad coastal grades.
        const dist2=(x-cell.x)**2+(z-cell.z)**2
        const radial=Math.max(0,1-dist2/5.76)**2
        if(cell.water&&cell.baseId!==17)waterDist2=Math.min(waterDist2,dist2)
        weightSum+=radial
        if(!cell.water)support+=radial
        // Keep the broad color blend, but let lower land take over the
        // grade before the shared edge. Water retains its coastal profile.
        if(!cell.water&&dist2<2.4){
          const w=(1-dist2/2.4)**3*cell.grade
          local+=w;narrow+=w*cell.excess
          if(cell.baseId===3)crest+=w
          if(cell.relief)rugged+=w
          if(cell.baseId===15||cell.baseId===28)wall+=w
        }
        let f=1-(dx*dx+dz*dz)/4.25
        if(f<=0)continue
        f=f*f*f
        sum+=f;h+=cell.h*f;depthChange+=cell.depthScale*f
        if(!cell.water){
          land+=f;wide+=cell.excess*f
          if(cell.lowland)lowland+=f
          const cover=cell.dry||cell.baseId===32?0:forest*(cell.cold?.54:.82)
          rr+=mix(cell.c.r,cell.shade.r,cover)*f
          g+=mix(cell.c.g,cell.shade.g,cover)*f
          b+=mix(cell.c.b,cell.shade.b,cover)*f
        }
        if(cell.baseId===15)cliffs+=f
        if(cell.baseId===16)shore+=f
        if(cell.baseId===32)lavaWeight+=f
        if(cell.baseId===29)dunes+=f
        if(cell.baseId===28)mesa+=f
        if(cell.baseId===27)gullies+=f
        if(cell.baseId===iceId)pack+=f
        if(cell.baseId===30)glacier+=f
        if(cell.baseId===5)powder+=f
        if(cell.temperate)temperate+=f
        if(cell.reef)coral+=f
        if(cell.dry)desert+=f
        if(cell.cold)cold+=f
        if(cell.baseId===11&&!cell.cleared)rain+=f
        if(isWetland(cell.baseId))wetland+=f*(cell.baseId===13?.37:1)
        if(cell.baseId===21)grass+=f
        if(cell.variant!==null){
          const ripple=noise(x*2.1,z*2.1,cell.variant)-.5
          h+=f*ripple*(cell.water?.065:.15)
          if(cell.water)coral+=f*(ripple+.5)*.24
        }
        if(cell.dry&&cell.groves||cell.gaps){
          const dx=x-cell.x,dz=z-cell.z
          if(Math.max(Math.abs(dx),Math.abs(dx)*.5+Math.abs(dz)*root/2)<=root/2){
            const segment=segmentAt(dx,dz),bit=1<<segment
            const mask=cell.groves||cell.gaps
            if(mask&bit){
              tint=cell.groves?cell.shade:cell.soil
              woodChange=patchStrength(mask,segment,dx,dz)*(cell.gaps?-1:1)
              tintWeight=Math.abs(woodChange)*(cell.gaps?.94:cell.dry?.66:cell.cold?.54:.82)
            }
          }
        }
        if(cell.paints&&dist2<1&&!painted)painted=landscapeSample(cell,x,z,rough,detail,step)
        if(cell.summits&&dist2<3){
          const rise=summitRise(cell.summits,x,z)*detailScale.blend
          if(cell.local&&cell.baseId!==3)facet=Math.max(facet,rise*(cell.island?.64:1)/detailScale.featureSize)
          else summitDetail=Math.max(summitDetail,rise)
        }
        for(const patch of cell.shapeLocal.patches){
          const d=Math.hypot((x-patch.x)*patch.stretch,(z-patch.z)/patch.stretch)
          if(d>.52)continue
          if(patch.pool)pool=Math.max(pool,clamp((.34-d)*6))
          else if(!cell.vent)facet=Math.max(facet,patchRelief(patch,d,rough,detail,cell.peak))
        }
        if(cell.b===14){
          // Keep tiny features anchored even when the surrounding sea or sand changes.
          const t=Math.hypot((x-cell.x-cell.shapeLocal.u+.13*m)*.87,z-cell.z-cell.shapeLocal.v+.08*rough)
          pool=Math.max(pool,clamp((.84-t)*2.52))
        }
        if(cell.vent){
          const d=Math.hypot(x-cell.vent.x,z-cell.vent.z)
          if(d<vent){
            vent=d
            feature=cell
          }
          cap=Math.max(cap,cell.rim-2.05*Math.max(0,d-.38)+.23*rough+.12*detail)
        }else if(cell.local){
          const d=Math.hypot(x-cell.x-cell.shapeLocal.dx,z-cell.z-cell.shapeLocal.dz)
          if(d<.76){
            const peak=cell.local===3
            const t=clamp(1-d/(.66+.13*rough+.07*detail))
            const height=(peak?.74*cell.scale:.33)*(cell.island?.64:1)*(.82+.11*cell.shapeLocal.peak)
            facet=Math.max(facet,(1-detailScale.blend)*height*(peak?t**1.16:t*t*(3-2*t)))
          }
        }
        if(cell.relief){
          relief+=f
          if(cell.b===3)stone+=f
          else{
            const dist=Math.hypot(dx-cell.dx,dz-cell.dz)
            peaks=Math.max(peaks,(1-dist*.7)*cell.peak*cell.relief*(cell.summits?1-.8*detailScale.blend:1))
          }
        }
      }
    }
    const bin=binAt(x,z),neighbors=joins.get(bin)
    if(neighbors){
      const shared=joinSurface(neighbors.items,x,z,seed,rough)
      pool=Math.max(pool,shared.pool)
      facet=Math.max(facet,shared.rise)
    }
    if(local){
      h-=Math.max(0,wide-land*narrow/local)
      peaks*=.09+.91*rugged/local
      const ledge=Math.min(1,1.42*wall/local)
      cliffs*=ledge
      mesa*=ledge
    }
    const ridge=ranges.get(bin)
    if(ridge&&land){
      // Taper exposed slopes from the crest down to the sea. A broad
      // land shoulder carries more relief than an isolated headland.
      const shoulder=clamp((support/weightSum-.16)/.84)
      const weight=shoulder*clamp((land/sum-.21)*2)
      const rise=rangeHeight(ridge.items,x,z,seed,rough,local?crest/local:1,detailScale.blend)*weight
      peaks=Math.max(peaks,rise)+.25*Math.min(peaks,rise)
      stone=Math.max(stone,rise*.24)
    }
    if(detailScale.spacing!==1){
      peaks*=detailScale.peakScale
      facet*=detailScale.featureSize
      peaks+=Math.max(.64*summitDetail,summitDetail-.62*peaks)*clamp((land/sum-.35)*2)
    }
    h=h/sum+.13*m+.067*rough+.02*detail+peaks+(rough*.19+detail*.11)*relief/sum
    // Evaluate whole formations in map space, tapered by the same
    // displaced kernel as elevation. Adjacent strokes share a crest.
    if(dunes){
      const wave=Math.cos(5.25*x+2.43*z+3.6*m+.19*rough)
      h+=dunes/sum*(.18*(.5+.5*wave)**1.14-.036)
    }
    if(mesa){
      const t=clamp((mesa/sum-.22+.12*m)/.54)
      h+=t*t*(3-2*t)*(.37-.08*m-.04*rough)
    }
    let strata=0
    if(gullies){
      const cut=Math.abs(noise(x*1.55+.65*m,z*.91,seed+781)-.5)
      h+=gullies/sum*(.49*clamp(cut*4)-.18+.13*rough)
      strata=gullies/sum*(.5+.5*Math.sin(h*27+3*m))
    }
    const drift=land?powder/land:0,frozen=land?glacier/land:0
    // Combine neighboring ice before tapering the edge so no water
    // channels open between tiles. Share the glacier's optical layer.
    const sheet=pack?ease((pack/sum-.14)/.4):0
    glacial[k]=Math.round(255*Math.max(frozen,sheet));snowfield[k]=Math.round(255*drift)
    const iceSheet=glacier&&glacierSurface(x,z,m,rough,seed)
    if(iceSheet)h+=glacier/sum*iceSheet.rise
    arid[k]=desert/sum
    treeCover[k]=clamp(forest+woodChange)*(1-sheet)
    // Coastlines reduce density without changing the soil's climate.
    const dry=land?desert/land:0,ice=land?cold/land:0
    const swampWeight=Math.max(land?wetland/land:0,painted?.wetland??0),open=land?grass/land:0
    const zone=world.climate&&land?climateAt(world,x,z):null
    const polar=zone?.cold??0
    const chill=ice+(1-ice)*polar
    frost[k]=Math.round(255*chill)
    marsh[k]=Math.round(255*swampWeight)
    savanna[k]=Math.round(255*open)
    const cliff=clamp((cliffs/sum-.29)*5)
    h+=cliff*(.94+.17*rough+.085*detail)
    if(pool)h=mix(h,-.085,pool**3)
    // Reshape only the shared face. Preserve the summit, vegetation and
    // neighboring valley. Use the strongest face where two edges meet.
    let face=0,rise=0,contribution=0,bedrock=0,summit=0,islet
    const coastBin=bins.get(bin)
    if(coastBin)for(const part of coastBin.items){
      const dx=x-part.x,dz=z-part.z
      if(part.radius){
        const ca=Math.cos(part.angle),sa=Math.sin(part.angle)
        const t=Math.hypot((dx*ca+dz*sa)/part.radius,(dz*ca-dx*sa)/part.width)
        const d=Math.max(0,t+.19*rough+.12*detail)
        if(d>2.05)continue
        // Raised shoals connect below sea level, with open channels
        // between the irregular emergent peaks.
        h=Math.max(h,-.08-.28*Math.max(0,d-1))
        const top=part.top*(1-d**(part.rocky?1.8:1.35))
        if(top>summit){summit=top;islet=part}
        continue
      }
      const along=dx*part.dx+dz*part.dz+.11*rough+.06*detail
      const across=Math.abs(dx*part.dz-dz*part.dx)
      const mask=clamp((.84-across)*3.1)*clamp((.73-Math.abs(along))*3.2)
      if(mask<=0)continue
      if(part.wet&&!part.bench)bedrock=Math.max(bedrock,mask)
      if(!part.cliff)continue
      // Adjacent faces share their grade at corners. Only the lower
      // shoulder breaks into rock, with a gentler toe below it.
      const weight=mask*clamp((.65-Math.abs(along))*2.4)
      const crest=clamp((.27-along)*1.83)
      const ledge=(crest*crest*(3-2*crest)-.5)*(.11+.26*part.strength)
      face=Math.max(face,weight)
      rise+=weight*ledge
      contribution+=weight
    }
    if(contribution)h+=face*rise/contribution
    // Spread the last descent over the landward side of the hex. Measure
    // from still water without the fine warp, which otherwise makes steep
    // steps. Keep the wet margin and the lowest dry lots in place.
    let bankWeight=0
    if(h>0&&lowland&&waterDist2<bankReach**2){
      const t=clamp((bankReach-Math.sqrt(waterDist2))/1.45)
      bankWeight=t*t*(3-2*t)*clamp((lowland/land-.25)/.75)
      h-=.62*bankWeight*(1-pool)*Math.max(0,h-lotFloor)
    }
    if(summit>0)h=Math.max(h,summit)
    // Keep detail on top of an existing flank from forming a second
    // vertical step where two scales of relief overlap.
    h+=facet*(1-.55*clamp((h-.62)*.95))
    if(painted)h=applyLandscape(h,painted)
    if(feature){
      const mountain=feature.b===3
      const {floor}=feature.vent
      // Start the slope before the diagonal corners of the summit grid.
      // The separate rock collar now encloses the pool between samples.
      const outer=mountain?.46:.41
      if(vent<=outer){
        const depth=mountain?.35:feature.island?.15:.21
        const t=clamp(vent/(mountain?.4:.29))
        h=feature.rim-(vent<=floor?depth*(1-.53*t*t):0)+.042*rough+.02*detail
      }else if(!mountain&&vent<.8){
        const t=clamp((vent-outer)/(.33+.04*rough+.02*detail))
        h=mix(feature.rim+.05*rough,h,t*(1.35-.35*t))
      }else if(mountain&&vent<1.2){
        const apron=clamp((1.2-vent)*2.25)*clamp((land/sum-.42)*2.4)
        const crest=mix(h,Math.max(h,cap),apron)
        h=mix(feature.rim,crest,clamp((vent-outer)*8))
      }
    }
    if(sheet)h=mix(h,surfaces[iceId].level+.008*rough+.004*detail,sheet)
    const hit=lines?.get(k)
    const cut=hit&&sculpt(hit,h,rough,detail)
    if(cut){
      h=cut.h
      treeCover[k]*=h>0?1-cut.stone:0
      if(h<=0)glacial[k]=snowfield[k]=marsh[k]=savanna[k]=0
    }
    const patch=land&&h>.5?noise(x*1.8,z*1.8,seed+831)-.5:0
    const altitude=h+Math.max(0,h-.69)*detailScale.snowLift*clamp(stone*4)*(vent<.8?0:1)
    const high=highland(altitude,patch),growth=treeline(altitude,patch)
    const humid=jungleAt(world,x,z,zone?.warm,treeCover[k],swampWeight)
    const jungle=Math.max(rain/sum*(1-polar),humid*Math.max(0,(land-desert-cold-grass-temperate)/sum))*(1-high)
    rainCover[k]=jungle
    // Let the hot seams fade before reaching a neighboring summit.
    // Keep the full mask when a peak is painted on the lava field itself.
    const crust=clamp(lavaWeight/sum)*(1-sheet)*(1-(painted?.pool??0))*(1-.68*(painted?.drift??0))
    const exposed=clamp((h-1)*1.4)*clamp(1.65-2*crust)
    lava[k]=Math.round(255*crust*(1-exposed))
    let light=1+m*.26+rough*.09+detail*.055
    shoreRock[k]=0
    shoreDepth[k]=-h
    pond[k]=painted?.wet&&h>0?1:0
    drifts[k]=h>.05&&!pond[k]?Math.round(255*Math.max(dunes/sum,painted?.drift??0)):0
    if(pond[k]){
      col.copy(deep).lerp(shallows,.18+.38*(drift+frozen)+.14*rough)
      glacial[k]=snowfield[k]=marsh[k]=lava[k]=0
    }else if(h<=0){
      h*=1+depthChange/sum
      col.copy(sea).lerp(shallows,clamp((h+.42)*2.65)**2.2).lerp(foam,clamp((h+.063)*13))
      col.lerp(abyss,clamp((-.44-h)*5.3))
      if(coral)col.lerp(reef,clamp(coral/sum*1.2)*(.72+rough*.46))
      if(pool)col.lerp(oasis,.88)
      col.lerp(deep,clamp((Math.max(Math.abs(x),Math.abs(z))-19)/12))
      light=1+.17*(noise(x*.31,z*.31,seed+51)-.5)+.065*m+.06*detail
    }else{
      if(land)col.setRGB(rr/land,g/land,b/land)
      else col.copy(palette[17])
      // Apply climate after segment paint, before bank, rock and snow masks.
      if(tint)col.lerp(tint,tintWeight)
      if(painted?.tint)col.lerp(painted.tint,painted.weight)
      if(dry&&dry<1)col.lerp(steppe,1.45*Math.sqrt(dry)*(1-dry)*(1-ice))
      if(jungle)col.lerp(palette[11],jungle*.92*growth)
      if(chill)col.lerp(palette[12],(1-ice)*chill*.86)
      if(high&&forest)col.lerp(palette[10],high*treeCover[k]*(1-dry)*.46)
      if(pool)col.lerp(bank,clamp(pool*2.5))
      if(facet>.18)col.lerp(rock,clamp((facet-.18)*3.45))
      if(stone>0)col.lerp(rock,clamp((h-1-treeCover[k]*growth*(1-dry)*.6)*2)*clamp(stone*5))
      // Expose bands of warmer rock and darker shale through the alpine turf.
      if((stone||facet)&&h>1){
        const exposed=clamp((h-1)*1.28)*clamp(stone*4+facet*2)
        const band=clamp(.44+1.3*m+.58*rough+.32*patch+.34*dry)
        col.lerp(shale,exposed*(1-band)*.78).lerp(granite,exposed*band*.82)
      }
      const snowWeight=snowCover(altitude,zone?.warm,chill,dry,.28*rough+.14*detail+.18*patch)
      if(snowWeight)col.lerp(snow,snowWeight)
      // Painted snow follows the soil even below the climate snowline.
      if(drift&&facet)col.lerp(snow,clamp(1.65*drift)*clamp(4*facet)*(.83+.19*rough))
      if(crust){
        const ash=clamp((crust-.085)*1.62)*(1-exposed)
        col.lerp(basalt,ash).lerp(palette[32],ash*clamp(.52+rough+m))
        light*=1+ash*(.51*rough+.23*detail-.27)
      }
      if(strata)col.lerp(granite,strata*.5)
      if(frozen)col.lerp(palette[30],frozen*(.23+.31*iceSheet.fissure))
      if(cliffs)col.lerp(slate,clamp(cliffs/sum*4)).lerp(palette[8],clamp((h-1.27)*6)*.7)
      if(islet)col.copy(islet.rocky?rock:palette[17])
      const stoneCoast=Math.max(bedrock,clamp((cliffs+shore)*3/sum),islet?.rocky?1:0)
      shoreRock[k]=Math.round(255*Math.max(stoneCoast,sheet))
      col.lerp(slate,face*.68)
      const beachHeight=h/(1-.4*bankWeight)
      col.lerp(sand,clamp((.267-beachHeight)*9)*(1-stoneCoast)*(1-pool)*(1-.96*swampWeight)*(1-clamp(drift+frozen)))
      col.lerp(slate,stoneCoast*clamp((.44-h)*4)).lerp(foam,clamp(1-h*23))
      if(sheet)col.lerp(palette[iceId],clamp(1.4*sheet)).lerp(snow,sheet*(.23+.35*m+.1*rough))
      if(islet?.cap)capIslet(col,islet,summit,fields,k)
      if(feature)vent*=.44/feature.vent.radius
      if(vent<1.1){
        // Let snow and local stone break through the ash on the shoulders.
        const ash=clamp((.88-vent+.33*rough+.13*detail)*2.25)
        col.lerp(basalt,ash).lerp(cinder,clamp((.39-vent)*8))
      }
    }
    if(cut){
      shoreRock[k]=Math.max(shoreRock[k],Math.round(255*cut.coast))
      if(h>0&&!pond[k]){
        const band=.5+.5*Math.sin(h*29+m*2.8+rough*.7)
        col.lerp(granite,cut.stone*(.57+.28*band)).lerp(shale,cut.stone*(.42-.26*band))
        light*=1-.21*cut.shade+.11*cut.stone*(band-.5)
      }
    }
    col.multiplyScalar(light)
    depthBelow[k]=pond[k]?.14:-h
    base[k]=Math.max(0,h)
    if(!bedOnly)pos.setY(k,base[k])
    // Keep any overlay already applied by a bank, lake or road.
    const offset=3*k
    if(!bedOnly||pos.getY(k)===0&&color.array[offset]===dryColors[offset]&&
      color.array[offset+1]===dryColors[offset+1]&&color.array[offset+2]===dryColors[offset+2]){
      color.setXYZ(k,col.r,col.g,col.b)
    }
    col.toArray(dryColors,k*3)
  }
  // Probe settlement centers without touching the visible or worker mesh.
  function probe(w){
    prepareLines(w)
    cells=[];world=w;seed=w.seed
    woods=forestField(w);joins=featureJoins(w)
    detailScale=landscapeScale(w);ranges=rangeBins(w);bins=coastBins(coastPlan(w))
    return {getY(k){
      compute(k%stride,Math.floor(k/stride))
      return base[k]
    }}
  }
  function update(w,changes,edited,bedOnly=false,coverChanges){
    prepareLines(w)
    const nextCoast=coastPlan(w)
    // Explicit Water can cover a procedurally placed islet, or cause
    // one to move. That changes land and needs the regular rebuild.
    if(bedOnly&&JSON.stringify(coast?.islets)!==JSON.stringify(nextCoast.islets))return false
    world=w;seed=w.seed
    // Local depth needs the current indexes. A worker failure needs a full rebuild.
    if(!bins&&bedOnly){bins=coastBins(coast);ranges=rangeBins(w)}
    else if(!bins)changes=undefined
    const previous=bins,previousRanges=ranges
    if(!bedOnly||!cells.length){
      woods=forestField(w)
      joins=featureJoins(w)
    }
    if(!bedOnly){
      detailScale=landscapeScale(w)
      ranges=rangeBins(w)
      coast=nextCoast
      bins=coastBins(coast)
    }
    if(!changes||!cells.length){
      for(let r=-23;r<=23;r++)for(let q=-34;q<=34;q++)setCell(q,r,w.cells[key(q,r)]??7)
    }
    if(!changes){
      for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)compute(i,j)
    }else{
      // The worker diffs the automatic water shelf too. Only adjacent
      // relief and vents depend on whether this cell became an island.
      const affected=new Map()
      for(const [q,r] of changes)for(const c of brush(q,r,1)){
        const k=key(...c)
        if(c[0]===q&&c[1]===r||!bedOnly&&(!edited&&isWater(w.cells[k]??7)||w.features?.[k]?.volcano||w.features?.[k]?.relief))affected.set(k,c)
      }
      for(const [k,[q,r]] of affected)setCell(q,r,w.cells[k]??7)
      const dirty=new Set()
      function mark(x,z,size){
        for(let j=Math.max(0,Math.floor((z+32)/step));j<=Math.min(N,Math.ceil((z+32+size)/step));j++)
        for(let i=Math.max(0,Math.floor((x+32)/step));i<=Math.min(N,Math.ceil((x+32+size)/step));i++)dirty.add(j*stride+i)
      }
      for(const [q,r] of affected.values()){
        const [x,z]=center(q,r)
        mark(x-2.7,z-2.7,5.4)
      }
      // A new connection may divert a ridge farther away than the brush.
      if(!bedOnly)for(const [old,next] of [[previous,bins],[previousRanges,ranges]]){
        for(const [k,bin] of old)if(!next.has(k))mark(bin.x,bin.z,2)
        for(const [k,bin] of next){
          const prev=old.get(k)?.signatures
          if(prev?.length!==bin.signatures.length||bin.signatures.some((s,i)=>s!==prev[i]))mark(bin.x,bin.z,2)
        }
      }
      for(const k of dirty){
        if(bedOnly&&shoreDepth[k]<=0)continue
        const trees=treeCover[k],rain=rainCover[k],dry=arid[k]
        const cold=frost[k],swamp=marsh[k],open=savanna[k]
        compute(k%stride,Math.floor(k/stride),bedOnly)
        if(coverChanges&&(trees!==treeCover[k]||rain!==rainCover[k]||dry!==arid[k]||
          cold!==frost[k]||swamp!==marsh[k]||open!==savanna[k]))coverChanges.add(k)
        edited?.add(k)
      }
    }
    if(!bedOnly)pos.needsUpdate=true
    color.needsUpdate=true
    return {coast,vents:cells.filter(cell=>cell?.vent).map(cell=>cell.vent)}
  }
  const fields={base,depthBelow,pond,drifts,shoreDepth,shoreRock,dryColors,arid,treeCover,rainCover,frost,marsh,savanna,lava,glacial,snowfield}
  // Only a worker needs the old spatial indexes for incremental generation.
  function adopt(w,data,renderOnly=false){
    if(!data.indices)for(const [name,array] of Object.entries(fields))array.set(data[name])
    cells=[];coast=data.coast;woods=undefined
    detailScale=landscapeScale(w)
    ranges=renderOnly?null:rangeBins(w)
    bins=renderOnly?null:coastBins(coast)
  }
  return {update,adopt,probe,fields,...fields,get forest(){return woods}}
}
