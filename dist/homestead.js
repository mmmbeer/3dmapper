import {distance,closest,bearing,offset,ring} from './landmarks.js'
import {fieldPoint,inside,between} from './parcels.js'
import {rand} from './world.js'

// Face the access gate from a small, level yard near the headland. The
// cottage serves neighboring fields too, so a row doesn't become a town.
export function homestead(field,heights,houses,seed){
  if(field.orchard||field.building)return
  const {poly,p,gate}=field
  const tint=rand(Math.round(p[0]*107),Math.round(p[1]*107),seed+941)
  const entry=gate?.center??fieldPoint(poly,tint<.5?.2:.8,0)
  const close=houses.filter(l=>l.role==='cottage'&&distance(l.p,p)<2.5)
  let best
  for(const u of [.18,.82,.32,.68,.5])for(const v of [.18,.82,.31,.69,.5]){
    const q=fieldPoint(poly,u,v)
    const d=distance(entry,q)
    if(d>.41||close.some(l=>distance(q,l.p)<1.28))continue
    const score=Math.abs(d-.142)+.06*Math.min(u,1-u)+.04*Math.min(v,1-v)
    if(best&&score>=best.score)continue
    if(poly.some((a,i)=>distance(q,closest(q,a,poly[(i+1)%poly.length]))<.094))continue
    if(!inside(q,poly)||[.15,.32,.5,.7,.89].some(t=>!inside(between(entry,q,t),poly)))continue
    const levels=[q,...ring(q,.067,8)].map(a=>heights(...a))
    const low=Math.min(...levels),high=Math.max(...levels)
    if(high-low>.038)continue
    best={q,score,low,high}
  }
  if(!best)return
  const {q,low,high}=best
  const a=bearing(q,entry),size=.159+.019*tint
  const lot={role:'cottage',p:q,angle:Math.PI/2-a,low,high,halfW:size*.27,halfD:size*.29,tint,size}
  field.building=lot
  field.yard=ring(q,.087,10,a)
  if(gate)field.drive=[entry,offset(q,a,.04)]
  return lot
}
