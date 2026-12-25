import {brush,center,gridCount,hex,inGrid,key,rand} from './world.js'
import {anchors} from './segments.js'
import {distance,ring} from './landmarks.js'
import {swimLoop} from './whale-sites.js'

const tau=2*Math.PI

// Locate the actual summit, including displaced ridges and local peak brushes.
// Check the full wing sweep against neighboring peaks before assigning altitude.
function summit(w,h,q,r){
  const k=key(q,r),f=w.features?.[k],origin=center(q,r)
  const level=f?.heights
  const eligible=n=>!n||n>=3
  let p,y=0
  function sample(point){
    const height=h(...point)
    if(height>y){p=point;y=height}
  }
  if(w.cells[k]===3&&eligible(level?.land)||f?.relief===3&&eligible(level?.peak)){
    sample(origin)
    for(const point of ring(origin,.32,10))sample(point)
    for(const point of ring(origin,.60,16))sample(point)
  }
  for(let i=0;i<7;i++)if(f?.peaks&(1<<i)&&eligible(level?.[i])){
    const [u,v]=anchors[i]
    sample([origin[0]+u,origin[1]+v])
  }
  if(!p)return
  for(const point of ring(p,.14,8))sample(point)
  // Isolated peaks taper sharply toward the sea, even on Towering.
  const high=level&&Object.values(level).some(n=>n>=3)
  if(y<(high?1.25:2.25))return
  let top=y
  for(const radius of [.57,.84,1.1,1.36,1.62]){
    for(const point of ring(p,radius,36)){
      if(!inGrid(w,...hex(...point)))return
      top=Math.max(top,h(...point))
    }
  }
  if(top>y+.36)return
  return {p,y:top+.68}
}

export function* dragonSites(w,h,pool,frequency,add){
  const placed=[]
  for(const {q,r,priority} of pool.sort((a,b)=>a.priority-b.priority)){
    if(priority>[0,.08,.20,.55][frequency])break
    if(placed.some(p=>distance(p,center(q,r))<10))continue
    yield
    const peak=summit(w,h,q,r)
    if(!peak)continue
    add('dragon',peak.p,peak.y,{reach:1.7,turn:rand(q,r,w.seed+6234)<.5?-1:1,
      period:14+rand(q,r,w.seed+6235)*6})
    placed.push(peak.p)
    if(placed.length>=frequency)return
  }
}

// Shore distance saturates at 2.4 units. Also require three complete rings
// of ocean around the lair, away from islands, ice, shallows and ship lanes.
function remote(w,ctx,sea,q,r,p){
  const cells=brush(q,r,3,w)
  if(cells.length!==37)return false
  for(const [u,v] of cells){
    const k=key(u,v),id=w.cells[k]??7
    if(id!==7&&id!==18||w.features?.[k]?.volcano||w.features?.[k]?.icebergs)return false
  }
  for(const [x,z] of [p,...ring(p,.34,8),...ring(p,.67,16)]){
    if(sea.depth(x,z)<.63||sea.distance(x,z)<2.35||!ctx.ocean(x,z)||sea.occupied(x,z,.23))return false
  }
  return true
}

export function* marineSites(w,ctx,sea,sites,frequency,add){
  const deep=[],shelf=[],placed=sites.filter(s=>s.kind==='whale')
  let n=0
  for(const k in w.cells){
    if(++n%128===0)yield
    const id=w.cells[k]
    if(w.features?.[k]||id!==7&&id!==19&&id!==18)continue
    const [q,r]=k.split(',').map(Number)
    const priority=rand(q,r,w.seed+6231)
    if(id===18){
      if(priority<[0,.05,.18,.52][frequency])deep.push({q,r,priority})
    }else shelf.push({q,r,priority})
  }
  const byPriority=(a,b)=>a.priority-b.priority
  for(const {q,r} of deep.sort(byPriority).slice(0,48)){
    yield
    const p=center(q,r)
    if(placed.some(s=>distance(p,s.p)<s.reach+1)||!remote(w,ctx,sea,q,r,p))continue
    placed.push(add('kraken',p,0,{reach:.86,period:32+rand(q,r,w.seed+6236)*14}))
    break
  }

  function safe(x,z){
    const [q,r]=hex(x,z),k=key(q,r),id=w.cells[k]??7
    return (id===7||id===19)&&inGrid(w,q,r)&&!w.features?.[k]&&!sea.colonies.has(k)&&
      !sea.floor?.has(k)&&ctx.ocean(x,z)&&sea.depth(x,z)>.174&&sea.distance(x,z)>.29&&!sea.occupied(x,z,.22)
  }
  let attempts=0,count=0
  const limit=Math.ceil(gridCount(w.gridSize??'standard')/165)
  for(const {q,r} of shelf.sort(byPriority)){
    if(++n%24===0)yield
    const p=center(q,r)
    if(!safe(...p)||placed.some(s=>distance(s.p,p)<s.reach+2.8))continue
    const a=tau*rand(q,r,w.seed+6232)
    for(let i=0;i<3;i++){
      if(++attempts>48)return
      yield
      const major=1.12-.25*i
      const route=swimLoop(p,a+i*2.094,major,major*.64,.19,safe)
      if(!route)continue
      placed.push(add('shark',route.p,-.07,{...route,reach:major+.31,speed:.24+.095*rand(q,r,w.seed+6233)}))
      if(++count>=limit)return
      break
    }
  }
}
