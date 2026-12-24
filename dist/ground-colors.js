import {Color} from './lib/three.module.min.js'
import {iceId,surfaces,wetland as isWetland} from './biomes.js'
import {dryGround,frozenGround} from './climate.js'

const C=h=>new Color(h)
export const palette=surfaces.map(b=>C(b.tint))
const scrub=C('#c59b50'),woodland=C('#92983f'),swamp=C('#418563')
export function woodlandTint(id){
  if(dryGround(id))return scrub
  if(frozenGround(id))return palette[10]
  if(id===21)return woodland
  if(isWetland(id))return swamp
  if(id===25)return palette[25]
  if(id===11)return palette[11]
  return palette[1]
}

// An offshore summit sits beyond the reach of the mainland's soil blend.
// Keep the coastline geometry and replace its beach up to the waterline.
const blueShadow=C('#95b6cc')
export function capIslet(col,part,top,fields,k){
  const snow=part.cap==='snow',rise=top/part.top
  fields.frost[k]=255
  fields.glacial[k]=snow?0:255
  fields.snowfield[k]=snow?255:0
  fields.treeCover[k]=fields.rainCover[k]=0
  if(snow){
    col.copy(blueShadow).lerp(palette[5],Math.min(1,(part.rocky?1.45:1.8)*rise+.22))
  }else{
    fields.shoreRock[k]=255
    col.copy(palette[iceId]).lerp(palette[5],.48*rise)
  }
}

const steppe=C('#c7bb64')
const granite=C('#a18d79'),shale=C('#61616d')
const basalt=C('#54515b'),cinder=C('#852e22')
const abyss=C('#103469'),reef=C('#22b7ae'),oasis=C('#35bdd0'),bank=C('#9ac556'),slate=C('#686a78')
const sand=C('#ffdc93'), foam=C('#caf9e9'),shallows=C('#46d7cf'),sea=C('#176995'),deep=C('#17588a'),rock=C('#837e87'),snow=C('#f6ffff')
export const surfaceColors={steppe,granite,shale,basalt,cinder,abyss,reef,oasis,bank,slate,sand,foam,shallows,sea,deep,rock,snow}
