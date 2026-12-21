import {distance} from './landmarks.js'

// Lifetime is one unchanged terrain, road graph and district layout.
// Only landmarks, painted parcels and earlier districts can change.
// Compare their actual local geometry in generation order. This also
// propagates changes across neighboring districts sharing an approach.
export function farmCache(){
  const entries=new Map()
  let bytes=0
  function begin(plan,district,site,reach,near){
    const key=district.index
    const tracks=plan.tracks.filter(line=>line.some(near))
    const lots=plan.landmarks.filter(l=>near(l.p)).map(l=>[l.p,l.r])
    const plots=(plan.rural??[]).filter(f=>!f.reason&&near(f.p))
    const fields=plan.fields.filter(f=>near(f.p))
    // Homesteads check cottages up to 2.5 units from the candidate field.
    const cottages=plan.farms.filter(l=>l.role==='cottage'&&distance(l.p,site)<=reach+2.5)
    const inputs=JSON.stringify([tracks,lots,fields,plots,cottages])
    const previous=entries.get(key)
    if(previous?.inputs===inputs){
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
      bytes-=previous.inputs.length*2
    }
    const first=plan.farms.length
    return {save(){
      // Bound retained signatures on very dense imports.
      if(bytes+inputs.length*2>2_000_000)return
      bytes+=inputs.length*2
      entries.set(key,{inputs,fields:district.fields,tracks:district.tracks,farms:plan.farms.slice(first)})
    }}
  }
  return {begin}
}
