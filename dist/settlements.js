import {rand,center} from './world.js'
import {isWater,radiusOf,settlementSizes} from './biomes.js'

const tau=2*Math.PI
const offset=([x,z],a,d)=>[x+Math.cos(a)*d,z+Math.sin(a)*d]
const distance=([x,z],[u,v])=>Math.hypot(x-u,z-v)
const ring=(p,r,n,start=0)=>Array.from({length:n},(_,i)=>offset(p,start+i*tau/n,r))

// Rank dry sites by slope, nearby waterways and access to roads. Towns
// need more contiguous ground. Villages can fill smaller gaps in valleys.
export function chooseSites(world,net,height,river,canBuild,walled){
  const candidates=[]
  for(const [k,id] of Object.entries(world.cells)){
    if(isWater(id)||[3,5,6,14,15,16,17].includes(id))continue
    const [q,r]=k.split(',').map(Number),p=center(q,r),h=height(...p)
    if(h<.21||h>1.28||river(...p)||Math.max(...p.map(Math.abs))>29.6)continue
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
      const tooClose=v=>distance(v,p)<radiusOf(v)+settlementSizes[type]+1.45
      if(world.villages.some(tooClose)||sites.some(tooClose))continue
      const site=[...p,type,walled&&type==='City']
      if(canBuild(site)){sites.push(site);break}
    }
  }
  return sites
}

// Generate plans in map units so route changes, history and file reloads all
// produce the same streets. The route atlas is sampled before adding lanes.
export function planPlaces(w,net,height,occupied,river){
  const lots=[],walls=[],lanes=[],plazas=[],stops=[]
  const dry=p=>Math.max(Math.abs(p[0]),Math.abs(p[1]))<31.8&&height(...p)>.12
  const empty=(p,r)=>{
    const samples=[p,...ring(p,r,10)]
    if(samples.some(v=>!dry(v)||occupied(...v)))return false
    const levels=samples.map(v=>height(...v))
    return Math.max(...levels)-Math.min(...levels)<r*1.2
  }
  for(const site of w.villages){
    const [x,z,type='Village',fortified=false]=site,center=[x,z],radius=radiusOf(site)
    const local=rand(Math.round(x*137),Math.round(z*137),w.seed)*1e8|0
    const rank=['Village','Town','City'].indexOf(type)
    const road=net.nearest(center,radius+.55)
    const angle=road&&road.d>.04?Math.atan2(road.p[1]-z,road.p[0]-x):rand(local,1,3)*tau
    const axes=rank+2,streets=[]
    if(dry(center)&&!river(x,z))plazas.push({center,r:rank===0?.16:.245})
    for(let i=0;i<axes;i++){
      const a=angle+i*tau/axes+(i?rand(local,i,0)*.46-.23:0)
      const end=i===0&&road?Math.max(radius-.23,road.d):
        fortified&&road&&road.d<radius-.12?radius-.23:radius+.09
      const points=[center]
      for(let d=.065;d<end+.065;d+=.065){
        const p=offset(center,a,Math.min(d,end))
        if(!dry(p)||river(...p)||river(x,z))break
        points.push(p)
      }
      if(points.length>1){
        lanes.push(points)
        streets.push({a,length:distance(center,points.at(-1))})
      }
    }
    // Side streets wrap the inner blocks. Break arcs at water instead
    // of drawing a street over the sea or across a channel.
    for(let block=0;block<rank;block++){
      const r=.73+.5*block,loop=ring(center,r,52,angle)
      let lane=[]
      for(const p of [...loop,loop[0]]){
        if(dry(p)&&!river(...p)){
          if(!lane.length)lanes.push(lane)
          lane.push(p)
        }else lane=[]
      }
    }
    // Narrow frontages on inner rings, larger plots at the outskirts.
    const rings=[[[.53,6]],[[.47,7],[.98,13]],[[.48,7],[.98,14],[1.48,21]]][rank]
    const start=lots.length
    for(const [row,[d,n]] of rings.entries()){
      const phase=angle+(row%2?.28:.5)*tau/n
      for(let i=0;i<n;i++){
        const a=phase+(i+.26*(rand(local,i,row+11)-.5))*tau/n
        const p=offset(center,a,d+.095*(rand(local,i,row+35)-.5))
        const size=.59+.12*rand(local,i,row+7),r=.267*size
        if(!empty(p,r)||streets.some(s=>d*Math.abs(Math.sin(a-s.a))<r+.045&&Math.cos(a-s.a)>0&&s.length>d-r))continue
        if(lots.slice(start).some(l=>distance(l.p,p)<r+l.r+.025))continue
        const role=lots.length===start&&rank>0?(rank===2?'keep':'hall'):
          rank>0&&row===0&&i%2?'stall':rank===0&&i===4?'barn':'house'
        lots.push({p,r,size,role,angle:-a-Math.PI/2,tint:rand(local,i,row+71)})
      }
    }
    if(rank>0&&lots.length>start+1&&!lots.slice(start).some(l=>l.role==='stall'))lots[start+1].role='stall'
    if(!fortified)continue
    // Leave openings at actual road and river crossings, including curved
    // approaches. Gate towers flank each entrance on buildable ground.
    const n=16*(rank+2),points=ring(center,radius,n,angle)
    const open=points.map((p,i)=>{
      const a=angle+tau*i/n
      return streets.some(s=>s.length>=radius-.08&&distance(p,offset(center,s.a,radius))<.145)||
        [p,...ring(p,.12,8)].some(v=>!dry(v)||occupied(...v))
    })
    // If a road terminates inside the walls, retain a gate out of town.
    if(!open.some(Boolean)){
      open[0]=true;open[1]=true
      lanes.push([offset(center,angle,radius-.26),offset(center,angle,radius+.08)])
    }
    for(let i=0;i<n;i++){
      const next=(i+1)%n,prev=(i+n-1)%n
      if(open[i])continue
      const p=points[i],q=points[next],gate=open[next]||open[prev]
      if(!open[next])walls.push({p,q})
      if(gate||i%8===0&&!open[(i+2)%n]&&!open[(i+n-2)%n])walls.push({p,gate})
    }
  }
  // Sample by distance, not vertex count. Try both shoulders, skipping
  // short tracks, steep parcels, bridges and existing neighborhoods.
  for(const road of net.strokes){
    const {samples,width,kind}=road
    let run=0,next=kind==='trail'?3.4:1.85
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],dx=b.x-a.x,dz=b.z-a.z
      const len=Math.hypot(dx,dz)
      if(!len)continue
      const normal=Math.atan2(dz,dx)+Math.PI/2
      while(next<=run+len){
        const t=(next-run)/len,p=[a.x+t*dx,a.z+t*dz]
        next+=.35
        if(!dry(p)||river(...p)||w.villages.some(v=>distance(p,v)<radiusOf(v)+.78)||
          stops.some(v=>distance(p,v)<3.4)||net.junctions.some(j=>distance(p,j.p)<.75))continue
        for(const angle of [normal,normal+Math.PI]){
          const at=offset(p,angle,.39+width*.76)
          if(!empty(at,.285)||w.villages.some(v=>distance(at,v)<radiusOf(v)+.52))continue
          const role=rand(Math.round(at[0]*8),Math.round(at[1]*8),w.seed)>.5?'post':'inn'
          lots.push({p:at,r:.32,role,size:role==='post'?.61:.77,angle:-angle-Math.PI/2,tint:.45})
          stops.push(at)
          next+=kind==='trail'?6.65:4.35
          break
        }
      }
      run+=len
    }
  }
  return {lots,walls,lanes,plazas,stops}
}

