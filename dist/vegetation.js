import {anchors,localSegment} from './segments.js'
import {coverAt,climateAt} from './climate.js'
import {landform,wooded} from './layers.js'
import * as T from './lib/three.module.min.js'
import {surfaces,isWater} from './biomes.js'
import {center,rand,hex,key,localSeed,clamp,noise} from './world.js'
const pines=['#1c6950','#28794a','#165d4a','#358a4e','#196954','#509944']
const oak=['#88bb36','#bace45','#6ba93c','#669f2d','#e5ad39']
const stones=['#858682','#a7a399','#73767c','#646970']

export function vegetation({w,height,trail,models,place,reserved,allowed,wetAt,cover,channels,coast,network}){
  const color=new T.Color()
  let serial=0,seed=w.seed
  const rng=()=>rand(seed,serial++,155)
  const choose=arr=>arr[Math.floor(rng()*arr.length)]
  function tree(x,y,z,size,conifer,ice){
    if(models){
      const name=ice?'snow':conifer?(rng()<.47?'pine':'fir'):'oak'
      const width=size*(conifer?.57:.76)
      const tint=conifer?choose([0xffffff,0xb2e3f2,0xedffc7]):choose([0xffffef,0xdeffc9,0xffccaf])
      place(name,tint,x,y-size*.087,z,width,size*(conifer?1.14:1.02),width,rng()*6)
      return
    }
    place('trunk',0x71452c,x,y+size*.18,z,size*.058,size*.59,size*.058)
    if(conifer){
      const shade=choose(pines)
      for(let i=0;i<3;i++){
        const wide=size*(.33-.058*i),tint=ice&&i>0?'#ebfaff':color.set(shade).multiplyScalar(.79+i*.21).getHex()
        place('pine',tint,x,y+size*(.46+i*.205),z,wide,size*(.54-i*.045),wide,i*.55)
      }
    }else{
      place('rock',choose(oak),x,y+size*.56,z,size*.355,size*.43,size*.365,rng()*6,rng()*.6)
    }
  }
  function palm(x,y,z,size){
    if(models){
      const angle=rng()*6
      place('palm',0xffffff,x,y-.052,z,size*.91,size*1.04,size*.66,angle)
      place('palm',0xeeffce,x,y-.055,z,size*.73,size*.76,size*.69,angle+2.4)
      place('fern',0xf4ffbf,x,y-.024,z,size*.51,size*.25,size*.48,angle)
      return
    }
    place('trunk',0xa06b36,x,y+size*.27,z,.04*size,.73*size,.04*size)
    for(let j=0;j<6;j++){
      const a=j*Math.PI/3
      place('rock',j%2?0x3a963e:0x83b839,x+Math.cos(a)*size*.155,y+size*.60,z+Math.sin(a)*size*.155,
        .26*size,.048*size,.09*size,-a,(j%2?-.24:.28))
    }
  }

  riverPalms()
  scatterCells()
  shoreline()

  function riverPalms(){
    // Use the actual channel banks for riparian palms, not a global moisture guess.
    const palms=[]
    for(const {samples} of channels){
      const [a,b]=samples
      if(!b||a.h<.1||a.h>.76)continue
      const t=rand(Math.round(a.x*80),Math.round(a.z*80),w.seed)
      if(t>.24)continue
      const d=(.29+a.width*.78)*(t>.12?1:-1)/(Math.hypot(a.x-b.x,a.z-b.z)||1)
      const x=a.x+(a.z-b.z)*d,z=a.z+(b.x-a.x)*d,y=height(x,z)
      if(![4,9,13,14].includes(w.cells[key(...hex(x,z))])||y<.19||!allowed(x,z))continue
      if(wetAt(x,z)<.16||climateAt(w,x,z).cold>.48)continue
      if(palms.some(([u,v])=>Math.hypot(x-u,z-v)<.63))continue
      palms.push([x,z]);palm(x,y,z,.33+t*.38)
    }
  }

  function scatterCells(){
    const clipped=Object.values(w.features??{}).some(f=>f.gaps||f.groves)
    // Candidates from adjacent cells can cross the boundary. Test the trunk
    // against the actual patch, including holes in a full-size forest.
    function customCover(x,z){
      if(!clipped)return false
      const k=key(...hex(x,z)),f=w.features?.[k]
      return (f?.gaps||f?.groves)&&(f.gaps|f.groves)&(1<<localSegment(k,x,z))
    }
    for(const k of Object.keys(w.cells))scatterCell(k)

    function scatterCell(k){
      const feature=w.features?.[k],forest=wooded(w,k),volcano=feature?.volcano
      const id=feature?.relief||volcano?w.cells[k]:landform(w,k)
      if(isWater(id)&&id!==20)return
      const [q,r]=k.split(',').map(Number)
      const [cx,cz]=center(q,r)
      seed=rand(q,r,localSeed(w,k)+24)*2**31|0;serial=0
      if(id===20){
        const start=rng()*6,amount=7+Math.floor(rng()*7)
        for(let i=0;i<amount;i++){
          const a=start+i*.42,r=.21+rng()*.58
          const x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r
          if(height(x,z)>.005||!allowed(x,z))continue
          const tint=choose([0xfa745b,0xf8ad64,0xbf5c86,0xff897b,0xfbca88])
          if(models){
            // Fairway has no dedicated reef asset. Use the leafless branch
            // silhouettes for coral fans and nest them in a low rock shelf.
            place('rockpile',0x48a9a1,x,-.039,z,.31,.10,.26,a)
            place('branch',tint,x,.013,z,.25,.19+rng()*.12,.24,rng()*6)
            place('bush',tint,x-.036,.015,z,.115,.119,.134,a)
            place('thorn',tint,x+.073,.013,z,.173,.162,.16,a)
            continue
          }
          place('rock',0x3a9998,x,.01,z,.167,.061,.145,rng()*3)
          for(let j=-1;j<=1;j++)place('trunk',tint,x+j*.054,.072,z,.032,.13+rng()*.1,.032,0,-j*.43)
        }
        return
      }
      if(id===17)return
      const {jungle:rain,cold}=coverAt(w,k,cx,cz)
      if(feature?.groves||feature?.pools){
        const original=seed
        for(const [i,[dx,dz]] of anchors.entries()){
          const bit=1<<i,pool=feature.pools&bit
          if(!pool&&!(feature.groves&bit))continue
          // Independent seeds keep every other patch fixed during a stroke.
          seed=original;serial=1100+i*100
          const phase=rng()*6
          let planted=0
          for(let j=0;j<12&&planted<3;j++){
            const a=phase+j*2.4,d=pool?.29+.06*rng():.15+.068*rng()
            const x=cx+dx+Math.cos(a)*d,z=cz+dz+Math.sin(a)*d,y=height(x,z)
            if(y<.12||y>2.08||!allowed(x,z))continue
            if(volcano&&Math.hypot(x-cx,z-cz)<(id===3?.82:.57))continue
            if(feature.peaks&bit&&d<.18)continue
            if(pool&&cold<.5)palm(x,y,z,.28+.08*rng())
            else{
              const snowy=w.cells[k]===5||cold>.56
              tree(x,y,z,.34+.12*rng(),snowy||y>1.17||rng()<.18,snowy)
            }
            planted++
          }
        }
        seed=original;serial=0
      }
      if(id===14){
        for(let i=0;i<5;i++){
          const a=i*1.257+.23*rng(),d=.59
          const x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d,y=height(x,z)
          if(y>.105&&allowed(x,z)){
            if(cold>.5)tree(x,y,z,.43,true,true)
            else palm(x,y,z,.49+.17*rng())
          }
        }
        if(!forest)return
      }
      const mountain=id===3
      const amount=cover?20:Math.max(forest?17:surfaces[id].count,Math.round(19*rain),Math.round(8*cold))
      const distribution=seed
      for(let i=0;i<amount;i++){
        // Stable candidates keep a change in one patch from reshuffling its
        // neighbors. The density at the candidate controls the species mix.
        seed=distribution;serial=32*i
        const x=cx+(rng()-.5)*1.87,z=cz+(rng()-.5)*1.65,y=height(x,z)
        if(y<.12||volcano&&Math.hypot(x-cx,z-cz)<(mountain?.82:.57))continue
        if(feature?.relief===3&&Math.hypot(x-cx,z-cz)<.31)continue
        const a=rng(),patch=noise(x*1.8,z*1.8,w.seed+831)-.5
        const canopy=cover?cover.trees(x,z):Number(forest)
        const dry=cover?cover.dry(x,z):Number(id===4||id===9)
        const polar=w.climate?climateAt(w,x,z).cold:0
        const tropical=cover?cover.rain(x,z):rain
        const trees=clamp(canopy*(1.09+.5*patch)*(1-.48*dry)*(1-.78*polar))
        const high=clamp((2.08-y+.25*patch)/.62)
        let species
        if(i<19&&rng()<tropical*high*(1-.7*dry))species=11
        else if(i<17&&rng()<trees*high)species=id===11?11:
          w.cells[k]===5||id===10||y>1.23+patch*.36||polar>.46?10:1
        else if(i<8&&rng()<polar)species=12
        else if(i<(mountain?5:forest?1:surfaces[id].count)){
          if(forest&&id!==3)continue
          species=id
          if([0,2,4,9].includes(id))species=rng()<dry?4:0
        }else continue
        if(mountain&&(y>1.96||a<.18))species=3
        if(!allowed(x,z)||customCover(x,z))continue
        const size=.55+rng()*.24
        const s=[1,10,11].includes(species)?size*(.69+.31*Math.max(trees,tropical))*(.78+.22*high):size
        if(species===11||species===21){
          if(species===11&&network.nearest([x,z],.5))continue
          const jungle=species===11,tint=jungle?choose([0x19744a,0x399a43,0x136448,0x57ae48]):0x84952e
          const tall=s*(jungle?.95:.82)
          if(models){
            const w=tall*(jungle?.93:1.12)
            place('canopy',jungle?choose([0xcaffd7,0xe4fffa,0xffffff]):0xffdd95,x,y-.08,z,w,tall*(jungle?1.22:.88),w*.86,rng()*6)
            if(jungle&&a<.33)place('fern',0xffffff,x+.06,y-.02,z,s*.63,s*.28,s*.63,rng()*6)
            continue
          }
          place('trunk',0x76502f,x,y+tall*.32,z,.047,tall*.85,.047)
          place('rock',tint,x,y+tall*.77,z,tall*.43,tall*(jungle?.38:.155),tall*.41,rng()*6)
          if(jungle&&a<.3)palm(x+.07,y,z,s*.85)
        }else if(species===13||species===12){
          const green=species===13
          if(green&&a<.22)palm(x,y,z,s*.52)
          else if(models){
            if(green&&a>.86)place('willow',0xffffff,x,y-.18*s,z,.63*s,.95*s,.66*s,rng()*6)
            else place('bush',green?0x689332:choose([0xb9ad63,0x899365,0xab6946,0xcbd9d2]),x,y-.035,z,.39*s,.25*s,.34*s,rng()*6)
          }
          else place('rock',green?0x648e37:choose([0xb8ae73,0x748469,0xb2744d,0xdde5dd]),x,y+.025,z,.17*s,.112*s,.14*s)
        }else if(species===15||species===16){
          if(models){
            if(species===15){
              const dx=height(x+.18,z)-height(x-.18,z),dz=height(x,z+.18)-height(x,z-.18)
              const rise=Math.hypot(dx,dz),angle=Math.atan2(dx,dz)
              const h=s*(.5+Math.min(.87,rise))
              place(a<.22?'pillar':'cliff',choose(stones),x,y-h*.64,z,s*.73,h,s*.39,angle)
            }else place(a<.45?'cluster':'rockpile',choose(stones),x,y-.14*s,z,s*.67,s*.35,s*.53,rng()*6)
            continue
          }
          const radius=s*(species===15?.265:.21)
          place('crag',choose(stones),x,y,z,radius,radius*(species===15?1.7:.85),radius*.92,rng()*6,rng())
        }else if(species===4||species===9){
          if(a>.45)continue
          if(models){
            if(a<.17)place('thorn',0x8d592d,x,y-.04,z,.4*s,.54*s,.35*s,rng()*6)
            else place('fern',0xffedb3,x,y-.032,z,.48*s,.35*s,.48*s,rng()*6)
            continue
          }
          place('trunk',0x629446,x,y+.24*s,z,.074*s,.65*s,.074*s)
          place('trunk',0x82ae47,x+.092*s,y+.26*s,z,.048*s,.29*s,.048*s,-.2,-.52)
        }else if(species===3||a<.09){
          const radius=s*(species===3?.35:.15)
          if(models){
            const snowy=y>2
            place(snowy&&a<.29?'ice':'boulder',snowy?0xe6f4fc:choose(stones),x,y-radius*.94,z,radius*1.92,radius*1.65,radius*1.69,rng()*6)
            continue
          }
          place('crag',y>2?'#f7fcff':choose(stones),x,y,z,radius,radius*.96,radius*.87,rng()*6,rng())
        }else if(species===6){
          if(models){
            place('reeds',0xffffff,x,y-.018,z,.225*s,.29*s,.225*s,rng()*6)
            continue
          }
          for(let m=-1;m<=1;m++)place('trunk',0x61722c,x+m*.06,y+.085*s,z,.015,s*.22,.015,0,m*-.23)
        }else if(species!==0){
          tree(x,y,z,s*(species===1||species===8?.96:.84),species===5||species===10||[1,8].includes(species)&&rng()>.16||species===2&&rng()>.54,species===5||species===10&&y>1.19)
        }
      }
      serial=720
      for(let i=0;i<14;i++){
        let x=cx+rng()*2-1,z=cz+rng()*2-1,y=height(x,z)
        if(trail(x,z)||reserved(x,z))continue
        if(y<.185){
          if(rng()<(id===16||id===15?.84:.38)){
            const s=.035+rng()**3*.16
            if(models){
              place(s>.19?'rockpile':'boulder',choose(stones),x,y-s*.47,z,s*2.1,s*(rng()+.97),s*1.7,rng()*6)
              continue
            }
            place('crag',choose(stones),x,y,z,s,s*(rng()+.54),s*.8,rng()*6,rng())
          }
        }else if(wetAt(x,z)>.32&&allowed(x,z)){
          if(models)place('reeds',0xcded89,x,y-.014,z,.18,.15,.18,rng()*6)
          else place('rock',0x689332,x,y+.026,z,.073,.068,.074)
        }else if([0,1,2,4,8,9].includes(id)&&rng()<.78&&rng()>cold&&rng()>rain&&
          rng()>(cover?cover.dry(x,z):Number(id===4||id===9))&&rng()>(cover?cover.trees(x,z):Number(forest))){
          const c=choose(['#f6eb8b','#ffe460','#fff9de','#86ac32','#679732'])
          if(models){place('meadow',c,x,y-.014,z,.121,.084,.087,rng()*6);continue}
          for(let j=0;j<3;j++)place('crag',c,x+j*.053,y+.038,z+rng()*.074,.032,.045,.032)
        }
      }
    }
  }

  function shoreline(){
    // Place outcrops at the actual waterline. A low, partially buried
    // boulder follows the grade without hiding the mountain behind a wall.
    for(const {x,z,dx,dz,cliff,wet,strength} of coast?.edges??[]){
      seed=rand(Math.round(x*32),Math.round(z*32),w.seed+401)*2**31|0;serial=0
      const count=2+Math.floor(rng()*3)
      for(let j=0;j<count;j++){
        const t=(j+.16+.68*rng())/count-.5
        let u=x-t*dz,v=z+t*dx
        if(wet){
          let offset=-.58
          while(offset<.75&&height(u+offset*dx,v+offset*dz)>.06)offset+=.06
          if(offset>=.75||offset<=-.58)continue
          offset-=cliff?.03+.14*rng():.04
          u+=dx*offset;v+=dz*offset
        }
        if(!allowed(u,v))continue
        const base=height(u+dx*.11,v+dz*.11),top=height(u-dx*.15,v-dz*.15)
        const size=(cliff?.25:.13)+(.16+.11*strength)*rng()
        const h=Math.min(size*1.07,size*(.36+.31*rng())+.39*Math.max(0,top-base))
        const a=Math.atan2(dx,dz)+(rng()-.5)*1.36
        const foot=Math.min(base, height(u,v))-.22*h
        if(models){
          const name=cliff&&rng()<.46?'boulder':rng()<.54?'cluster':'rockpile'
          place(name,choose(stones),u,foot,v,size,h,size*(.64+.32*rng()),a)
        }else place('crag',choose(stones),u,foot+h*.38,v,size*.55,h*.63,size*.44,a)
      }
    }
    for(const {x,z,radius,angle,rocky,family} of [...(coast?.islets??[]),...(coast?.painted??[])]){
      const y=height(x,z)
      if(y<.06||!allowed(x,z))continue
      seed=rand(Math.round(x*64),Math.round(z*64),w.seed+409)*2**31|0;serial=0
      if(family==='grove'){
        tree(x,y,z,radius*1.14,true,false)
        continue
      }
      if(!rocky&&radius>(family ? .245 : .39)){palm(x,y,z,radius*1.18);continue}
      if(rocky&&radius>.43&&rng()<.42)tree(x,y,z,radius*1.09,true,false)
      else if(models)place(rocky?'boulder':'rockpile',choose(stones),x,y-radius*.4,z,radius*1.12,radius*.77,radius*.73,-angle)
      else place('crag',choose(stones),x,y,z,radius*.54,radius*.46,radius*.38,-angle)
    }
  }
}
