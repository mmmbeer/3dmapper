import {onCrater} from './feature-clearance.js'
import {landform} from './layers.js'
import {stronghold} from './strongholds.js'
import {fortify} from './fortifications.js'
import {paintedDistrict} from './town-region.js'
import {inSite} from './outlines.js'
import {plant} from './rural.js'
import {countryside,drawFarms} from './farms.js'
import {subdivide,enclosure} from './urban.js'
import {offset,distance,bearing,ring,closest,waterfront,addStops} from './landmarks.js'
import {laneWidth} from './scale.js'
import {rand,center,hex,key,localSeed} from './world.js'
import {barren,isStronghold,isWater,radiusOf,settlementSizes,siteFloor,lotFloor} from './biomes.js'

const tau=2*Math.PI
// A painted region has its own capacity. The thresholds for automatic
// placement would discard complete blocks inside a small lasso.
export function enoughLots(sample,site){
  if(isStronghold(site[2]))return sample.gates.length>0&&sample.lots.length>0
  const minimum=site[5]?2:({Village:3,Town:9,City:16})[site[2]]
  return sample.lots.length>=minimum
}

// Rank dry sites by slope, nearby waterways and access to roads. Towns
// need more contiguous ground. Villages can fill smaller gaps in valleys.
export function chooseSites(world,net,height,river,canBuild,walled){
  const candidates=[]
  for(const k of Object.keys(world.cells)){
    const id=landform(world,k)
    if(barren(world.cells[k])||world.cells[k]===5||isWater(id)||barren(id)||[3,5,6,14,15,16,17,26].includes(id))continue
    const [q,r]=k.split(',').map(Number),p=center(q,r),h=height(...p)
    if(h<siteFloor||h>1.28||river(...p)||Math.max(...p.map(Math.abs))>29.6)continue
    const grade=ring(p,.62,8).reduce((m,v)=>Math.max(m,Math.abs(height(...v)-h)),0)
    if(grade>.31)continue
    const water=ring(p,1.65,16).some(v=>height(...v)<.05||river(...v))
    const access=net.nearest(p,1.7)
    const score=(access?.d > .25 ? .38 : 0)+(water ? .23 : 0)-grade*2+rand(q,r,world.seed+103)*.24
    candidates.push({p,score})
  }
  candidates.sort((a,b)=>b.score-a.score)
  const sites=[]
  for(const type of ['City','Town','Town','Village','Village','Village','Village']){
    if(sites.length+world.villages.length>=800)break
    for(const {p} of candidates){
      const tooClose=v=>inSite(v,p,settlementSizes[type]+1.45)
      if(world.villages.some(tooClose)||sites.some(tooClose))continue
      const site=[...p,type,walled&&type==='City']
      if(canBuild(site)){sites.push(site);break}
    }
  }
  return sites
}

// Grow access streets first, then block edges and smaller lanes. Allocate
// lots on both sides of each frontage after all rights of way are known.
export function planPlaces(w,net,height,occupied,river,water={}){
  const plan=planDistricts(w,net,height,occupied,river,water)
  return finishPlaces(plan,w,net,height,occupied,river,water)
}