export function drawStreets(ctx,plan){
  ctx.save()
  ctx.globalCompositeOperation='destination-over'
  ctx.lineWidth=.105
  ctx.strokeStyle='#d6b27e'
  ctx.fillStyle='#debb89'
  for(const lane of plan.lanes){
    ctx.beginPath()
    for(const p of lane)ctx.lineTo(...p)
    ctx.stroke()
  }
  for(const {center,r} of plan.plazas){
    ctx.beginPath();ctx.arc(...center,r,0,tau);ctx.fill()
  }
  ctx.restore()
}

export function buildPlaces(plan,height,place){
  const brick=0xb6aca0,trim=0x665047,slate=0x394e65,plaster=0xffe3b6
  for(const {p,q,gate} of plan.walls){
    const [x,z]=p,y=height(x,z)
    if(q){
      const [u,v]=q,top=Math.max(y,height(u,v)),bottom=Math.min(y,height(u,v))
      const angle=-Math.atan2(v-z,u-x),length=distance(p,q)
      place('cube',brick,(x+u)/2,(top+bottom)/2+.09,(z+v)/2,length+.025,top-bottom+.38,.115,angle)
      place('cube',0xe2d5bc,(x+u)/2,top+.29,(z+v)/2,length+.025,.05,.137,angle)
      for(const f of [.23,.73])place('cube',brick,x+(u-x)*f,top+.34,z+(v-z)*f,.07,.08,.115,angle)
    }else{
      place('trunk',0xd1c6ad,x,y+.17,z,.147,.64,.147)
      place('trunk',brick,x,y+.48,z,.161,.095,.161)
      place('pine',gate?0x953f2d:slate,x,y+.635,z,.185,.29,.185)
    }
  }
  const roofs=[0xa13728,0xbd482b,0xd6743d,0x884032,0x476278]
  for(const {p:[x,z],role,size:s,angle:a,tint} of plan.lots){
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
