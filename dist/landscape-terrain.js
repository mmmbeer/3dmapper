import {unsuitable} from './feature-sites.js'
import {variation} from './feature-variants.js'
import {landscapeTints} from './landscape-brushes.js'
import {anchors,segmentAt,patchStrength} from './segments.js'
import {rand,clamp,mix} from './world.js'
import {Color} from './lib/three.module.min.js'

function colors(palette){
  return Object.fromEntries(Object.entries(palette).map(([k,v])=>[k,new Color(v)]))
}
const tints=colors(landscapeTints)
const frozen=colors({ridge:0xa8c5db,ravine:0x6798b8,mesa:0xb9d3dc,crater:0x88adc4,
  pond:0x91d5e1,drifts:0xf6fcff,thicket:0x9eadac,boulders:0xa0afbb,columns:0x889aaa,deadwood:0xabb6bd})
const volcanic=colors({ridge:0x494043,ravine:0x392c31,mesa:0x726063,crater:0x412d2b,
  pond:0x53555b,drifts:0x928680,boulders:0x474448,columns:0x38363e,deadwood:0x423937})

// A single low vertex has no visible area on the flat water surface.
// Select the nearest complete triangle with the mesh's actual diagonal.
// Reject triangles that would spill into an adjacent, unpainted segment.
function pondFloor(x,z,i,pose,step){
  const [u,v]=anchors[i],cx=x+u+pose.ox,cz=z+v+pose.oz
  const a=Math.floor(cx/step),b=Math.floor(cz/step)
  let best=Infinity,vertices
  const inside=([px,pz])=>{
    const dx=px*step-x,dz=pz*step-z
    return Math.max(Math.abs(dx),Math.abs(dx)*.5+.8660254*Math.abs(dz))<.8660254&&segmentAt(dx,dz)===i
  }
  for(let j=a-2;j<=a+2;j++)for(let k=b-2;k<=b+2;k++){
    const diagonal=[[j+1,k],[j,k+1]]
    for(const tip of [[j,k],[j+1,k+1]]){
      const tri=[...diagonal,tip]
      const d=tri.reduce((s,[px,pz])=>s+(px*step-cx)**2+(pz*step-cz)**2,0)
      if(d<best&&tri.every(inside)){vertices=tri;best=d}
    }
  }
  return vertices
}
export const coverage=levels=>levels.slice(1).reduce((n,v,i)=>v?n|1<<i:n,0)

// Work from fixed map coordinates. Each brush receives an independent
// sample, so adding flowers cannot rotate an existing ravine.
export function reliefBrushes(f,x,z,seed,base,step){
  const layers=f?.landscape
  if(!layers)return
  const palette=base===32?volcanic:base===5||base===30?frozen:tints
  return Object.keys(tints).filter(k=>layers[k]&&!unsuitable(base,k)).map(name=>{
    const levels=layers[name],angle=rand(x*50,z*50,seed+name.charCodeAt(0)*131)*Math.PI
    function pose(n){
      // Advance by a large angle even when two random draws would
      // produce nearly identical slopes or shorelines.
      const axis=angle+n*1.19,bearing=angle+n*2.4
      const r=n?(levels[0]?.142:.069):0
      return {a:Math.cos(axis),b:Math.sin(axis),ox:r*Math.cos(bearing),oz:r*Math.sin(bearing),
        stretch:n?1+.16*Math.sin(bearing):1}
    }
    const main=pose(variation(f,name))
    const parts=f.variations?.[name]?.slice(1).map(n=>n?pose(n):main)
    const floor=name==='pond'&&step&&!levels[0]?
      anchors.map((_,i)=>levels[i+1]&&pondFloor(x,z,i,parts?.[i]??main,step)):null
    return {name,levels,mask:coverage(levels),main,parts,floor,color:palette[name]??tints[name]}
  })
}

