import {inSite} from './outlines.js'
import {rand,clamp} from './world.js'
import {radiusOf} from './biomes.js'

export const offset=([x,z],a,d)=>[x+Math.cos(a)*d,z+Math.sin(a)*d]
export const distance=([x,z],[u,v])=>Math.hypot(x-u,z-v)
export const bearing=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0])
export const ring=(p,r,n,start=0)=>Array.from({length:n},(_,i)=>offset(p,start+i*2*Math.PI/n,r))
export function closest(p,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1]
  const t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1))
  return [a[0]+t*dx,a[1]+t*dz]
}
export function along(lanes,p,r){
  return lanes.some(line=>line.some((b,i)=>i&&distance(p,closest(p,line[i-1],b))<r))
}

// Search from the settlement toward actual shorelines. A bay needs a
// continuous strip of dry land to the jetty and clear water for the hull.
export function waterfront(site,w,height,river,{channels=[],ocean=()=>true,blocked=()=>false},ports){
  const start=site.slice(0,2),reach=radiusOf(site)+.12
  if(height(...start)<.12||river(...start))return []
  const near=p=>ports.some(d=>distance(d.boat,p)<.38)
  const inBounds=p=>Math.max(...p.map(Math.abs))<31.8
  const open=p=>inBounds(p)&&!blocked(...p)&&!w.villages.some(v=>v!==site&&inSite(v,p,.07))
  const clear=p=>open(p)&&!river(...p)&&height(...p)>.006
  let coast,stream
  for(const p of ring(start,reach,48)){
    const a=bearing(start,p)
    for(let d=.02;d<=reach;d+=.02){
      const bank=offset(start,a,d)
      if(!open(bank)||river(...bank))break
      if(height(...bank)>.006)continue
      const boat=offset(bank,a,.25),side=a+Math.PI/2
      if(near(boat)||![.06,.14,.22].every(t=>[0,-.055,.055].every(s=>{
        const v=offset(offset(bank,a,t),side,s)
        return open(v)&&height(...v)<.002
      }))||![0,-.125,.125].every(t=>{
        const v=offset(boat,side,t)
        return open(v)&&height(...v)<.002
      }))break
      const base=offset(bank,a,-.08)
      if(!clear(base))break
      const score=d+height(...base)*2.6
      if(!coast||score<coast.score){
        coast={base,end:offset(bank,a,.165),boat,angle:side,kind:ocean(...boat)?'sea':'lake',score}
      }
      break
    }
  }
  for(const {samples,delta} of channels){
    if(delta)continue
    for(let i=1;i<samples.length;i++){
      const u=samples[i-1],v=samples[i],a=[u.x,u.z],b=[v.x,v.z]
      const boat=closest(start,a,b),d=distance(start,boat),width=(u.width+v.width)*.5
      if(d-width/2>reach||d<width*.6+.06||!open(boat)||height(...boat)<.058||near(boat))continue
      if(coast&&distance(boat,coast.boat)<.48)continue
      const angle=bearing(a,b),normal=angle+(Math.sin(bearing(boat,start)-angle)>0?1:-1)*Math.PI/2
      const base=offset(boat,normal,width*.76+.052),end=offset(boat,normal,width*.30)
      const score=d+Math.abs(height(...base)-height(...boat))*2
      if(stream&&score>=stream.score||!clear(base)||!open(end))continue
      const n=Math.ceil(distance(start,base)/.025)
      if(!Array.from({length:n},(_,j)=>offset(start,bearing(start,base),j*distance(start,base)/n)).every(clear))continue
      stream={base,end,boat,angle,kind:'river',score,width}
    }
  }
  return [coast,stream].filter(Boolean)
}

export function canMove(plan,w,height,occupied,p,id){
  if(!p||Math.max(...p.map(Math.abs))>30||w.villages.some(v=>inSite(v,p,.16)))return false
  if(plan.landmarks.some(l=>l.id!==id&&(distance(p,l.p)<.33||distance(p,l.home)<.33)))return false
  if(plan.rural?.some(f=>!f.reason&&distance(p,f.p)<f.r+.14))return false
  if(plan.fields?.some(f=>distance(p,f.p)<f.r+.14)||along(plan.tracks??[],p,.11))return false
  if(plan.ports.some(l=>distance(p,l.base)<.22)||along(plan.lanes,p,.14))return false
  const levels=[p,...ring(p,.115,10)].map(v=>occupied(...v)?0:height(...v))
  return Math.min(...levels)>.115&&Math.max(...levels)-Math.min(...levels)<.111
}

// Establish the route's original stops before applying manual positions.
// Moving one landmark never changes the spacing or IDs of the others.
export function addStops(plan,w,net,channels,height,occupied,river){
  const {landmarks,stops,lots}=plan
  function offer(p,normal,width,water,role){
    if(height(...p)<.1||!water&&river(...p)||w.villages.some(v=>inSite(v,p,.4))||
      landmarks.some(l=>distance(l.home,p)<(water?2.25:3.48))||
      net.junctions.some(j=>distance(p,j.p)<.45))return false
    const id=(water?'w':'r')+':'+p.map(x=>Math.round(x*100)).join(',')
    for(const angle of [normal,normal+Math.PI]){
      const home=offset(p,angle,(water?.185:.335)+width*.78)
      if(w.rural?.some(f=>!f[3]&&distance(f,home)<.45)||!canMove(plan,w,height,occupied,home,id))continue
      const tint=rand(Math.round(p[0]*10),Math.round(p[1]*10),w.seed)
      const lot={home,p:home,id,r:.115,role,size:role==='inn'?.26:.22,angle:-angle-Math.PI/2,tint}
      landmarks.push(lot)
      return true
    }
    return false
  }
  for(const {samples,width,kind} of net.strokes){
    let run=0,next=kind==='trail'?1.45:1.05,count=0
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)
      if(!len)continue
      while(next<=run+len){
        const t=(next-run)/len,p=[a.x+t*dx,a.z+t*dz]
        const names=kind==='trail'?['camp','post','inn']:['inn','post','stall','camp']
        const role=names[(count+Math.floor(rand(Math.round(samples[0].x*10),Math.round(samples[0].z*10),w.seed)*names.length))%names.length]
        next+=.28
        if(offer(p,Math.atan2(dz,dx)+Math.PI/2,width,false,role)){
          count++
          next+=kind==='trail'?4.55:3.62
        }
      }
      run+=len
    }
  }
  // River reaches are split into short directed segments at junctions.
  // Keep a distance counter per source, independent of segment density.
  const runs=new Map()
  for(const {samples,delta,path} of channels){
    if(delta)continue
    let remaining=runs.get(path)??.75
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)
      if(!len)continue
      while(remaining<=len){
        const p=[a.x+dx*remaining/len,a.z+dz*remaining/len]
        const role=['mill','camp','hut','post'][Math.floor(rand(Math.round(p[0]*10),Math.round(p[1]*10),w.seed)*4)]
        remaining+=offer(p,Math.atan2(dz,dx)+Math.PI/2,a.width,true,role)?3.14:.24
      }
      runs.set(path,remaining-len)
    }
  }
  for(const l of landmarks){
    const move=w.moves?.[l.id]
    if(move&&canMove(plan,w,height,occupied,move,l.id))l.p=move
    stops.push(l.p)
    lots.push(l)
  }
}
