import {linePanel} from './line-tool.js'
import {onLand,onWater} from './bed-brushes.js'
import {labelOptions} from './label-tool.js'
import {featureFamilies} from './landscape-brushes.js'
import {optionTrigger} from './brush-options.js'
import {styles} from './roads.js'
import {isStronghold,groups,landBrushes,terrainFamilies,settlementSizes} from './biomes.js'
import {tile,ruralTile,placeTile} from './tiles.js'
import {ruralKinds} from './world.js'

const paths={
  banner:'M3 5h18l-3 7 3 7H3l3-7zM9 9h6m-3 0v6',
  valley:'M2 4l7 9M22 4l-7 9M12 11c-10 5 10 5 0 10',
  connect:'M2 9l4-4 4 4v5H2ZM14 14l4-4 4 4v5h-8ZM6 17v2h5M18 7V5h-5',
  drop:'M12 2C10 5 5 10 5 14a7 7 0 0 0 14 0c0-4-5-9-7-12ZM8.5 14a3.5 3.5 0 0 0 3.5 3.5',
  roller:'M3 3h15v7H3zM18 6h3v7h-9v3M10.5 16h3v6h-3z',
  region:'M3 3h4v4H3zM17 3h4v4h-4zM3 17h4v4H3zM17 17h4v4h-4zM7 5h10M5 7v10M19 7v10M7 19h10',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  wheat:'M3 21 18 6M7 17Q1 16 3 10q5 2 4 7Q8 22 14 21q-1-5-7-4ZM12 12Q6 11 8 5q5 2 4 7Q13 17 19 16q-1-5-7-4ZM16 8q-1-6 5-6 1 6-5 6Z',
  segment:'M12 1 21.5 6.5V17.5L12 23 2.5 17.5V6.5ZM12 8V1M15.5 10 21.5 6.5M15.5 14 21.5 17.5M12 16V23M8.5 14 2.5 17.5M8.5 10 2.5 6.5M12 8 15.5 10V14L12 16 8.5 14V10Z',
  seven:[[12,12],[12,5],[18,8.5],[18,15.5],[12,19],[6,15.5],[6,8.5]].map(([x,y])=>
    'M'+x+' '+(y-3.4)+'l3 1.7v3.4l-3 1.7-3-1.7v-3.4Z').join('')
}
export const icon=name=>paths[name]?
  `<svg aria-hidden="true" class="symbol ${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`:
  `<i aria-hidden="true" data-lucide="${name}"></i>`

