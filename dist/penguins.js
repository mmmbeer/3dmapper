import {clamp,mix,rand} from './world.js'
import {bearing,distance,offset,ring} from './landmarks.js'

const tau=2*Math.PI
const smooth=u=>u*u*(3-2*u)

// Survey a short loop around each bird. Sample heights here so animation
// never needs to query terrain, even when the camera moves between steps.
function walker(land,ctx,p,seed){
  const y=land.elevation(...p)
  if(y<.035||land.plan.lots.some(l=>distance(p,l.p)<.27))return
  const id=Math.floor(seed*4294967296),route=[]
  const direction=seed<.5?-1:1
  const clear=(q,h)=>h>=.025&&Math.abs(h-y)<=.017&&
    !ctx.nearPath(...q)&&!land.onRiver(...q)&&!ctx.lake?.(...q)
  if(!clear(p,y))return
  for(let i=0;i<4;i++){
    const a=seed*tau+direction*(i+.32*rand(id,i,1))*Math.PI/2
    const q=offset(p,a,.026+.011*rand(id,i,2))
    const h=land.elevation(...q)
    if(!clear(q,h))return
    route.push({p:q,y:h,wait:3+4*rand(id,i,3),duration:1.2+.55*rand(id,i,4)})
  }
  for(const q of ring(p,.054,6))if(!clear(q,land.elevation(...q)))return
  let period=0
  for(let i=0;i<route.length;i++){
    const leg=route[i]
    leg.heading=bearing(leg.p,route[(i+1)%route.length].p)
    period+=leg.wait+leg.duration
  }
  return {species:'penguin',p,y,seed,route,period}
}

export function penguins(land,ctx,add,p,seed,groups){
  const id=Math.floor(seed*4294967296)
  for(const point of [p,...ring(p,.22,4,seed*tau)]){
    const bird=walker(land,ctx,point,seed)
    if(!bird)continue
    const site=add('birds',point,bird.y,{...bird,rest:true,reach:.16})
    if(!groups||rand(id,0,5)<.28)return
    const companions=[],count=1+Math.floor(rand(id,0,6)*3)
    // Try several bearings so a blocked spot doesn't discard the group.
    for(let i=0;i<7&&companions.length<count;i++){
      const a=seed*tau+i*2.4
      const q=offset(point,a,.155+.051*rand(id,i,7))
      if(distance(q,p)>.34||companions.some(b=>distance(q,b.p)<.15))continue
      const other=walker(land,ctx,q,rand(id,i,8))
      if(other)companions.push(other)
    }
    if(companions.length){site.companions=companions;site.reach=.38}
    return
  }
}

// Turn toward the next leg before stepping. Use absolute time so hiding
// and restoring a group doesn't reset its animation or accumulate drift.
export function waddle({route,period,seed},t){
  let time=(t+period*seed)%period,i=0
  while(i<route.length-1&&time>=route[i].wait+route[i].duration){
    time-=route[i].wait+route[i].duration
    i++
  }
  const from=route[i],to=route[(i+1)%route.length]
  const last=route[(i+route.length-1)%route.length].heading
  const turn=from.heading-last
  const heading=last+Math.atan2(Math.sin(turn),Math.cos(turn))*smooth(clamp((time-from.wait+1.1)/1.1))
  const u=clamp((time-from.wait)/from.duration)
  const step=3*Math.PI*u,envelope=Math.sqrt(Math.sin(Math.PI*u))
  const rock=Math.sin(step)*envelope,stride=Math.cos(step)*envelope
  const travel=u-Math.sin(2*step)/(6*Math.PI)
  return {heading,rock,stride,y:mix(from.y,to.y,travel),
    p:[mix(from.p[0],to.p[0],travel),mix(from.p[1],to.p[1],travel)]}
}
