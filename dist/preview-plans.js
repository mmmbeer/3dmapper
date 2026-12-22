import {sampleGrid} from './generation-core.js'
import {townGrade} from './mesh-generation.js'
import {onBridge} from './bridges.js'
import {planPlaces,enoughLots} from './settlements.js'
import {setGrade} from './valleys.js'
import {rivers} from './rivers.js'

function previewHeight(changes,pos,n){
  const preview={getY:k=>changes.get(k)?.h??pos.getY(k)}
  return (x,z)=>sampleGrid(x,z,preview,n)
}

// Pass the sparse grade across the worker boundary, never a closure.
export function restoreHeight(plan,pos,n){
  if(plan?.previewChanges){
    plan.previewHeight=previewHeight(plan.previewChanges,pos,n)
    delete plan.previewChanges
  }
  return plan
}

export function siteLayout({world,plan,elevation,pos,network,nearPath,onRiver,channels,bridges,ocean,lake,natural,protectedBank,n},site,old,joined,carve,level,noFarms=false){
  let height=elevation,changes
  if(carve||level||site[6]?.valley||site[6]?.level){
    const patch=townGrade(site,world,natural,protectedBank,n,carve,level)
    if(patch){
      setGrade(site,patch.kind,patch.floor)
      changes=patch.changes
    }
  }
  // A smaller site or a switch back to natural terrain must also preview
  // the ground exposed by removing the old grade.
  for(const prior of joined??(old?[old]:[])){
    if(!prior[6]?.level&&!prior[6]?.valley)continue
    const previous=townGrade(prior,world,natural,protectedBank,n)
    if(!previous)continue
    changes??=new Map()
    for(const k of previous.changes.keys())if(!changes.has(k))changes.set(k,{h:natural[k]})
  }
  if(changes)height=previewHeight(changes,pos,n)
  // An elongated district may face a neighbor beyond the anchor's
  // normal search radius. Include both settlements' farm belts.
  const span=site[5]?Math.max(...site[5].map(p=>Math.hypot(p[0]-site[0],p[1]-site[1]))):.62
  const villages=world.villages.filter(v=>v!==old&&!joined?.includes(v)&&(v[5]||Math.hypot(v[0]-site[0],v[1]-site[1])<span+3.6))
  const index=old?world.villages.indexOf(old):world.villages.length
  const context=plan.districts.filter(d=>villages.includes(world.villages[d.index])).map(d=>({
    ...d,before:d.index<index
  }))
  const rural=plan.rural.filter(f=>!f.reason&&Math.hypot(f.p[0]-site[0],f.p[1]-site[1])<span+2.6+f.r)
  const stops=plan.landmarks.filter(l=>Math.hypot(l.p[0]-site[0],l.p[1]-site[1])<span+2)
  villages.push(site)
  const sample=planPlaces({...world,villages},network,height,nearPath,onRiver,{
    channels,ocean,lake,blocked:(x,z)=>onBridge(bridges,x,z,.12),noStops:true,noFarms,focus:site,context,stops,rural
  })
  if(changes)sample.previewChanges=changes
  return enoughLots(sample,site)?sample:null
}

export function springLines(points,width,water,height,ocean,world,ponds){
  if(!points)return null
  if(!points.some(([x,z])=>water.basinAt(x,z,height(x,z),width)))return [points]
  // Preview the inlet and the spillway as separate strokes. Keep the
  // lake and its outlet derived, so they follow later terrain edits.
  const draft={points,width,type:'River',linear:true}
  const parts=rivers([draft],height,ocean,world.seed,world.villages,ponds(),world)
  return parts.map(c=>c.samples.map(p=>[p.x,p.z]))
}
