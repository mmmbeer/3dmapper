import {hex,key} from './world.js'
import {iceId} from './biomes.js'
import {ring} from './landmarks.js'

// Read the crowns already rendered by the scenery worker. Keep just one
// exposed treetop per hex, in the cancellable idle survey.
export function* treetops(objects){
  const tops=new Map()
  for(const obj of objects??[]){
    if(!['kapok','jungleFig','featherPalm'].includes(obj.geometry?.userData.species))continue
    const vertices=obj.geometry.attributes.position
    let j=0
    for(let i=1;i<vertices.count;i++)if(vertices.getY(i)>vertices.getY(j))j=i
    const x=vertices.getX(j),y=vertices.getY(j),z=vertices.getZ(j)
    const m=obj.instanceMatrix.array
    for(let i=0;i<obj.count;i++){
      if(i%64===0)yield
      const a=i*16
      const k=key(...hex(m[a+12],m[a+14])),height=m[a+13]+m[a+5]*y
      if(tops.get(k)?.y>=height)continue
      tops.set(k,{p:[m[a+12]+m[a]*x+m[a+8]*z,m[a+14]+m[a+2]*x+m[a+10]*z],y:height})
    }
  }
  return tops
}

export function groundBird(land,ctx,add,species,p,seed){
  for(const point of [p,...ring(p,.22,4,seed*6.28)]){
    const y=land.elevation(...point)
    if(y<.035||ctx.nearPath(...point)||land.onRiver(...point)||ctx.lake?.(...point))continue
    if(ring(point,.037,4).some(q=>Math.abs(land.elevation(...q)-y)>.017))continue
    if(land.plan.lots.some(l=>Math.hypot(point[0]-l.p[0],point[1]-l.p[1])<.23))continue
    return add('birds',point,y,{species,rest:true,reach:.13})
  }
}

export function habitat(id,high,forest,rain,cold,seed){
  if([5,30,iceId].includes(id)&&!high&&!forest)return {idle:'penguin'}
  if([15,16,17,31].includes(id))return {fly:seed<.5?'gull':'seagull',idle:'restGull'}
  if(high||id===4&&seed<.22)return {fly:'eagle',idle:'restEagle'}
  if(forest&&rain&&!cold)return {fly:'parrot',idle:'restParrot'}
  if(forest||[0,2,21,24].includes(id)&&seed<.15)return {fly:'bird'}
  return {}
}
