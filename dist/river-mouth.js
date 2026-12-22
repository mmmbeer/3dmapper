import {distance,ease,inside} from './river-math.js'

function blendBank(bank,blend){
  let run=0
  for(let i=0;i<bank.length&&run<blend;i++){
    const p=bank[i]
    if(i)run+=distance(p,bank[i-1])
    p.estuary=Math.max(p.estuary??0,1-ease(run/blend))
  }
}

// Keep the mixing zone separate from the editable river and road crossings.
export function outlet(bank,height,ocean,blend=.55){
  blendBank(bank,blend)
  const tip=bank[0]
  const from=bank.find(p=>distance(p,tip)>=.25)??bank.at(-1)
  const length=distance(tip,from)
  if(!length)return
  const dx=(tip.x-from.x)/length,dz=(tip.z-from.z)/length
  let reach=0
  for(let i=1;i<=18;i++){
    const x=tip.x+dx*i*.04,z=tip.z+dz*i*.04
    if(!inside(x,z)||!ocean(x,z)||height(x,z)>.001)break
    reach=i*.04
  }
  if(reach)return {dx,dz,reach}
}

export function drawOutlets(ctx,channels){
  for(const c of channels){
    const mouth=c.outlet??c.lakeMouth
    if(!mouth)continue
    const {dx,dz,reach}=mouth,{x,z,width}=c.samples.at(mouth.reverse?0:-1)
    const length=Math.min(reach,(c.lakeMouth?.065:.12)+width*1.45)
    const ex=x+dx*length,ez=z+dz*length
    // A darker core persists briefly as the plume disperses into shallows.
    for(const [start,end,color] of [[.64,1.75,'#69c6be'],[.5,1.2,'#37b8bb'],[.32,.53,'#219eb1']]){
      const gradient=ctx.createLinearGradient?.(x,z,ex,ez)
      if(!gradient)break
      gradient.addColorStop(0,color)
      gradient.addColorStop(.42,color+'74')
      gradient.addColorStop(1,color+'00')
      const a=start*width,b=Math.min(end*width,a+length*.38)
      ctx.fillStyle=gradient
      ctx.beginPath()
      ctx.moveTo(x-dz*a,z+dx*a)
      ctx.lineTo(ex-dz*b,ez+dx*b)
      ctx.lineTo(ex+dz*b,ez-dx*b)
      ctx.lineTo(x+dz*a,z-dx*a)
      ctx.fill()
    }
  }
}
