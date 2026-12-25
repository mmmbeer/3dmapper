// A separate layer keeps underwater relief out of land routing and canopy masks.
// Slot zero records a whole-hex stroke. Slots 1–7 store per-segment levels.
export const kelpId=53
export const bedNames={2:'hill',3:'mountain',35:'ridge',36:'ravine',37:'mesa',38:'crater',39:'drifts',42:'reeds',48:'boulders',49:'columns',53:'kelp'}
export const onWater=id=>Object.hasOwn(bedNames,id)||id===22||id===51
export const onLand=id=>id!==kelpId&&id!==51
const names=new Set(Object.values(bedNames))
export function validBed(bed){
  return !!bed&&typeof bed==='object'&&!Array.isArray(bed)&&Object.keys(bed).length>0&&
    Object.entries(bed).every(([name,v])=>names.has(name)&&Array.isArray(v)&&v.length===8&&
      [0,1].includes(v[0])&&v.slice(1).some(Boolean)&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=(name==='mountain'?5:3)))
}
export function editBed(base,old,id,remove,index,level,settings){
  if(old.volcano)return {reason:'Choose open water away from the volcano'}
  if(index!==undefined&&(!Number.isInteger(index)||index<0||index>6))return {reason:'Choose a segment'}
  const f={...old},bed={...f.bed},name=bedNames[id]
  const previous=bed[name]??Array(8).fill(0)
  if(remove&&!(index===undefined?bed[name]:previous[index+1]))return {reason:'Feature absent'}
  const next=previous.slice(),value=remove?0:id===3?level+1:settings[id]??2
  if(index===undefined){
    next.fill(value)
    next[0]=1
  }else next[index+1]=value
  if(next.slice(1).some(Boolean))bed[name]=next
  else delete bed[name]
  if(Object.keys(bed).length)f.bed=bed
  else delete f.bed
  return {base,f,same:next.every((n,i)=>previous[i]===n),waterFeature:true,bedOnly:true}
}
