import {outcropSites} from './outcrop-sites.js'
import {unsuitable} from './feature-sites.js'
import {variation,variedSeed} from './feature-variants.js'
import {rand,localSeed,hex,key} from './world.js'
import {segmentAt,anchors} from './segments.js'

// Cluster budgets are per segment. Use an independent, stable random
// stream for each feature and sector, even when the brush spans seven hexes.
const budgets={bog:4,reeds:6,flowers:7,thicket:5,deadwood:2,palms:2,fungi:4,boulders:3,columns:2,ice:3}
const blooms=[0xffb937,0xffeaca,0xff6982,0xc5a2ff,0xfff25e]
export function landscapeScenery(layers,w,k,cx,cz,height,allowed,models,place,density){
  const seed=localSeed(w,k),base=w.cells[k]
  if(layers.cave||layers.crystals||layers.floating)outcropSites(layers,w,k,cx,cz,height,allowed,place,seed)
  const cold=base===5||base===30,ash=base===32
  for(const [kind,budget] of Object.entries(budgets)){
    const levels=layers[kind]
    if(!levels||unsuitable(base,kind))continue
    const salt=seed+kind.charCodeAt(0)*997+kind.length*397
    for(let i=0;i<7;i++){
      const level=levels[i+1]
      if(!level)continue
      const local=variedSeed(salt,variation(w.features?.[k],kind,i))
      const tall=kind==='ice'||kind==='columns'
      const factor=tall?1:[0,.43,1,1.78][level]
      const count=Math.max(1,Math.round(budget*factor*density))
      const [u,v]=anchors[i]
      let done=0
      for(let j=0;j<count*3&&done<count;j++){
        let cursor=0
        const rng=()=>rand(i*257+j,cursor++,local)
        const a=rng()*Math.PI*2,d=.325*Math.sqrt(rng())
        const x=cx+u+Math.cos(a)*d,z=cz+v+Math.sin(a)*d
        if(segmentAt(x-cx,z-cz)!==i||key(...hex(x,z))!==k||!allowed(x,z))continue
        const y=height(x,z)
        if(y<.032)continue
        const turn=rng()*6.28,s=.7+.64*rng()
        const pick=list=>list[Math.floor(rng()*list.length)]
        const plant=(name,tint,r,h=r)=>place(name,tint,x,y-h*.08,z,r,h,r,turn)
        const stone=(tint,r,h)=>place('crag',tint,x,y+h*.26,z,r,h*.61,r*.84,turn)
        done++
        switch(kind){
          case 'flowers':{
            const color=pick(blooms),h=.066*s
            place('trunk',0x5a8527,x,y+h*.4,z,.009,h,.009,turn)
            place('rock',color,x,y+h,z,h*.63,h*.41,h*.59,turn)
            break
          }
          case 'bog':
          case 'reeds':{
            const h=(kind==='bog'?.136:.207)*s
            if(kind==='bog'&&rng()<.36){
              stone(0x416e45,h*.76,h*.42)
              break
            }
            if(models)plant('reeds',pick([0xefe7a6,0xbcd76c,0xcdcc69]),h*1.08,h)
            else for(let b=-1;b<=1;b++)place('trunk',0x92a63b,x+.032*b,y+.43*h,z,.012,h,.012,turn,b*.22)
            break
          }
          case 'thicket':
            if(cold){
              plant('bush',0xabc7cf,.21*s,.125*s)
              stone(0xe6f4ff,.096*s,.11*s)
              break
            }
            if(models)plant(rng()<.5?'bush':'fern',pick([0x89bd54,0xc6e65e,0x649f52]),.24*s,.17*s)
            else stone(pick([0x407e39,0x648837,0x96b63f]),.116*s,.18*s)
            break
          case 'deadwood':
            if(rng()<.65)plant('snag',ash?0x554444:cold?0xccdae3:0xe5d3ba,.31*s)
            else place('trunk',ash?0x392e2d:cold?0x928c88:0x7c583b,x,y+.034,z,.042,.31*s,.042,turn,Math.PI/2)
            break
          case 'palms':plant('featherPalm',pick([0xffffff,0xebffa6]),.41*s);break
          case 'fungi':{
            const h=.102*s
            place('trunk',0xffeed6,x,y+.39*h,z,.019*s,h,.019*s,turn)
            place('rock',pick([0xe35a38,0xff9d42,0xbe4644]),x,y+h*.89,z,.078*s,.053*s,.078*s,turn)
            place('rock',0xffead2,x+.02*s,y+1.32*h,z,.019*s,.011*s,.019*s)
            break
          }
          case 'boulders':{
            const color=ash?pick([0x51454b,0x393941,0x63585b]):cold?pick([0x8495aa,0xacbece,0xc6d6e5]):pick([0xaaa297,0x817774,0x7d8495])
            if(models)plant(pick(['boulder','rockpile','cluster']),color,.245*s,.18*s)
            else stone(color,.119*s,.22*s)
            break
          }
          case 'ice':
          case 'columns':{
            const ice=kind==='ice',h=(ice?.39:.53)*s*[0,.54,1,1.54][level]
            const color=ice?pick([0xc0efff,0x8fdafa,0xe8faff]):ash?pick([0x49454c,0x655a59]):cold?pick([0xb1becd,0x8092a9]):pick([0xb88c67,0xd1ab86,0x9b8576])
            if(models)plant(ice?'ice':'pillar',color,.18*s,h)
            else place(ice?'pine':'trunk',color,x,y+h*.4,z,.093*s,h,.093*s,turn,ice?.23:0)
            break
          }
        }
      }
    }
  }
}