// Fields and landmark positions depend on the streets. Streets do not
// depend on those layers, so retain the clean district plan between edits.
export function planDistricts(w,net,height,occupied,river,water){
  if(!water.noCraters&&w.features&&(w.villages.length||water.focus)){
    const ground=height
    height=(x,z)=>onCrater(w,x,z)?0:ground(x,z)
  }
  const districts=[]
  // Keep the derived geometry for each site together. A hover can then
  // check adjacent parcels without replanning every town on every frame.
  const context=water.context??[]
  const previous=context.filter(d=>d.before).flatMap(d=>d.ports)
  const plan={districts,fields:[],farms:[],tracks:[],lots:[],walls:[],gates:[],boundaries:[],lanes:[],plazas:[],stops:[],landmarks:[],ports:[]}
  const {lots,walls,gates,lanes,plazas,ports}=plan
  const dry=p=>Math.max(...p.map(Math.abs))<31.8&&height(...p)>lotFloor
  for(const site of water.focus?[water.focus]:water.sites?.(w.villages,plan)??w.villages){
    const startLots=lots.length,startLanes=lanes.length,startPorts=ports.length
    const [x,z,type='Village',fortified=false]=site,origin=[x,z],radius=radiusOf(site)
    if(!site[5]&&(!dry(origin)||height(...origin)<siteFloor))continue
    const rank=['Village','Town','City'].indexOf(type)
    const seed=localSeed(w,key(...hex(x,z)))+Math.imul(site[4]??0,13649)
    const local=rand(Math.round(x*137),Math.round(z*137),seed)*1e8|0
    let serial=0
    const roll=()=>rand(local,serial++,13)
    if(isStronghold(type)){
      stronghold(site,w,net,height,occupied,river,plan,roll,local)
      continue
    }
    if(site[5]){
      // Replay the original seeds against today's roads and terrain. Only
      // surviving streets and lots are inputs. Old walls are discarded.
      const cores=site[6]?.cores
      const inherited=cores?.length?planPlaces({...w,villages:cores},net,height,occupied,river,{
        ...water,sites:null,focus:null,context:[],noStops:true,noFarms:true
      }):{districts:[],plazas:[],lots:[]}
      paintedDistrict(site,w,net,height,occupied,river,plan,roll,rank,local,inherited,water,previous)
      continue
    }
    const style=Math.floor(roll()*4)
    const rotation=roll()*tau
    const dryStreet=p=>Math.max(...p.map(Math.abs))<31.8&&height(...p)>.006&&!river(...p)
    const hub=[offset(origin,rotation,radius*(.05+.15*roll())),origin,...ring(origin,radius*.38,9)].find(p=>dry(p)&&!river(...p))
    if(!hub)continue
    const plaza=radius*(rank ? .13 : .15)
    plazas.push({center:hub,r:plaza})
    const streets=[],arms=[]
    function lane(from,to,bend,required=false){
      const a=bearing(from,to),d=distance(from,to),n=Math.max(2,Math.ceil(d/.021))
      const line=[from]
      for(let i=1;i<=n;i++){
        const t=i/n
        const p=i===n?to:offset(offset(from,a,d*t),a+Math.PI/2,Math.sin(t*Math.PI)*bend*(1+.27*Math.cos(2*Math.PI*t)))
        if(!dryStreet(p)||w.villages.some(v=>v!==site&&inSite(v,p,.035))){
          if(required)return
          break
        }
        line.push(p)
      }
      if(distance(from,line.at(-1))<.035)return
      streets.push(line)
      lanes.push(line)
      return line
    }
    function approach(p){
      const line=lane(hub,p,(roll()-.5)*radius*.31,true)||lane(hub,p,0,true)
      if(line)arms.push(line)
      return line
    }
    for(const port of waterfront(site,w,height,river,water,[...previous,...ports])){
      const approachLine=lane(hub,port.base,0,true)
      if(approachLine)arms.push(approachLine)
      if(approachLine||distance(hub,port.base)<plaza)ports.push(port)
    }
    const dockArms=arms.length
    // Project to real polylines. Preserve a direct connection to each
    // reachable road in range with a distinct approach to the settlement.
    const seen=new Set()
    for(let i=0;i<3;i++){
      const road=net.nearest(hub,radius+33*laneWidth,r=>!seen.has(r))
      if(!road)break
      seen.add(road.road)
      if(road.d<plaza||arms.some(line=>distance(line.at(-1),road.p)<.06))continue
      if(!approach(road.p)){
        // A bend may dodge a river or a cove blocking the nearest point.
        for(const p of ring(hub,radius*.76,8,rotation)){
          const q=net.nearest(p,32*laneWidth,r=>r===road.road)
          if(q&&approach(q.p))break
        }
      }
    }
    // A pier consumes the seaward street. Keep at least two branches
    // facing inland so coastal villages can still serve several plots.
    const coastal=dockArms>0
    const count=2+rank+Number(coastal)+(style===1?1:0)+(rank===2&&roll()>.58?1:0)
    const start=arms.length?bearing(hub,arms[0].at(-1)):rotation
    for(let i=0;i<count;i++){
      const turn=coastal&&i?Math.PI+(i-count/2)*Math.PI/(count-1):tau*i/count
      const a=start+turn+(roll()-.5)*(coastal ? .28 : .53)
      if(arms.some(line=>Math.cos(bearing(hub,line.at(-1))-a)>.88&&distance(hub,line.at(-1))>radius*.5))continue
      const exit=fortified&&arms.filter((line,j)=>j>=dockArms&&distance(origin,line.at(-1))>radius+.15).length<rank+2
      const end=offset(origin,a,exit?radius+.18:radius*(fortified ? .84 : 1.02+.18*roll()))
      const line=lane(hub,end,(roll()-.5)*radius*(style===2?.12:.45))
      if(line)arms.push(line)
    }
    // Unequal transverse connections avoid perfect concentric street rings.
    const nodes=arms.map(line=>line[Math.min(line.length-1,Math.round((.4+roll()*.27)*radius/.021))])
    nodes.sort((a,b)=>bearing(hub,a)-bearing(hub,b))
    if(rank&&nodes.length>2)for(let i=0;i<nodes.length;i++){
      const a=nodes[i],b=nodes[(i+1)%nodes.length]
      if(roll()>(rank===2?.87:.6)||distance(closest(hub,a,b),hub)<plaza*1.38)continue
      lane(a,b,(roll()-.63)*radius*.22,true)
    }
    if(style!==2||rank)for(const p of nodes){
      if(roll()>.32+rank*.2)continue
      const end=offset(origin,bearing(origin,p)+(roll()>.5?1:-1)*(.32+.38*roll()),radius*.8)
      lane(p,end,(roll()-.5)*radius*.22)
    }
    const block=subdivide({level:site[6]?.level,origin,hub,radius,plaza,rank,style,roll,rotation,streets,net,height,occupied,
      dry:p=>dry(p)&&!river(...p),ports,fortified})
    lots.push(...block.lots)
    streets.push(...block.alleys)
    lanes.push(...block.alleys)
    if(!block.lots.length)continue
    const district={index:w.villages.indexOf(site),arms,hub,rank,local,lots:lots.slice(startLots),lanes:lanes.slice(startLanes),
      ports:ports.slice(startPorts),boundaries:[],fields:[],tracks:[]}
    districts.push(district)
    if(!fortified)continue
    const poly=enclosure(block.lots,hub,block.axis)
    district.boundaries.push(poly)
    plan.boundaries.push(poly)
    const suitable=p=>{
      if([p,...ring(p,.041,8)].some(v=>!dry(v)||river(...v)))return false
      const angle=bearing(hub,p),d=distance(hub,p)
      for(let t=.025;t<d;t+=.025)if(!dryStreet(offset(hub,angle,t)))return false
      return true
    }
    fortify(poly,streets,net,plan,suitable,occupied,block.lots)
  }
  return plan
}

