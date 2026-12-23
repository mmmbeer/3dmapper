import {bedNames} from './bed-brushes.js'
import {landscapes} from './landscape-brushes.js'
import {woods} from './segments.js'

const legacy={1:'forest',2:'hill',3:'mountain',14:'oasis',22:'volcano',51:'icebergs'}
const nameOf=id=>landscapes[id]?.[0]??legacy[id]
const next=n=>n%2147483646+1

// The first slot is the common variation. The remaining seven override
// individual segments. Unedited maps use the original random streams.
export function variation(f,name,index){
  const values=f?.variations?.[name]
  return (index===undefined?0:values?.[index+1])||values?.[0]||0
}
export const variedSeed=(seed,n)=>seed+Math.imul(n,104729)

function present(f,name,slot){
  const bit=1<<(slot-1)
  if(name.startsWith('bed.')){
    const part=name.slice(4)
    return Object.hasOwn(f.bed??{},part)&&(slot?f.bed[part][slot]:true)
  }
  switch(name){
    case 'forest':return slot?woods(f)&bit:woods(f)
    case 'hill':return slot?f.hills&bit:f.relief===2
    case 'mountain':return slot?f.peaks&bit:f.relief===3
    case 'oasis':return slot?f.pools&bit:f.oasis
    case 'icebergs':return !slot&&f.icebergs
    case 'volcano':return !slot&&f.volcano
    default:return Object.hasOwn(f.landscape??{},name)&&(slot?f.landscape[name]?.[slot]:true)
  }
}

export function validVariations(f){
  const values=f.variations
  return values&&typeof values==='object'&&!Array.isArray(values)&&Object.keys(values).length>0&&
    Object.entries(values).every(([name,v])=>Array.isArray(v)&&v.length===8&&v.some(Boolean)&&
      v.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=2147483646&&(!n||present(f,name,i))))
}

// Drop overrides when a feature is removed, covered by water or replaced.
export function pruneVariations(f){
  if(!f.variations)return
  const keep={}
  for(const [name,v] of Object.entries(f.variations)){
    const values=v.map((n,i)=>n&&present(f,name,i)?n:0)
    if(values.some(Boolean))keep[name]=values
  }
  if(Object.keys(keep).length)f.variations=keep
  else delete f.variations
}

export function varyFeature(f,id,index){
  const name=f.bed?.[bedNames[id]]?'bed.'+bedNames[id]:nameOf(id)
  const values=f.variations?.[name]?.slice()??Array(8).fill(0)
  // The central segment can refer to an existing full-sized peak.
  const slot=index!==undefined&&present(f,name,index+1)?index+1:0
  if(slot)values[slot]=next(values[slot]||values[0])
  else{
    const n=next(Math.max(...values))
    values.fill(0)
    values[0]=n
  }
  f.variations={...f.variations,[name]:values}
  if(id===22)f.erupted=Date.now()
}
