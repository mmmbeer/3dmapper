import {caveMask} from './feature-sites.js'
import {variation,variedSeed} from './feature-variants.js'
import {anchors,segmentAt} from './segments.js'
import {rand,hex,key} from './world.js'
import {landscapeScale} from './scale.js'

const gems=['crystalA','crystalB','crystalC','crystalD','crystalE','crystalF']
const veins=[0xd599ff,0x76eaff,0x9aaaff,0x86ffdc,0xff9dd7,0xffd580]
const stone=base=>[5,30].includes(base)?0xddefff:[4,9,27,29].includes(base)?0xffcb94:base===32?0x9b8799:0xe1d9cb

// A whole brush places a single cave on the best exposed slope. Individual
// segments can each carry an entrance, including on a small painted hill.
function entrance(points,height,allowed,place,base,whole,scale){
  let best
  for(const p of points){
    const {x,y,z,r,level}=p
    const width=Math.min((whole?.42:.27)*[0,.73,1,1.24][level]*(.93+.14*r(8)),(whole?.57:.38)/scale)
    const d=width*scale*.32
    const dx=height(x-d,z)-height(x+d,z),dz=height(x,z-d)-height(x,z+d)
    const grade=Math.hypot(dx,dz)/(2*d)
    const turn=grade>.08?Math.atan2(dx,dz):(r(6)-.5)*1.7
    const u=Math.sin(turn),v=Math.cos(turn)
    const front=height(x+d*u,z+d*v),back=height(x-d*u,z-d*v)
    if(!allowed(x+d*u,z+d*v)||front<.03)continue
    // Favor a continuous face with rock above the roof and a clear
    // downhill approach. Penalize ridgelines and cross-slope ledges.
    const support=Math.min(back-y,y-front)/d
    const cross=Math.max(Math.abs(height(x+d*v,z-d*u)-y),Math.abs(height(x-d*v,z+d*u)-y))/d
    const score=Math.min(support,1.15)-.55*cross-.42*Math.max(0,grade-1.6)+.55*v+.43*r(7)+.28*p.distance
    if(!best||score>best.score)best={...p,score,turn,width,grade}
  }
  if(!best)return
  const {x,y,z,turn,width,grade,r}=best
  // The arch sits behind the cut face. Shorten its downhill footprint
  // on steep slopes so the sill never projects out like a balcony.
  const depth=width*Math.min(.54,.56/Math.max(.1,grade))
  place(r(9)<.5?'caveA':'caveB',stone(base),x,y-width*.438,z,width,width*.55,depth,turn)
}

export function outcropSites(layers,w,k,cx,cz,height,allowed,place,seed){
  const base=w.cells[k],f=w.features[k],scale=landscapeScale(w).size
  const salt=seed+Math.imul(Math.round(cx*100),311)+Math.imul(Math.round(cz*100),1723)
  for(const kind of ['cave','crystals','floating']){
    const levels=layers[kind]
    if(!levels)continue
    const mask=kind==='cave'?caveMask(base,f):127
    const whole=levels[0]
    const candidates=[]
    for(let i=0;i<7;i++){
      const level=levels[i+1]
      if(!level||!(mask&1<<i))continue
      const [u,v]=anchors[i]
      const local=variedSeed(salt+kind.length*977,variation(f,kind,i))
      const points=[]
      for(let j=0;j<10;j++){
        const r=n=>rand(i*31+j,n,local)
        const angle=r(0)*Math.PI*2,d=.235*Math.sqrt(r(1))
        const x=cx+u+d*Math.cos(angle),z=cz+v+d*Math.sin(angle)
        if(segmentAt(x-cx,z-cz)!==i||key(...hex(x,z))!==k)continue
        const y=height(x,z)
        if(y<.032||!allowed(x,z))continue
        const site={x,y,z,level,r,distance:Math.hypot(x-cx,z-cz),i}
        if(kind==='cave'){
          points.push(site)
          continue
        }
        candidates.push(site)
        break
      }
      if(kind==='cave'){
        if(levels[0])candidates.push(...points)
        else entrance(points,height,allowed,place,base,false,scale)
      }
    }
    if(kind==='cave'){
      if(levels[0])entrance(candidates,height,allowed,place,base,mask===127&&levels.slice(1).every(Boolean),scale)
      continue
    }
    const fixed=kind==='crystals'?f.crystalCount:f.floatingCount
    if(whole){
      // Mix the saved variation and location. Alternate parity so repainting
      // always changes the random count when all four sites are clear.
      const roll=variation(f,kind),id=kind.length
      const parity=(Math.floor(rand(11,id,salt)*2)+roll)%2
      const count=fixed??1+parity+2*Math.floor(rand(12,id,variedSeed(salt,roll))*2)
      const level=levels.slice(1).find(Boolean)
      const pinned=p=>f.variations?.[kind]?.[p.i+1]||p.level!==level
      const rank=p=>pinned(p)?2:!p.i?1:p.r(10)
      // Prefer clear sites and preserve later, individual segment edits.
      candidates.sort((a,b)=>rank(b)-rank(a))
      while(candidates.length>count&&!pinned(candidates.at(-1)))candidates.pop()
    }
    for(const [j,{x,y,z,level,r}] of candidates.entries()){
      const main=whole&&j===0
      const turn=r(3)*Math.PI*2
      if(kind==='crystals'){
        const h=(main?.83:.48)*(.78+.4*r(4))*[0,.64,1,1.45][level]
        // A and B are multi-spire clusters. Exact counts use single meshes.
        const model=whole&&!fixed?gems[Math.floor(r(6)*(main?2:gems.length))]:gems[2+Math.floor(r(6)*4)]
        const cluster=model==='crystalA'||model==='crystalB'
        const width=h*((cluster?.51:.32)+.12*r(5))
        const color=veins[Math.floor(r(7)*veins.length)]
        place(model,color,x,y-.105*h,z,width,h,width*.92,turn)
        continue
      }
      const width=(main?.56:whole?.24:.38)*(.82+.34*r(4)),h=width*(.82+.53*r(5))
      let ground=y
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4,d=width*.48*scale
        ground=Math.max(ground,height(x+d*Math.cos(a),z+d*Math.sin(a)))
      }
      const gap=[0,.19,.49,.9][level]+.22*r(6)
      // scenery.js scales all offsets about y, including our clearance.
      const bottom=y+(ground-y)/scale+gap
      place('floating',stone(base),x,bottom,z,width,h,width*(.68+.35*r(7)),turn)
    }
  }
}
