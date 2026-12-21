import {center,rand,localSeed} from './world.js'

// Horizontal offset, cross-track offset, length and breadth of each summit.
// Each family has a different shoreline, canopy or bare rock profile.
const shapes=[
  ['cay',[0,0,.58,.37],[.32,.13,.34,.25]],
  ['crag',[0,0,.44,.38],[-.48,.14,.22,.18],[.51,-.1,.18,.18]],
  ['twins',[-.35,0,.32,.32],[.43,.09,.28,.25]],
  ['chain',[-.59,.12,.21,.17],[0,0,.27,.22],[.58,.18,.20,.18]],
  ['crescent',[0,-.13,.48,.29],[-.38,.02,.26,.29],[.43,.07,.23,.31],[-.52,.4,.17,.16]],
  ['grove',[0,0,.52,.47],[.44,-.23,.26,.2],[-.48,.11,.25,.24]],
  ['skerries',[-.53,-.24,.2,.16],[0,0,.24,.21],[.52,.24,.21,.18],[-.3,.5,.18,.16],[.39,-.48,.17,.15]]
]
export function islands(w){
  const parts=[]
  for(const k of Object.keys(w.cells).sort()){
    if(w.cells[k]!==17||w.features?.[k]?.volcano)continue
    const [q,r]=k.split(',').map(Number),[cx,cz]=center(q,r)
    const roll=i=>rand(q,r,localSeed(w,k)+901+i)
    // Cycle families on repeat clicks so the silhouette always changes.
    const index=Math.floor(rand(q,r,w.seed+33)*shapes.length)
    const [family,...summits]=shapes[(index+(w.variants?.[k]??0))%shapes.length]
    const a=roll(0)*Math.PI*2,c=Math.cos(a),s=Math.sin(a)
    const rocky=family==='crag'||family==='skerries'
    for(const [i,[u,v,radius,width]] of summits.entries()){
      parts.push({family,source:k,x:cx+c*u-s*v,z:cz+s*u+c*v,angle:a+(roll(i+1)-.5)*.56,
        radius,width,rocky,top:(rocky?1.04:.64)*radius*(.86+.26*roll(i+12))})
    }
  }
  return parts
}
