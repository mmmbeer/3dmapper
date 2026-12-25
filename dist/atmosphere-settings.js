// Store only overrides. Existing maps keep their original snapshots.
const choices={
  activity:['Activity','Off','Subtle','Standard','Lively'],
  fantasy:['Dragons and krakens','Off','Rare','Occasional','Frequent'],
  birds:['Birds','Off','Minimal','Match activity'],
  wind:['Wind','Automatic','Calm','Light','Strong'],
  quality:['Animation quality','Automatic','Low','High']
}
const switches={
  wildlife:['Wildlife','Birds, dragons, whales, krakens, sharks, reef fish, butterflies, fireflies and wisps'],
  settlements:['Settlements','Boats, mills, beacons, smoke and flags'],
  weather:['Environment','Leaves, sand and snow'],
  clouds:['Distant clouds','Cover distant seas in the editor and map exports. Clouds clear near land and edits.'],
  hover:['Cursor reactions','Occasionally startle a pair of rainforest birds']
}
export const defaults=Object.freeze({activity:1,birds:2,fantasy:2,wind:0,quality:0,wildlife:true,settlements:true,weather:true,clouds:true,hover:true})
export function validAtmosphere(value){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([key,v])=>
    Object.hasOwn(switches,key)?typeof v==='boolean':Object.hasOwn(choices,key)&&Number.isInteger(v)&&v>=0&&v<choices[key].length-1)
}
export function atmospherePanel(value,creatures=true){
  const settings={...defaults,...value}
  function select(key){
    const [title,...items]=choices[key]
    return `<label>${title}<select id="air-${key}">${items.map((item,i)=>
      `<option value="${i}" ${settings[key]===i?'selected':''}>${item}</option>`).join('')}</select></label>`
  }
  return `<div class="scaleRow">${select('activity')}${select('birds')}</div>
    <div ${creatures?'':'hidden'}>${select('fantasy')}</div>
    <div class="airChoices">${Object.entries(switches).map(([key,[title,hint]])=>
      `<label><input type="checkbox" id="air-${key}" ${settings[key]?'checked':''}><span>${title}<small>${key==='wildlife'&&!creatures?'Birds, reef fish, butterflies, fireflies and wisps':hint}</small></span></label>`).join('')}</div>
    <div class="scaleRow">${select('wind')}${select('quality')}</div>
    <small class="airNote">Motion pauses while you edit or move the camera. Your device’s reduced motion setting takes priority.</small>`
}
const control=key=>document.getElementById('air-'+key)
export function bindAtmosphere(){
  function sync(){
    const off=control('activity').value==='0'
    for(const key of Object.keys(defaults))if(key!=='activity')control(key).disabled=off
    control('birds').disabled=off||!control('wildlife').checked
    control('fantasy').disabled=control('birds').disabled
    control('hover').disabled=control('birds').disabled||control('birds').value==='0'
  }
  for(const key of ['activity','wildlife','birds'])control(key).onchange=sync
  sync()
}
export function readAtmosphere(map){
  const settings={}
  for(const [key,base] of Object.entries(defaults)){
    const v=typeof base==='boolean'?control(key).checked:Number(control(key).value)
    if(v!==base)settings[key]=v
  }
  if(Object.keys(settings).length)map.atmosphere=settings
  else delete map.atmosphere
}