export function finishPlaces(plan,w,net,height,occupied,river,water){
  const {districts}=plan
  const context=water.context??[]
  if(!water.noStops)addStops(plan,w,net,water.channels??[],height,occupied,river)
  if(!water.noFarms){
    if(!water.focus)plant(plan,w,net,height,occupied,river)
    const surroundings={...plan}
    if(water.focus){
      for(const k of ['lots','boundaries','lanes','ports','fields','tracks']){
        const nearby=k==='fields'||k==='tracks'?context.filter(d=>d.before):context
        surroundings[k]=[...plan[k],...nearby.flatMap(d=>d[k])]
      }
      surroundings.rural=water.rural??[]
      surroundings.tracks.push(...surroundings.rural.flatMap(f=>f.tracks))
      surroundings.lots.push(...(water.stops??[]))
    }
    countryside(surroundings,w,net,height,occupied,river,districts,water.farms)
    if(water.focus){
      plan.fields=districts.flatMap(d=>d.fields)
      plan.tracks=districts.flatMap(d=>d.tracks)
    }
  }
  return plan
}

export function drawStreets(ctx,plan){
  ctx.save()
  ctx.globalCompositeOperation='destination-over'
  ctx.lineWidth=laneWidth
  ctx.strokeStyle='#f8d39d'
  ctx.fillStyle='#e7b77b'
  for(const lane of plan.lanes){
    ctx.beginPath()
    for(const p of lane)ctx.lineTo(...p)
    ctx.stroke()
  }
  for(const {center,r} of plan.plazas){
    ctx.beginPath();ctx.arc(...center,r,0,tau);ctx.fill()
  }
  ctx.lineWidth=laneWidth*1.59
  ctx.strokeStyle='#885634'
  for(const lane of plan.lanes){
    ctx.beginPath()
    for(const p of lane)ctx.lineTo(...p)
    ctx.stroke()
  }
  ctx.restore()
  drawFarms(ctx,plan)
}