export function landscapeSample(cell,x,z,rough,detail,step){
  const u=x-cell.x,v=z-cell.z
  if(Math.max(Math.abs(u),.5*Math.abs(u)+.8660254*Math.abs(v))>=.8660254)return
  const i=segmentAt(u,v)
  let rise=0,cut=0,pool=0,weight=0,tint,wetland=0,drift=0
  for(const {name,levels,mask,main,parts,floor,color} of cell.paints){
    const level=levels[i+1]
    if(!level)continue
    const whole=levels[0],edge=patchStrength(mask,i,u,v)
    const {a,b,ox,oz,stretch}=parts?.[i]??main
    const [ax,az]=anchors[whole?0:i]
    const cx=ax+ox,cz=az+oz
    const size=whole?1:.4
    const dx=(u-cx)/size,dz=(v-cz)/size
    const along=dx*a+dz*b,across=dz*a-dx*b
    const r=Math.hypot(along*.96*stretch,across*1.13/stretch)+rough*.12+detail*.04
    const power=[0,.59,1,1.47][level],depth=power*(whole?1:.55)
    const bend=across+.11*Math.sin(5*along)+.11*rough
    const fade=clamp((.93-Math.abs(along))*3)
    let soil=.35
    switch(name){
      case 'ridge':{
        const crest=clamp(1-Math.abs(bend)/.46)*fade
        rise=Math.max(rise,edge*depth*crest*(.67+.15*rough+.09*Math.sin(along*10)))
        soil=crest*.77
        break
      }
      case 'ravine':{
        const trench=clamp(1-Math.abs(bend)/.37)*fade
        cut=Math.max(cut,edge*depth*.51*trench)
        soil=.86*trench
        break
      }
      case 'mesa':{
        const face=clamp((.72-r)*5.7)
        rise=Math.max(rise,edge*depth*.57*face)
        soil=face*(r>.43?.93:.49)
        break
      }
      case 'crater':{
        const rim=clamp(1-Math.abs(r-.51)/.23)
        rise=Math.max(rise,edge*depth*rim*.31)
        cut=Math.max(cut,edge*depth*clamp((.46-r)*4)*.43)
        soil=clamp((.78-r)*4)*(.78+.19*rough)
        break
      }
      case 'drifts':{
        // A narrow periodic wave aliases into isolated points on the
        // .2-unit grid. Bend a broad crest with a longer windward slope.
        const t=across-.19*along*along+.042*Math.sin(3.6*along)+.04*rough
        const width=whole?.26:.51
        const ridge=d=>Math.exp(-((d/(d<0?width*1.42:width))**2))
        const wave=ridge(t)+(whole?.58*ridge(t+.69)+.46*ridge(t-.66):0)
        const apron=clamp((.89-Math.hypot(u,v))/.37)
        const envelope=whole?apron*apron*(3-2*apron):1
        const taper=clamp(1-.76*along*along)
        rise=Math.max(rise,edge*envelope*power*(whole?.208:.088)*wave*taper)
        drift=edge*envelope
        soil=.49+.42*wave
        break
      }
      case 'pond':{
        const px=u-cx,pz=v-cz
        const reach=(whole?.46:.205)*[0,.74,1,1.29][level]
        const shore=Math.hypot((px*a+pz*b)*stretch,(pz*a-px*b)*1.16/stretch)*(1+.17*rough+.06*detail)
        const margin=whole?.32:.16
        const t=clamp((reach+margin-shore)/margin)
        const flat=floor?.[i]?.some(([j,k])=>j===Math.round(x/step)&&k===Math.round(z/step))
        pool=Math.max(pool,flat?1:t*t*(3-2*t)*edge)
        soil=t
        break
      }
      case 'bog':soil=.68+.26*rough+.12*detail;wetland=edge*(.46+.17*level);break
      case 'ice':soil=.67+.25*rough;break
      default:soil=(.22+.09*level)*(.86+.48*rough+.23*detail)
    }
    if(soil*edge>weight){weight=soil*edge;tint=color}
  }
  if(!pool)return weight||rise||cut?{rise,cut,pool,weight,tint,wetland,drift}:undefined
  // Use one still-water level across each basin. A ridge or plateau
  // supports a higher lake than an exposed plain.
  const lift=cell.baseId===3?.45:cell.baseId===15?.64:cell.baseId===28?.23:
    cell.local===3?.27:cell.local===2?.12:0
  const line=Math.max(.048,cell.h+lift-.137)
  return {rise,cut,pool,weight,tint,wetland,line,drift,wet:pool>=.84}
}

export function applyLandscape(h,paint){
  if(!paint||h<=0)return h
  const carved=h+paint.rise-Math.min(paint.cut,Math.max(0,h-.048)*.93)
  if(!paint.pool)return carved
  if(paint.wet)return paint.line
  const t=paint.pool/.84
  const shore=paint.line+.068+.076*(1-t)
  return mix(carved,shore,t*t*(3-2*t))
}
