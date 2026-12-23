import {variation,variedSeed} from './feature-variants.js'
import {landscapeScenery} from './landscape-scenery.js'
import {landscapeScale} from './scale.js'
import {forestField} from './forest.js'
import {anchors,localSegment} from './segments.js'
import {climateAt,dryGround,frozenGround,ease} from './climate.js'
import {habitat,plantAt} from './habitat.js'
import {wooded} from './layers.js'
import * as T from './lib/three.module.min.js'
import {surfaces,isWater,wetland,barren} from './biomes.js'
import {center,rand,hex,key,localSeed} from './world.js'
const pines=['#1c6950','#28794a','#165d4a','#358a4e','#196954','#509944']
const oak=['#88bb36','#bace45','#6ba93c','#669f2d','#e5ad39']
const stones=['#858682','#a7a399','#73767c','#646970']

export function vegetation({visit,w,height,trail,models,place,reserved,allowed,wetAt,cover,channels,coast,network}){
  const {density,spacing}=landscapeScale(w)
  const attempts=n=>Math.round(n*density)
  const sample=habitat(w,cover,wetAt)
  // Scatter can cross a hex edge. Check where each plant actually lands,
  // including meadow clumps and plants coming from a neighboring brush.
  const vents=new Map()
  for(const [k,f] of Object.entries(w.features??{}))if(f.volcano)vents.set(k,center(...k.split(',').map(Number)))
  function onCone(x,z){
    if(!vents.size)return false
    const c=vents.get(key(...hex(x,z)))
    return c&&(x-c[0])**2+(z-c[1])**2<.86**2
  }
  const color=new T.Color()
  let serial=0,seed=w.seed
  const rng=()=>rand(seed,serial++,155)
  const choose=arr=>arr[Math.floor(rng()*arr.length)]
  function tree(x,y,z,size,conifer,ice){
    if(models){
      const name=ice?'snow':conifer?(rng()<.47?'pine':'fir'):'oak'
      const width=size*(conifer?.68:.76)
      const tint=ice?0xffffff:conifer?choose([0xffffff,0xb2e3f2,0xedffc7]):choose([0xffffef,0xdeffc9,0xffccaf])
      place(name,tint,x,y-size*.087,z,width,size*(conifer?1.14:1.02),width,rng()*6)
      return
    }
    place('trunk',0x71452c,x,y+size*.18,z,size*.058,size*.59,size*.058)
    if(conifer){
      const shade=choose(pines)
      for(let i=0;i<3;i++){
        const wide=size*(.36-.061*i),tint=ice&&i>0?'#ebfaff':color.set(shade).multiplyScalar(.79+i*.21).getHex()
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

  function plant(species,x,y,z,s,a){
    if(species==='snag'){
      const size=s*(.86+.62*rng())
      place('snag',choose([0xffffff,0xdcd9cb,0xb19892]),x,y-.08*size,z,size,size,size,rng()*6)
      return
    }
    if(species==='willow'&&!models)species='cypress'
    if(species==='acacia'||species==='yucca'||species==='cypress'||species==='mangrove'){
      const size=species==='yucca'?s*.78:s
      place(species,choose([0xffffff,0xfff3ce,0xe3ffea]),x,y-.057*size,z,size,size,size,rng()*6)
      return
    }
    if(species==='palm')return palm(x,y,z,s*.76)
    if(species==='thorn'){
      if(models)place('thorn',choose([0x8d592d,0xb58b50,0x988849]),x,y-.04,z,.46*s,.58*s,.42*s,rng()*6)
      else{
        place('trunk',0x629446,x,y+.24*s,z,.074*s,.65*s,.074*s)
        place('trunk',0x82ae47,x+.092*s,y+.26*s,z,.048*s,.29*s,.048*s,-.2,-.52)
      }
      return
    }
    if(species==='tundra'||species==='scrub'||species==='heather'){
      const tint=species==='heather'?choose([0xc481a1,0xa67596,0x9b9363]):species==='scrub'?choose([0xa29947,0xb4ac59,0x918a3d]):choose([0xb9ad63,0x899365,0xab6946,0xcbd9d2])
      if(models)place('bush',tint,x,y-.035,z,.39*s,.25*s,.34*s,rng()*6)
      else place('rock',tint,x,y+.025,z,.17*s,.112*s,.14*s)
      return
    }
    if(species==='jungle'){
      // Mix heights and silhouettes independently of the optional pack.
      const speciesRoll=rng()
      const name=speciesRoll<.18?'kapok':speciesRoll<.44?'featherPalm':'jungleFig'
      const tall=s*(name==='kapok'?1.58:name==='featherPalm'?1.36:.79+.28*rng())
      const width=s*(name==='kapok'?1.10:name==='featherPalm'?.95:.86)
      const tint=choose([0xdbfffa,0xfff1c1,0xfaffea,0xb8eee1,0xe5f5bf])
      place(name,tint,x,y-.065*tall,z,width,tall,width,rng()*6)
      if(models&&a<.21)place('fern',0xffffff,x+.06,y-.02,z,s*.63,s*.28,s*.63,rng()*6)
      return
    }
    if(species==='savanna'){
      const tall=s*.82,width=tall*1.12
      if(models)place('canopy',0xffdd95,x,y-.12*s,z,width,tall*.88,width*.86,rng()*6)
      else{
        place('trunk',0x76502f,x,y+tall*.32,z,.07*s,tall*.85,.07*s)
        place('rock',0x84952e,x,y+tall*.77,z,tall*.43,tall*.155,tall*.41,rng()*6)
      }
      return
    }
    if(species==='willow'&&models){
      place('willow',0xffffff,x,y-.18*s,z,.63*s,.95*s,.66*s,rng()*6)
      return
    }
    tree(x,y,z,s,species==='conifer'||species==='snow',species==='snow')
  }

  riverPalms()
  forestField(w).visit(stand,visit)
  scatterCells()
  shoreline()

  function riverPalms(){
    const palms=new Set()
    for(const {samples} of channels)for(let i=0;i<samples.length-1;i+=3){
      const a=samples[i],b=samples[i+1]
      if(a.h<.1||a.h>.76)continue
      const t=rand(Math.round(a.x*80),Math.round(a.z*80),w.seed)
      if(t>.24)continue
      const d=(.29+a.width*.78)*(t>.12?1:-1)/(Math.hypot(a.x-b.x,a.z-b.z)||1)
      const x=a.x+(a.z-b.z)*d,z=a.z+(b.x-a.x)*d,y=height(x,z)
      if(y<.19||!sample(x,y,z)?.palms||!allowed(x,z)||onCone(x,z))continue
      const bucket=Math.round(x*2)*256+Math.round(z*2)
      if(palms.has(bucket))continue
      for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)palms.add(bucket+j*256+k)
      palm(x,y,z,.33+t*.38)
    }
  }

  function stand(x,z,cover,i,j){
    const [q,r]=hex(x,z),k=key(q,r),id=w.cells[k]??7,f=w.features?.[k]
    if(isWater(id)||id===17||onCone(x,z))return
    const painted=wooded(w,k,x,z)
    const alpine=painted&&(id===3||f?.relief===3||!!(f?.peaks&(1<<localSegment(k,x,z))))
    if(!alpine&&dryGround(id))return
    if(f?.relief===3||f?.peaks){
      const [cx,cz]=center(q,r),dx=x-cx,dz=z-cz
      const inner=f.relief===3?(alpine?.125:.31):0
      if(dx*dx+dz*dz<inner*inner)return
      if(f.peaks){
        const index=localSegment(k,x,z)
        if(f.peaks&(1<<index)&&Math.hypot(dx-anchors[index][0],dz-anchors[index][1])<(alpine?.09:.18))return
      }
    }
    const y=height(x,z)
    if(y<.12||(y>2.2&&!alpine&&id!==32))return
    const shift=f?.variations?.forest?variation(f,'forest',localSegment(k,x,z)):0
    seed=rand(i,j,variedSeed(localSeed(w,k),shift)+528)*2**31|0
    serial=0
    if(rng()>=cover)return
    const site=sample(x,y,z,'stand')
    if(!site||(site.desert&&!alpine&&id!==32)||!allowed(x,z))return
    site.painted=painted
    site.alpine=alpine
    // The real slope includes nearby painted ridges and cuts on either
    // side of the grid. Thin trees and favor firs on exposed shoulders.
    if(y>.52){
      const slope=Math.hypot(height(x+.14,z)-height(x-.14,z),height(x,z+.14)-height(x,z-.14))/.28
      const exposure=ease((slope-.36)/1.12)
      site.high=Math.max(site.high,exposure)
      site.growth*=1-.91*exposure
    }
    const species=plantAt(site,rng(),rng())
    if(!species)return
    const size=(.30+.099*rng()+.032*site.patch)*(.83+.17*site.growth)*(alpine?1:1-.45*site.dry)
    plant(species,x,y,z,size*(.91+.09*cover)*(alpine?1.12:1),rng())
  }

  // A broken piece of basalt with occasional smaller chips. Sample the
  // terrain under each stone, including on the far side of a brush edge.
  function basalt(x,y,z){
    const radius=.031+.045*rng()**2
    const chips=Math.floor(rng()*2.6)
    const azimuth=rng()*Math.PI*2
    for(let i=0;i<=chips;i++){
      const a=azimuth+i*2.4,d=i?radius*(1.4+rng()):0
      const u=x+Math.cos(a)*d,v=z+Math.sin(a)*d,h=i?height(u,v):y
      if(i&&(h<.12||w.cells[key(...hex(u,v))]!==32||onCone(u,v)||!allowed(u,v)))continue
      const r=i?radius*(.31+.32*rng()):radius
      place('crag',choose([0x18161a,0x27242b,0x201d22,0x303036]),
        u,h+.07*r,v,r,r*(.55+.51*rng()),r*(.7+.41*rng()),rng()*6,rng()*.64)
    }
  }

  function scatterCells(){
    for(const k of Object.keys(w.cells)){
      if(!visit||isWater(w.cells[k])&&w.cells[k]!==20)scatterCell(k)
      else{
        const [x,z]=center(...k.split(',').map(Number))
        visit(k,x,z,()=>scatterCell(k))
      }
    }

    function scatterCell(k){
      const feature=w.features?.[k],forest=wooded(w,k)
      const id=feature?.oasis?14:w.cells[k]
      if(isWater(id)&&id!==20)return
      const [q,r]=k.split(',').map(Number)
      const [cx,cz]=center(q,r)
      seed=rand(q,r,localSeed(w,k)+24)*2**31|0;serial=0
      if(id===20){
        const start=rng()*6,amount=attempts(7+Math.floor(rng()*7))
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
      if(feature?.landscape)landscapeScenery(feature.landscape,w,k,cx,cz,height,(x,z)=>allowed(x,z)&&!onCone(x,z),models,place,density)
      const arid=dryGround(id)
      if(arid&&feature?.groves||feature?.pools){
        const original=seed
        for(const [i,[dx,dz]] of anchors.entries()){
          const bit=1<<i,pool=feature.pools&bit
          if(!pool&&(!arid||!(feature.groves&bit)))continue
          // Independent seeds keep every other patch fixed during a stroke.
          seed=variedSeed(original,variation(feature,pool?'oasis':'forest',i));serial=1100+i*200
          const phase=rng()*6
          let planted=0
          for(let j=0;j<12&&planted<3;j++){
            serial=1101+i*200+j*16
            const a=phase+j*2.4,d=pool?.29+.06*rng():.15+.068*rng()
            const x=cx+dx+Math.cos(a)*d,z=cz+dz+Math.sin(a)*d,y=height(x,z)
            if(y<.12||y>2.08||!allowed(x,z))continue
            if(onCone(x,z))continue
            if(feature.peaks&bit&&d<.18)continue
            if(key(...hex(x,z))!==k||!pool&&localSegment(k,x,z)!==i)continue
            const site=sample(x,y,z,pool?'pool':'grove')
            if(!site)continue
            const species=pool?(site.palms?'palm':null):plantAt(site,rng(),rng())
            if(!species)continue
            plant(species,x,y,z,.34+.12*rng(),rng())
            planted++
            if(!pool&&planted===2)break
          }
        }
        seed=original;serial=0
      }
      if(id===14){
        const original=seed
        seed=variedSeed(seed,variation(feature,'oasis'))
        const count=Math.round(5/Math.min(1,spacing))
        for(let i=0;i<count;i++){
          const a=i*(count===5?1.257:2*Math.PI/count)+.23*rng(),d=.59
          const x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d,y=height(x,z)
          if(sample(x,y,z,'oasis')?.palms&&allowed(x,z))palm(x,y,z,.49+.17*rng())
        }
        seed=original
        if(!forest)return
      }
      const distribution=seed
      for(let i=0;i<attempts(20);i++){
        seed=distribution;serial=32*i
        const x=cx+(rng()-.5)*1.87,z=cz+(rng()-.5)*1.65,y=height(x,z)
        if(y<.12||onCone(x,z))continue
        if(feature?.relief===3&&Math.hypot(x-cx,z-cz)<.31)continue
        const site=sample(x,y,z)
        if(!site)continue
        const a=rng(),choice=plantAt(site,rng(),rng())
        const species=site.id,s=.55+rng()*.24
        if(choice&&!(species===3&&a<.18)){
          if(!allowed(x,z)||choice==='jungle'&&network.nearest([x,z],.5))continue
          const margin=site.desert?1:1-.65*site.dry
          const small=['palm','thorn','scrub','tundra','heather'].includes(choice)
          const size=(small?s:.3+.1*rng())*(.78+.22*site.growth)*margin
          plant(choice,x,y,z,size,a)
          continue
        }
        if(i>=attempts(surfaces[species].count)||!allowed(x,z))continue
        if(species===13){
          if(models)place('bush',0x689332,x,y-.035,z,.39*s,.25*s,.34*s,rng()*6)
          else place('rock',0x648e37,x,y+.025,z,.17*s,.112*s,.14*s)
        }else if(species===32){
          basalt(x,y,z)
        }else if(species===27){
          const tint=choose([0xbd7043,0xab5235,0xcf8056])
          const size=s*(.16+.19*rng())
          if(models)place('cluster',tint,x,y-.12*size,z,size,size*.65,size*.9,rng()*6)
          else place('crag',tint,x,y,z,size*.5,size*.4,size*.45,rng()*6)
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
        }else if(species===6||species===26){
          if(models){
            place('reeds',0xffffff,x,y-.018,z,.225*s,.29*s,.225*s,rng()*6)
            continue
          }
          for(let m=-1;m<=1;m++)place('trunk',0x61722c,x+m*.06,y+.085*s,z,.015,s*.22,.015,0,m*-.23)
        }
      }
      serial=density===1?720:4096
      for(let i=0;i<attempts(14);i++){
        let x=cx+rng()*2-1,z=cz+rng()*2-1,y=height(x,z)
        if(trail(x,z)||reserved(x,z)||onCone(x,z))continue
        if(y>.063&&y<.46&&wetland(id)&&allowed(x,z)){
          const site=sample(x,y,z)
          if(site?.marsh&&site.frost<.35&&rng()<.55){
            const s=.085+rng()*.119
            if(models)place('reeds',choose([0xe1cf78,0xc9da75,0x8cbe74]),x,y-.012,z,s,s*.78,s*.79,rng()*6)
            else for(let j=-1;j<=1;j++)place('trunk',0x77863a,x+j*s*.17,y+s*.31,z,s*.035,s*.68,s*.035,0,-j*.26)
            continue
          }
        }
        // Low ground includes beaches and submerged sand. Outcrops
        // belong to the coastal pass or an explicit rocky shore brush.
        if(y<.185||barren(w.cells[key(...hex(x,z))]))continue
        if(wetAt(x,z)>.32&&allowed(x,z)){
          if(models)place('reeds',0xcded89,x,y-.014,z,.18,.15,.18,rng()*6)
          else place('rock',0x689332,x,y+.026,z,.073,.068,.074)
        }else if(rng()<.78){
          const site=sample(x,y,z)
          if(!site||![0,1,2,8,23,28].includes(site.id)||site.desert||site.y>1.4||
            rng()<Math.max(site.frost,site.rain,site.trees,site.dry*2))continue
          const c=choose(['#f6eb8b','#ffe460','#fff9de','#86ac32','#679732'])
          if(models){place('meadow',c,x,y-.014,z,.121,.084,.087,rng()*6);continue}
          for(let j=0;j<3;j++){
            const u=x+j*.053,v=z+rng()*.074
            if(!barren(w.cells[key(...hex(u,v))]))place('crag',c,u,y+.038,v,.032,.045,.032)
          }
        }
      }
    }
  }

  function shoreline(){
    // Place outcrops at the actual waterline. A low, partially buried
    // boulder follows the grade without hiding the mountain behind a wall.
    for(const {x,z,dx,dz,cliff,wet,strength,bench} of coast?.edges??[]){
      if(bench||!wet)continue
      seed=rand(Math.round(x*32),Math.round(z*32),w.seed+401)*2**31|0;serial=0
      const count=Math.round((2+Math.floor(rng()*3))/Math.min(1,spacing))
      for(let j=0;j<count;j++){
        const t=(j+.16+.68*rng())/count-.5
        let u=x-t*dz,v=z+t*dx
        let offset=-.58
        while(offset<.75&&height(u+offset*dx,v+offset*dz)>.06)offset+=.06
        if(offset>=.75||offset<=-.58)continue
        offset-=cliff?.03+.14*rng():.04
        u+=dx*offset;v+=dz*offset
        if(!allowed(u,v))continue
        const base=height(u+dx*.11,v+dz*.11),top=height(u-dx*.15,v-dz*.15)
        // Reject a shallow beach even when the source hex is a hill.
        if(top-base<.12||base>.065)continue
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
    for(const {x,z,radius,angle,rocky,family,source,cap} of [...(coast?.islets??[]),...(coast?.painted??[])]){
      // Bare ice and snow-covered crags already have a sculpted surface.
      // Keep the snow-dusted conifers on gentler snowy shores.
      if(cap==='ice'||cap==='snow'&&rocky)continue
      const y=height(x,z)
      if(y<.06||!allowed(x,z))continue
      seed=rand(Math.round(x*64),Math.round(z*64),w.seed+409)*2**31|0;serial=0
      const {cold,warm}=climateAt(w,x,z)
      const icy=cold>.43||frozenGround(w.cells[source])
      const dry=dryGround(w.cells[source])
      if(dry&&!rocky&&!icy){
        plant('thorn',x,y,z,radius*1.14,0)
        continue
      }
      if(family==='grove'||!rocky&&icy&&radius>.29){
        if(!icy&&warm>.55)palm(x,y,z,radius*1.14)
        else tree(x,y,z,radius*1.14,true,icy)
        continue
      }
      if(!rocky&&!icy&&radius>(family ? .245 : .39)){palm(x,y,z,radius*1.18);continue}
      if(!rocky)continue
      if(!dry&&radius>.43&&rng()<.42)tree(x,y,z,radius*1.09,true,icy)
      else if(models)place('boulder',choose(stones),x,y-radius*.4,z,radius*1.12,radius*.77,radius*.73,-angle)
      else place('crag',choose(stones),x,y,z,radius*.54,radius*.46,radius*.38,-angle)
    }
  }
}
