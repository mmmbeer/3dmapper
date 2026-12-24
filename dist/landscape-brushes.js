// Brush IDs are palette entries only. Save stable names on the feature
// layer so extending the catalogue does not change the base biome format.
export const landscapes={
  35:['ridge','Ridge','Landforms','Height'],
  36:['ravine','Ravine','Landforms','Depth'],
  37:['mesa','Mesa','Landforms','Height'],
  38:['crater','Crater','Landforms','Depth'],
  39:['drifts','Sand drifts','Landforms','Height'],
  40:['pond','Pond','Water & wetlands','Size'],
  41:['bog','Bog','Water & wetlands','Density'],
  42:['reeds','Reed bed','Water & wetlands','Density'],
  43:['flowers','Wildflowers','Vegetation','Density'],
  44:['thicket','Thicket','Vegetation','Density'],
  45:['deadwood','Deadwood','Vegetation','Density'],
  46:['palms','Palm grove','Vegetation','Density'],
  47:['fungi','Mushrooms','Vegetation','Density'],
  48:['boulders','Boulders','Rock & ice','Density'],
  49:['columns','Stone pillars','Rock & ice','Height'],
  50:['ice','Ice spires','Rock & ice','Height'],
  54:['cave','Cave entrance','Rock & ice','Size'],
  55:['crystals','Crystal spires','Rock & ice','Height'],
  56:['floating','Floating rocks','Rock & ice','Height']
}
export const landscapeIds=Object.keys(landscapes).map(Number)
export const featureFamilies={'Landforms':[2,3,22],'Water & wetlands':[14,51],Vegetation:[1,53],'Rock & ice':[]}
for(const id of landscapeIds)featureFamilies[landscapes[id][2]].push(id)
export const intensities={Height:['Low','Medium','High'],Depth:['Shallow','Medium','Deep'],
  Size:['Small','Medium','Large'],Density:['Sparse','Medium','Dense']}
const names=new Set(Object.values(landscapes).map(([name])=>name))

// Each entry has one level per segment. Keep the original whole-hex
// centre when erasing a slice of a continuous landform.
export function validLandscape(value){
  return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length>0&&
    Object.entries(value).every(([k,v])=>names.has(k)&&Array.isArray(v)&&v.length===8&&
      [0,1].includes(v[0])&&v.slice(1).some(Boolean)&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=3))
}
export function editLandscape(base,f,id,remove,index,level){
  const name=landscapes[id][0],layers={...f.landscape}
  const previous=layers[name]??Array(8).fill(0)
  if(index!==undefined&&(!Number.isInteger(index)||index<0||index>6))return {reason:'Choose a segment'}
  if(remove&&!(index===undefined?layers[name]:previous[index+1]))return {reason:'Feature absent'}
  if(!remove&&f.volcano&&name==='pond')return {reason:'Remove the volcano first'}
  const next=previous.slice()
  if(index===undefined){
    next.fill(remove?0:level)
    next[0]=1
  }else next[index+1]=remove?0:level
  const same=next.every((n,i)=>previous[i]===n)
  if(next.slice(1).some(Boolean))layers[name]=next
  else delete layers[name]
  if(Object.keys(layers).length)f.landscape=layers
  else delete f.landscape
  return {base,f,same}
}

export const landscapeTints={ridge:0x797875,ravine:0x644d38,mesa:0xbf7746,crater:0x695455,drifts:0xedc377,
  pond:0x72a55d,bog:0x356558,reeds:0x739247,flowers:0x9bc34e,thicket:0x52823a,deadwood:0x8c7456,
  palms:0x6fa844,fungi:0x7a693d,boulders:0x908a7a,columns:0x777178,ice:0xbce4ee}
// These features have a footprint in scenery only. Keep the original soil.
const accents={cave:0x665954,crystals:0xa67bf3,floating:0x736994}
export function brushTint(id){
  if(+id===53)return '#54ae73'
  if(+id===51)return '#87d9f0'
  const name=landscapes[id]?.[0]
  return name?'#'+(accents[name]??landscapeTints[name]).toString(16).padStart(6,'0'):'#ff662a'
}
