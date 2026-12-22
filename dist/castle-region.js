import {survey,ramparts,margin} from './site-survey.js'
import {bearing,offset,distance,ring,along} from './landmarks.js'
import {inside} from './outlines.js'
import {fortify} from './fortifications.js'
import {footprints} from './models.js'
import {symbolScale} from './scale.js'

// Run a lane from the parade ground across the first curtain wall.
// Restrict its outer end to the strip between that wall and the lasso.
function approach(hub,poly,g,heading){
  for(let i=0;i<24;i++){
    const angle=heading+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/12
    const line=[hub]
    for(let d=.025;d<86;d+=.025){
      const p=offset(hub,angle,d)
      if(!g.dry(p))break
      line.push(p)
      if(!inside(p,poly))return line
    }
  }
}

// Reserve a keep or command hall first, then fill the outer court with
// service buildings. Never let a second building displace the main hall.
function garrison(group,g,hub,poly,lanes,occupied,roll,castle,heading){
  const lots=[],area=group.length*g.step*g.step
  const scale=Math.min(symbolScale,Math.max(.64,Math.sqrt(area)*1.85))
  const target=Math.min(96,Math.ceil(area*(castle?12:9)/scale**2))
  const roster=castle?['hall','barn','cottage','stall','hut']:['barn','hut','stall','hut']
  const candidates=group.map(v=>({v,score:v.depth*g.step+roll()*.068}))
  candidates.sort((a,b)=>b.score-a.score)
  const face=heading-Math.PI/2
  function build(p,role,size){
    const [w,,d]=footprints[role],halfW=w*size/2,halfD=d*size/2,r=Math.hypot(halfW,halfD)
    if(distance(p,hub)<r+.045*scale||along(lanes,p,r+.027*scale))return false
    if(lots.some(l=>distance(l.p,p)<l.r+r+.012))return false
    const road=g.net.nearest(p,r+.17)
    if(road&&road.d<r+.55*road.road.width+.01)return false
    if(!inside(p,poly)||margin(p,poly)<r+.035*scale)return false
    const angle=face+Math.round((bearing(p,hub)-heading)/(Math.PI/2))*Math.PI/2
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
      offset(offset(p,angle,i*halfW),angle+Math.PI/2,j*halfD))
    const probes=[p,...corners,...ring(p,Math.min(halfW,halfD),4,angle)]
    if(probes.some(q=>!g.dry(q)||occupied(...q)||g.cells[g.index(q)]?.group!==group))return false
    const levels=probes.map(q=>g.height(...q)),low=Math.min(...levels),high=Math.max(...levels)
    if(high-low>.055)return false
    lots.push({p,role,size,angle:-angle,tint:roll(),r,halfW,halfD,corners,low,high})
    return true
  }
  const primary=castle?'keep':'hall'
  for(const factor of [1,.79,.60]){
    const size=(castle?.308:.232)*scale*factor*(.93+.14*roll())
    if(candidates.some(({v})=>build(v.p,primary,size)))break
  }
  if(!lots.length)return lots
  // Leave the open space near the hub clear. Prefer wall frontage.
  candidates.sort((a,b)=>Math.abs(a.score-.15)-Math.abs(b.score-.15))
  for(const {v} of candidates){
    if(lots.length>=target)break
    const role=castle&&lots.length===1?'hall':roster[Math.floor(roll()*roster.length)]
    build(v.p,role,(role==='hall'?.172:.115)*scale*(.87+.32*roll()))
  }
  return lots
}

export function paintedStronghold(site,w,net,height,occupied,river,plan,roll,local){
  const type=site[2],castle=type==='Castle'
  const g=survey(site[5],height,river,net,w,site[6]?.holes??[],site[6]?.valley)
  // A cut across the lasso must not create a second keep on another bank.
  const group=g.cells[g.index(site)]?.group
  const ground=g.groups.includes(group)?group:g.groups[0]
  if(!ground)return
  const center=ground.reduce((best,v)=>v.depth>best.depth? v:best)
  const hub=center.p
  const poly=ramparts(ground,g).find(loop=>inside(hub,loop))
  if(!poly)return
  const road=net.nearest(hub,2.4)
  const heading=road&&road.d>.04?bearing(hub,road.p):roll()*Math.PI*2
  const walls=[],gates=[],lanes=[]
  const through=ground.some(v=>v.road)
  if(through)fortify(poly,lanes,net,{walls,gates},g.dry,occupied)
  if(!gates.length){
    walls.length=0
    const lane=approach(hub,poly,g,heading)
    if(!lane)return
    lanes.push(lane)
    fortify(poly,lanes,net,{walls,gates},g.dry,occupied)
  }
  if(!gates.length||!walls.some(s=>s.q))return
  const lots=garrison(ground,g,hub,poly,lanes,occupied,roll,castle,heading)
  if(!lots.length)return
  const square=roll()<.36
  for(const wall of walls){
    wall.stronghold=type
    if(!wall.q&&!wall.gate){
      wall.roof=castle&&roll()>.32
      wall.square=square
      wall.towerScale=.82+.33*roll()
    }
  }
  for(const gate of gates)gate.stronghold=type
  plan.districts.push({stronghold:type,painted:true,index:w.villages.indexOf(site),arms:lanes,hub,
    rank:0,local,lots,lanes,gates,ports:[],boundaries:[poly],fields:[],tracks:[]})
  plan.boundaries.push(poly)
  plan.plazas.push({center:hub,r:.058*symbolScale})
  for(const [key,data] of Object.entries({walls,gates,lanes,lots}))plan[key].push(...data)
}