function group(label,buttons,cls=''){
  return `<div role="group" aria-label="${label}" class="switcher ${cls}">${buttons.join('')}</div>`
}
function option(attr,value,label,active,image='',text='',disabled=false){
  return `<button data-${attr}="${value}" aria-label="${label}" title="${label}" aria-pressed="${active}" ${disabled?'disabled':''}>${image?icon(image):''}${text}</button>`
}
function action(attrs,label,image,disabled=false){
  return `<button ${attrs} aria-label="${label}" title="${label}" ${disabled?'disabled':''}>${icon(image)}</button>`
}
function footprint(mode,features=false){
  const small=mode.segmentMode()
  const buttons=[option('radius',0,'1 hex',!small&&mode.radius===0,'hexagon','1 hex'),
    option('radius',1,'7 hexes',!small&&mode.radius===1,'seven','7 hex')]
  if(features)buttons.push(option('scope','segment','Segment',small,'segment','',[22,51].includes(mode.brushId())))
  return group('Brush coverage',buttons,'coverage')
}
function badges(id){
  const land=onLand(id),water=onWater(id)
  const label=id===54?'Hills and mountains only':land?water?'Land and water':'Land only':'Water only'
  const hills='<svg viewBox="0 0 18 16" class="dry"><path fill="currentColor" d="M0 14 6 3l3 5 3-7 6 13ZM4.5 9l1.6-1 1.7 1L6 5.8Z" fill-rule="evenodd"/></svg>'
  const waves='<svg viewBox="0 0 18 16" class="wet"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M1 5q2-3 5 0t6 0q2-3 5 0M1 10q2-3 5 0t6 0q2-3 5 0"/></svg>'
  return `<small class="habitats" role="img" aria-label="${label}" title="${label}">${land?hills:''}${water?waves:''}</small>`
}
function terrain(mode){
  const features=mode.category==='Features'
  const tabs=group('Terrain',[...Object.keys(groups),'Lines'].map(g=>{
    const label=g==='Coast'?'Water':g
    return option('group',g,label,g===mode.category,'',label)
  }),'tabs terrainTabs')
  if(mode.category==='Lines')return tabs+linePanel(mode)
  const operations=features||mode.biome===51?group('Feature action',[
    option('feature','Add','Add',!mode.removeFeature,'plus'),
    option('feature','Remove','Remove',mode.removeFeature,'minus')]):''
  const land=mode.category==='Land'
  const filter=features?`<select id="featureFamily" aria-label="Filter landscape features"><option value="">All features (${groups.Features.length})</option>${Object.keys(featureFamilies).map(name=>
    `<option ${mode.featureFamily===name?'selected':''}>${name}</option>`).join('')}</select>`:land?`<select id="landFamily" aria-label="Filter land types"><option value="">All land types (${landBrushes.length})</option>${Object.keys(terrainFamilies).map(name=>
    `<option ${mode.family===name?'selected':''}>${name}</option>`).join('')}</select>`:''
  const ids=land?(terrainFamilies[mode.family]??landBrushes):features?(featureFamilies[mode.featureFamily]??groups.Features):groups[mode.category]
  const tiles=ids.map(i=>
    `<button data-biome="${i}" aria-pressed="${i===mode.biome}" ${optionTrigger(i,mode)}>${tile(i,features,mode.landscapeLevels[i])}<span>${mode.terrainName(i)}</span>${features?badges(i):''}${icon('check')}</button>`)
  return tabs+operations+footprint(mode,features)+filter+`<div class="samples" id="tiles">${tiles.join('')}</div>`
}
function places(mode,map){
  const tabs=group('Places',Object.entries({build:'Towns',farms:'Farms',move:'Landmarks'}).map(
    ([key,label])=>option('places',key,label,mode.placeMode===key,'',label)),'tabs')
  if(mode.moving())return tabs+action('id="resetMoves"','Reset landmark positions','rotate-ccw',!Object.keys(map.moves??{}).length)
  if(mode.farming()){
    const fill=['Field','Orchard'].includes(mode.ruralKind)?group('Farm placement',[
      option('fill','brush','Brush',!mode.regionPaint,'paintbrush'),
      option('fill','region','Region',mode.regionPaint,'region')]):''
    return tabs+fill+'<div class="samples farms">'+ruralKinds.map(kind=>
      `<button data-rural="${kind}" aria-pressed="${kind===mode.ruralKind}">${ruralTile(kind)}${kind}</button>`).join('')+'</div>'
  }
  const fixed=isStronghold(mode.settlement)
  const fill=group('Settlement placement',[
    option('town-fill','single','Single',!mode.townPaint,'pin'),
    option('town-fill','region','Region',mode.townPaint,'region'),
    action('id="populate"','Generate places','dices')])
  const towns=Object.keys(settlementSizes).map(type=>
    `<button data-place="${type}" aria-pressed="${type===mode.settlement}">${placeTile(type)}${type}</button>`)
  return tabs+fill+`<div class="samples towns">${towns.join('')}</div>
    <div class="settings">
    <button id="levelTerrain" title="Level buildings and streets, then blend into nearby fields" aria-pressed="${mode.levelTerrain}">Level terrain<span></span></button>
    <button id="valley" title="Cut a building site into steep hills and mountains" aria-pressed="${mode.carveValley}">Carve valley<span></span></button>
    <button id="walls" aria-pressed="${fixed||mode.walls}" ${fixed?'disabled':''}>City walls<span></span></button></div>`
}
function size(mode){
  const road=mode.tool==='Road'
  return `<div class="slider"><label for="size">${road?'Width':'Flow'}</label><output id="sizeText" for="size"></output>
    <input type="range" id="size" min="${road?5:12}" step="${road?.5:1}" max="100" value="${mode.widths[mode.tool]*100}"></div>`
}
function clear(kind){
  return action('data-clear="'+kind+'"','Clear '+kind.toLowerCase()+'s','trash')
}
function roads(mode,map){
  const modes=group('Road tool',[
    option('mode','draw','Draw',!mode.routing&&!mode.resurfacing,'pencil'),
    option('mode','route','Route',mode.routing,'route'),
    option('mode','replace','Resurface',mode.resurfacing,'roller')])
  const surfaces=['dirt','gravel','stone','snow','cart','trail'].map(k=>
    `<button data-kind="${k}" aria-pressed="${k===mode.roadKind}"><canvas width="180" height="56" aria-hidden="true"></canvas>${styles[k].name}</button>`)
  const connect=mode.resurfacing?'':action('id="connect"','Connect places','connect',map.villages.length<2)+action('id="resetSize"','Reset width','rotate-ccw')
  return modes+`<div class="samples road-types">${surfaces.join('')}</div>
    <div class="settings">${mode.resurfacing?'':size(mode)}
    <div class="slider"><label for="pavingScale">Paving size</label><output id="scaleValue" for="pavingScale"></output>
    <input id="pavingScale" type="range" min="1" max="4" step=".1"></div></div>
    <div class="actions">${connect}${clear('Road')}</div>`
}
function rivers(mode){
  return group('River tool',[
    option('river','draw','Draw',!mode.spring&&!mode.valley,'pencil'),
    option('river','valley','Valley',mode.valley,'valley'),
    option('river','spring','Spring',mode.spring,'drop')])+
    size(mode)+'<div class="actions">'+action('id="resetSize"','Reset flow','rotate-ccw')+clear('River')+'</div>'
}
function erase(mode){
  const items=Object.entries({Paths:'route',Places:'house',Farmland:'wheat',Forest:'tree-pine',Terrain:'mountain'})
  const choices=group('Erase',items.map(([key,image])=>option('erase',key,key,mode.erasing===key,image,key)),'erase')
  if(mode.clearingForest())return choices+footprint(mode,true)
  if(mode.erasing==='Terrain')return choices+footprint(mode)
  if(mode.erasing!=='Paths')return choices
  return choices+'<div class="bulk">'+['Road','River','Both'].map(k=>
    `<button data-clear="${k}">${icon('trash')}Clear ${k==='Both'?'both':k.toLowerCase()+'s'}</button>`).join('')+'</div>'
}
export function toolOptions(mode,map){
  return ({Label:labelOptions,Terrain:terrain,Places:places,Road:roads,River:rivers,Erase:erase})[mode.tool]?.(mode,map)??''
}
