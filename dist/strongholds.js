import {bearing,distance,offset,ring} from './landmarks.js'
import {project} from './road-geometry.js'
import {fortify} from './fortifications.js'
import {inSite} from './outlines.js'
import {laneWidth} from './scale.js'
import {footprints} from './models.js'
import {lotFloor} from './biomes.js'

// Use the same lot, wall and gate records as towns so previews, export,
// the worker and the instanced renderer all see the same structure.
export function stronghold(site,w,net,height,occupied,river,plan,roll,local){
  const castle=site[2]==='Castle',hub=site.slice(0,2)
  const width=castle?.255:.182,depth=castle?.202:.142
  const road=net.nearest(hub,1.05)
  const through=road&&road.d<depth
  let facing=road?bearing(hub,road.p):Math.PI*(.22+.56*roll())
  // A central crossing needs a clear axis from one gate to the other.
  if(through&&road.d<.095){
    for(const seg of net.segments(hub,.1)){
      if(seg.road!==road.road||project(hub,seg).d>road.d+.0001)continue
      facing=Math.atan2(seg.b.z-seg.a.z,seg.b.x-seg.a.x)
      break
    }
  }
  const axis=facing-Math.PI/2
  const point=(u,v)=>offset(offset(hub,axis,u),facing,v)
  const poly=[point(-width,depth),point(width,depth),point(width,-depth),point(-width,-depth)]
  const dry=p=>height(...p)>lotFloor&&!river(...p)
  const samples=[hub]
  for(let i=-5;i<=5;i++)for(let j=-4;j<=4;j++)samples.push(point(i*width/5,j*depth/4))
  for(const p of poly)samples.push(...ring(p,.048,8))
  const levels=samples.map(p=>height(...p))
  if(!samples.every(dry)||Math.max(...levels)-Math.min(...levels)>.14)return
  const lanes=[],lots=[],walls=[],gates=[]
  const side=roll()>.5?1:-1
  function building(role,u,v,size){
    const [w,,d]=footprints[role],halfW=w*size/2,halfD=d*size/2
    const p=point(u*side,v),r=Math.hypot(halfW,halfD)
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>point(u*side+halfW*a,v+halfD*b))
    const ground=[p,...corners]
    const levels=ground.map(q=>height(...q)),low=Math.min(...levels),high=Math.max(...levels)
    if(high-low>.055||ground.some(q=>occupied(...q)||!dry(q))||[...ground,...ring(p,Math.min(halfW,halfD),4,axis)].some(q=>{
      const near=net.nearest(q,.126)
      return near&&near.d<near.road.width*.55+.009
    }))return
    lots.push({p,role,size,tint:roll(),angle:-axis,r,halfW,halfD,corners,low,high})
    return true
  }
  // Leave a clear central court and a route through the gate. When a
  // highway crosses the site, try a smaller keep on the opposite flank.
  if(castle){
    if(!building('keep',-.094,-.06,.257)&&!building('keep',.122,-.05,.204)&&
      !building('keep',-.122,-.05,.204))return
    const flank=lots[0].p
    const wing=distance(flank,point(.132*side,0))>.14?1:-1
    building('hall',.136*wing,-.072,.167)
    building('hut',.155*wing,.069,.135)
  }else{
    if(!building('hall',-.082,-.032,.159)&&!building('hall',.082,-.032,.159))return
    building('hut',distance(lots[0].p,point(.09*side,0))>.1?.09:-.09,.012,.117)
  }
  const gate=point(0,depth)
  const exit=road&&!through?road.p:point(0,depth+.095)
  const clear=p=>dry(p)&&!w.villages.some(v=>v!==site&&inSite(v,p,.025))
  const path=[point(0,depth*.32),gate]
  const count=Math.ceil(distance(gate,exit)/.026)
  for(let j=1;j<=count;j++){
    const p=offset(gate,bearing(gate,exit),distance(gate,exit)*j/count)
    if(!clear(p)){path.length=2;break}
    path.push(p)
  }
  if(path.length===2&&clear(point(0,depth+.04)))path.push(point(0,depth+.04))
  if(!through)lanes.push(path)
  if(road&&road.d<Math.hypot(width,depth)+.045){
    fortify(poly,lanes,net,{walls,gates},dry,occupied,lots)
    if(!gates.length&&through){
      walls.length=0
      lanes.push(path)
      fortify(poly,lanes,net,{walls,gates},dry,occupied,lots)
    }
    if(!gates.length)return
  }else{
    // Short wall spans follow changes of grade without a tower per segment.
    const a=point(-.067,depth),b=point(.067,depth)
    gates.push({p:a,q:b,width:laneWidth})
    for(const p of [a,b])walls.push({p,gate:true,angle:-axis})
    for(const p of poly)walls.push({p,angle:-axis,roof:castle})
    const chain=[b,...poly.slice(1),poly[0],a]
    for(let i=1;i<chain.length;i++){
      const p=chain[i-1],q=chain[i],d=distance(p,q),n=Math.ceil(d/.105)
      let prev=p
      for(let j=1;j<=n;j++){
        const next=offset(p,bearing(p,q),d*j/n)
        walls.push({p:prev,q:next})
        prev=next
      }
    }
  }
  for(const wall of walls)wall.stronghold=site[2]
  for(const gate of gates)gate.stronghold=site[2]
  const district={stronghold:site[2],index:w.villages.indexOf(site),arms:lanes,hub,rank:0,
    local,lots,lanes,ports:[],boundaries:[poly],fields:[],tracks:[]}
  plan.districts.push(district)
  plan.lots.push(...lots)
  plan.walls.push(...walls)
  plan.gates.push(...gates)
  plan.boundaries.push(poly)
  plan.lanes.push(...lanes)
  plan.plazas.push({center:point(0,depth*.45),r:castle?.071:.046})
}
