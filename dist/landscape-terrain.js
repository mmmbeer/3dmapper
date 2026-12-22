import {landscapeTints} from './landscape-brushes.js'
import {anchors,segmentAt,patchStrength} from './segments.js'
import {rand,clamp,mix} from './world.js'
import {Color} from './lib/three.module.min.js'

const tints={...landscapeTints}
for(const k in tints)tints[k]=new Color(tints[k])
export const coverage=levels=>levels.slice(1).reduce((n,v,i)=>v?n|1<<i:n,0)

// Work from fixed map coordinates. Each brush receives an independent
// sample, so adding flowers cannot rotate an existing ravine.
export function reliefBrushes(layers,x,z,seed){
  if(!layers)return
  return Object.keys(tints).filter(k=>layers[k]).map(name=>{
    const levels=layers[name],angle=rand(x*50,z*50,seed+name.charCodeAt(0)*131)*Math.PI
    return {name,levels,mask:coverage(levels),a:Math.cos(angle),b:Math.sin(angle)}
  })
}

export function landscapeSample(cell,x,z,rough,detail,step){
  const u=x-cell.x,v=z-cell.z
  if(Math.max(Math.abs(u),.5*Math.abs(u)+.8660254*Math.abs(v))>=.8660254)return
  const i=segmentAt(u,v)
  let rise=0,cut=0,pool=0,weight=0,tint
  for(const {name,levels,mask,a,b} of cell.paints){
    const level=levels[i+1]
    if(!level)continue
    const whole=levels[0],edge=patchStrength(mask,i,u,v)
    const [cx,cz]=anchors[whole?0:i]
    const size=whole?1:.4
    const dx=(u-cx)/size,dz=(v-cz)/size
    const along=dx*a+dz*b,across=dz*a-dx*b
    const r=Math.hypot(along*.96,across*1.13)+rough*.12+detail*.04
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
        const wave=.5+.5*Math.cos(across*(whole?13:6)+along*along*2+rough)
        rise=Math.max(rise,edge*depth*wave**1.5*.28)
        soil=.78+.19*wave
        break
      }
      case 'pond':{
        // A small basin must reach a real vertex on the water plane.
        const px=x-Math.round((cell.x+cx)/step)*step,pz=z-Math.round((cell.z+cz)/step)*step
        const reach=(whole?.49:.22)*[0,.72,1,1.31][level]
        const shore=Math.hypot(px*a+pz*b,(pz*a-px*b)*1.25)*(1+.21*rough+.11*detail)
        const wet=clamp((reach+.105-shore)/.17)
        pool=Math.max(pool,wet*edge)
        soil=clamp((reach+.26-shore)*4)
        break
      }
      case 'bog':soil=.68+.26*rough+.12*detail;break
      case 'ice':soil=.67+.25*rough;break
      default:soil=(.22+.09*level)*(.86+.48*rough+.23*detail)
    }
    if(soil*edge>weight){weight=soil*edge;tint=tints[name]}
  }
  if(weight||rise||cut||pool)return {rise,cut,pool,weight,tint}
}

export function applyLandscape(h,paint){
  if(!paint||h<=0)return h
  const carved=h+paint.rise-Math.min(paint.cut,Math.max(0,h-.048)*.93)
  return mix(carved,-.135,paint.pool**2)
}