export function buildPlaces(plan,height,place){
  const brick=0xb6aca0,trim=0x665047,slate=0x394e65,plaster=0xffe3b6
  for(const {p,q,gate,stronghold,roof} of plan.walls){
    const [x,z]=p,y=height(x,z)
    if(stronghold){
      const fort=stronghold==='Fort',color=fort?0x95714c:brick
      const h=fort?.09:.145
      if(q){
        const [u,v]=q,top=Math.max(y,height(u,v)),base=Math.min(y,height(u,v))-.028
        const d=distance(p,q),a=-bearing(p,q)
        place('cube',color,(x+u)/2,(top+h+base)/2,(z+v)/2,d+.005,top+h-base,.04,a)
        place('cube',fort?0x69462f:0xe2d5bc,(x+u)/2,top+h,(z+v)/2,d+.005,.016,.046,a)
      }else{
        const rise=fort?.137:gate?.208:.24
        place('trunk',color,x,y+rise/2-.015,z,.048,rise+.03,.048)
        place('trunk',fort?trim:plaster,x,y+rise,z,.055,.029,.055)
        if(!fort&&(gate||roof))place('pine',0x923f36,x,y+rise+.062,z,.066,.109,.066)
      }
      continue
    }
    if(q){
      const [u,v]=q,top=Math.max(y,height(u,v)),bottom=Math.min(y,height(u,v))
      const angle=-Math.atan2(v-z,u-x),length=distance(p,q)
      place('cube',brick,(x+u)/2,(top+bottom)/2+.045,(z+v)/2,length+.006,top-bottom+.135,.042,angle)
      place('cube',0xe2d5bc,(x+u)/2,top+.11,(z+v)/2,length+.006,.014,.049,angle)
    }else{
      place('trunk',0xd1c6ad,x,y+.06,z,.048,.198,.048)
      place('trunk',brick,x,y+.15,z,.05,.03,.05)
      place('pine',gate?0x953f2d:slate,x,y+.21,z,.056,.091,.056)
    }
  }
  const roofs=[0xa13728,0xbd482b,0xd6743d,0x884032,0x476278]
  for(const {p:[x,z],role,size:s,angle:a,tint} of [...plan.lots,...(plan.farms??[])]){
    if(role==='camp'||role==='mill')continue
    const y=height(x,z),c=Math.cos(a),d=Math.sin(a)
    function part(shape,color,u,h,v,w,b,l){
      place(shape,color,x+(u*c+v*d)*s,y+h*s,z+(v*c-u*d)*s,w*s,b*s,l*s,a)
    }
    const box=(...args)=>part('cube',...args)
    const market=role==='stall'||role==='post'
    const roof=role==='keep'||role==='hall'?slate:roofs[Math.floor(tint*roofs.length)]
    if(market){
      box(trim,0,.065,0,.52,.26,.32)
      for(const u of [-.21,.21])for(const v of [-.12,.12])box(trim,u,.28,v,.038,.48,.038)
      for(let i=-2;i<=2;i++)box(i%2?0xffe5a4:0xbd3927,i*.115,.5,0,.116,.1,.5)
      for(let i=-1;i<=1;i++)box(i?0xfcb13c:0x8bbd54,i*.14,.224,.1,.114,.1,.12)
      if(role==='post')box(0x9b683c,.28,.09,.22,.16,.25,.16)
      continue
    }
    const tall=role==='keep'||role==='hall',h=role==='keep'?1.07:tall?.78:role==='inn'?.56:.38+tint*.125
    box(role==='barn'?0xa8512c:tall?0xe4d8bd:plaster,0,h/2-.075,0,.47,h+.15,.4)
    box(trim,0,h-.03,0,.504,.065,.436)
    part('roof',roof,0,h+.157,0,.444,.36,.408)
    box(0x5d3724,0,.13,.205,.116,.26,.026)
    for(const u of [-.154,.154])box(slate,u,h-.17,.207,.079,.125,.027)
    if(role==='hall'){
      box(trim,0,.34,.213,.51,.055,.026)
      for(const u of [-.18,.18])box(trim,u,.36,.218,.035,.79,.025)
      part('trunk',plaster,0,h+.34,0,.115,.39,.115)
      part('pine',0xa34929,0,h+.65,0,.16,.31,.16)
    }else if(role==='keep'){
      part('trunk',brick,.126,h+.14,-.072,.157,.86,.157)
      part('pine',slate,.126,h+.75,-.072,.204,.52,.204)
      box(trim,.126,h+1.06,-.072,.024,.36,.024)
      box(0xdf4537,.226,h+1.18,-.072,.19,.115,.02)
    }else box(trim,.14,h+.206,-.083,.073,.326,.087)
    if(role==='inn'){
      box(trim,-.266,.25,.19,.038,.64,.038)
      box(0xffad2d,-.266,.47,.226,.215,.18,.04)
      box(0xffda99,0,.365,.26,.53,.06,.14)
    }
  }
}
