import {distance} from './landmarks.js'

// The worker verifies the shared route mask, bridges, village definitions
// and water first. Check terrain reads here, then compare neighboring
// streets and earlier parcels in generation order, including empty sites.
export function farmCache(recorder,prior){
  const entries=new Map()
  let bytes=0
  if(recorder&&prior)for(const [key,entry] of prior.entries){
    if(!entry.reads||entry.reads.outside||!recorder.matches(entry.reads))continue
    entries.set(key,entry)
    bytes+=entry.size
  }
  function begin(plan,district,site,reach,near){
    const key=district.index
    const tracks=plan.tracks.filter(line=>line.some(near))
    const lots=plan.landmarks.filter(l=>near(l.p)).map(l=>[l.p,l.r])
    const plots=(plan.rural??[]).filter(f=>!f.reason&&near(f.p))
    const fields=plan.fields.filter(f=>near(f.p))
    // Homesteads check cottages up to 2.5 units from the candidate field.
    const cottages=plan.farms.filter(l=>l.role==='cottage'&&distance(l.p,site)<=reach+2.5)
    const streets=recorder&&[
      district.local,district.rank,district.hub,district.arms,district.lanes,district.gates,
      plan.lots.filter(l=>near(l.p)).map(l=>[l.p,l.r]),
      plan.lanes.filter(line=>line.some(near)),
      plan.boundaries.filter(poly=>poly.some(near)),
      plan.ports.filter(d=>near(d.base)).map(d=>d.base)
    ]
    const inputs=JSON.stringify([tracks,lots,fields,plots,cottages,streets])
    const previous=entries.get(key)
    if(previous?.inputs===inputs){
      if(previous.reads)recorder.replay(previous.reads)
      const {fields,tracks,farms}=previous
      district.fields.push(...fields)
      district.tracks.push(...tracks)
      plan.fields.push(...fields)
      plan.tracks.push(...tracks)
      plan.farms.push(...farms)
      return {reused:true}
    }
    if(previous){
      entries.delete(key)
      bytes-=previous.size
    }
    recorder?.start()
    const first=plan.farms.length
    return {save(){
      // Bound retained signatures on very dense imports.
      const reads=recorder?.stop()
      const size=inputs.length*2+(reads?32*reads.tiles.size+64*Object.values(reads.keys).reduce((n,s)=>n+s.size,0):0)
      if(bytes+size>2_000_000)return
      bytes+=size
      entries.set(key,{inputs,size,reads,fields:district.fields,tracks:district.tracks,farms:plan.farms.slice(first)})
    }}
  }
  return {begin,entries}
}
