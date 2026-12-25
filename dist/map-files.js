import {hasCreatures} from './optional-creatures.js'
import {showMapLibrary} from './map-library.js'
import {hasScans} from './optional-corals.js'
import {birds} from './optional-birds.js'
import {sunPanel,bindSun} from './sun-panel.js'
import {atmospherePanel,bindAtmosphere,readAtmosphere} from './atmosphere-settings.js'
import {historyChange} from './history-change.js'
import {regionalExport,imageExport} from './regional-export.js'
import {defaultMiles} from './scale.js'
function wildlifeCredits(){
  const link=(url,title)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${title}</a>`
  const model=(name,title)=>link('https://poly.pizza/m/'+birds[name].id,title)
  const birdPack=birds.bird?`<details class="birdCredits"><summary>Bird model credits</summary>
    <p>Adapted from Poly Pizza under ${link('https://creativecommons.org/licenses/by/3.0/','CC BY 3.0')}. We simplified the meshes, adjusted poses and colors, and added animation.</p>
    <p><strong>Poly by Google</strong><br>
      ${model('bird','Bird')}, ${model('parrot','Parrot (flying)')}, ${model('gull','Flying gull')},
      ${model('seagull','Flying seagull')}, ${model('restGull','Seagull (resting)')},
      ${model('restParrot','Parrot (resting)')}, ${model('restEagle','Eagle (resting)')} and ${model('penguin','Penguin')}</p>
    <p><strong>Robert Mirabelle</strong><br>${model('eagle','Eagle (flying)')}</p>
  </details>`:''
  const creatures=hasCreatures?`<details class="birdCredits"><summary>Dragon, kraken and shark credits</summary>
    <p>${link('https://poly.pizza/m/VBvzjFIYws','Dragon')} and ${link('https://poly.pizza/m/YYsK3gRCBZ','Shark')} by Quaternius
    (${link('https://creativecommons.org/publicdomain/zero/1.0/','CC0')}).</p>
    <p>${link('https://poly.pizza/m/9-b6-yqrwEe','Octopus')} by Poly by Google via Poly Pizza
    (${link('https://creativecommons.org/licenses/by/3.0/','CC BY 3.0')}). We adapted the colors and animated the tentacles to create the kraken.</p>
  </details>`:''
  return birdPack+creatures
}
function scaleField(map){
  const choices=Object.entries(grids).map(([key,[cols,rows,name]])=>{
    const selected=key===(map.gridSize??'standard')
    const disabled=!fitsGrid(map,key)
    return `<option value="${key}" ${selected?'selected':''} ${disabled?'disabled':''}>${name} · ${cols} × ${rows} · ${gridCount(key).toLocaleString('en-US')} hexes</option>`
  })
  return `<label>Editable grid<select id="gridSize">${choices.join('')}</select></label>
    ${choices.some(s=>s.includes('disabled'))?'<small class="scaleHelp">Sizes that would crop your map are disabled.</small>':''}
    <div class="scaleRow">
      <label>Miles per hex<input id="hexMiles" type="number" step="any" required min="1" max="500" value="${map.hexMiles??defaultMiles}"><small>1–500 mi · Higher values add peaks and trees.</small></label>
      <label>Scenery size (%)<input id="sceneryPercent" type="number" required min="50" max="125" value="${map.sceneryPercent??100}"><small>50–125% · Scales trees and rocks.</small></label>
    </div>`
}
function settingsTabs(map,first='',last=''){
  return `<div class="switcher tabs settingsTabs" role="tablist" aria-label="Map settings">
    <button type="button" role="tab" aria-selected="true" id="mapTab" aria-controls="mapPanel">Map</button>
    <button type="button" role="tab" aria-selected="false" id="climateTab" aria-controls="climatePanel" tabindex="-1">Climate</button>
    <button type="button" role="tab" aria-selected="false" id="atmosphereTab" aria-controls="atmospherePanel" tabindex="-1">Atmosphere</button>
    <button type="button" role="tab" aria-selected="false" id="sunTab" aria-controls="sunPanel" tabindex="-1">Sun</button>
  </div>
  <div role="tabpanel" id="mapPanel" aria-labelledby="mapTab">${first}${scaleField(map)}${last}</div>
  <div role="tabpanel" id="climatePanel" aria-labelledby="climateTab" hidden>${climatePanel(map.climate)}</div>
  <div role="tabpanel" id="atmospherePanel" aria-labelledby="atmosphereTab" hidden>${atmospherePanel(map.atmosphere,hasCreatures)}</div>
  <div role="tabpanel" id="sunPanel" aria-labelledby="sunTab" hidden>${sunPanel}</div>`
}
function bindSettings(getMap){
  const tabs=[$('mapTab'),$('climateTab'),$('atmosphereTab'),$('sunTab')]
  bindAtmosphere()
  function show(selected,focus=true){
    for(const tab of tabs){
      const active=tab===selected
      tab.tabIndex=active?0:-1
      tab.setAttribute('aria-selected',active)
      $(tab.getAttribute('aria-controls')).hidden=!active
    }
    if(focus)selected.focus()
  }
  for(const tab of tabs){
    tab.onclick=()=>show(tab)
    tab.onkeydown=e=>{
      if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return
      e.preventDefault()
      show(e.key==='Home'?tabs[0]:e.key==='End'?tabs.at(-1):tabs[(tabs.indexOf(tab)+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length])
    }
  }
  $('mapPanel').addEventListener('invalid',()=>show(tabs[0],false),true)
  return bindClimate(getMap)
}
function readScale(map){
  readAtmosphere(map)
  const size=$('sceneryPercent').valueAsNumber
  if(size===100)delete map.sceneryPercent
  else map.sceneryPercent=size
  const n=$('hexMiles').valueAsNumber
  if(n===defaultMiles)delete map.hexMiles
  else map.hexMiles=n
}
import {icon} from "./palette-options.js"
import {fillShelf} from './shelf.js'
import {$,toast,modal} from './editor-dom.js'
import {climatePanel,readClimate,bindClimate} from './climate-panel.js'
import {generate,validate,grids,gridCount,fitsGrid,setGrid} from './world.js'

export function bindFiles(session,view,store,canvas,select){
  function menus(id){
    for(const name of ['files','exports']){
      const m=$(name)
      m.hidden=name!==id||!m.hidden
      m.previousElementSibling.setAttribute('aria-expanded',!m.hidden)
    }
  }
  document.addEventListener('click',e=>{
    const toggle=e.target.closest('#file,#export')
    menus(toggle?.id==='file'?'files':toggle?'exports':null)
  })
  $('close').onclick=()=>$('dialog').close()
  const nameField='<label>Map name<input id="mapName" required maxlength="50" pattern=".*\\S.*" autofocus></label>'
  $('browserMaps').onclick=()=>showMapLibrary(session,store)
  $('rename').onclick=()=>{
    modal('Rename map',nameField,'Save',()=>{const prev=store.snapshot();session.map.name=$('mapName').value.trim();store.commit(prev)})
    $('mapName').value=session.map.name;$('mapName').select()
  }
  function openSettings(sun=false){
    modal('Map settings',settingsTabs(session.map),'Apply settings',()=>{
      const before=store.snapshot(),climate=readClimate(),previous={...session.map}
      const resized=(session.map.gridSize??'standard')!==$('gridSize').value
      if(resized&&!setGrid(session.map,$('gridSize').value))return false
      readScale(session.map)
      saveSun(session.map)
      if(climate)session.map.climate=climate
      else delete session.map.climate
      const current=store.snapshot()
      if(before!==current){store.restore(session.map,false,historyChange(previous,session.map));store.commit(before,current);if(resized)view.reset()}
    })
    const saveSun=bindSun(session.map,view.sky)
    bindSettings(()=>session.map)
    if(sun)$('sunTab').click()
  }
  $('sunButton').onclick=()=>openSettings(true)
  $('mapSettings').onclick=()=>openSettings()
  $('scale').onclick=()=>openSettings()
  const replaceHint='<p>This replaces your current draft. Use Browser maps to save a copy first.</p>'
  $('new').onclick=()=>{
    const seed=Math.floor(Math.random()*1000000)
    let next=generate(seed,'blank')
    modal('New map',settingsTabs(next,nameField,'<label>Starting terrain<select id="kind"><option value="blank">Open water</option><option value="island">Random island</option><option value="archipelago">Archipelago</option></select></label>')+replaceHint,'Create map',()=>{
      readScale(next)
      saveSun(next)
      const c=readClimate()
      if(c)next.climate=c
      next.name=$('mapName').value.trim();store.replace(next,$('kind').value!=='blank');select('Terrain')
    })
    const saveSun=bindSun(next)
    const update=bindSettings(()=>next)
    $('gridSize').onchange=$('kind').onchange=()=>{next=generate(seed,$('kind').value,$('gridSize').value);update()}
    $('mapName').value='Untitled map';$('mapName').select()
  }
  $('restore').onclick=()=>modal('Load Emerald Reach?',replaceHint,'Load example',()=>store.replace(generate()))
  $('import').onclick=()=>$('upload').click()
  $('upload').onchange=async e=>{
    const file=e.target.files[0];e.target.value=''
    if(!file)return
    try{
      if(file.size>6000000)throw Error()
      const data=fillShelf(validate(JSON.parse(await file.text())))
      modal('Open map?',replaceHint,'Open map',()=>store.replace(data))
      $('dialog').querySelector('h2').textContent='Open “'+data.name+'”?'
    }catch{toast('Choose a valid Hexgrove map file.')}
  }
  function download(blob,ext){
    if(!blob){toast('Could not export map.');return}
    const link=document.createElement('a')
    link.href=URL.createObjectURL(blob)
    link.download=(session.map.name.replace(/[^a-z0-9 _-]/gi,'').trim()||'Hexgrove')+ext
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  $('json').onclick=()=>download(new Blob([store.snapshot()],{type:'application/json'}),'.json')
  $('regionalPng').onclick=()=>regionalExport(session.map,view,download)
  $('png').onclick=()=>imageExport(session,view,canvas,download)
  $('help').onclick=()=>{
    const section=(name,items)=>`<details><summary>${name}</summary>${items.map(([image,title,description])=>
      `<div class="legend">${icon(image)}<div><b>${title}</b> ${description}</div></div>`).join('')}</details>`
    modal('Editor controls',`
    <dl>
      <dt>Choose tool</dt><dd>1 to 7</dd>
      <dt>Rotate and tilt</dt><dd>Right drag or arrow keys</dd>
      <dt>Pan</dt><dd>Space + drag</dd>
      <dt>Zoom</dt><dd>Scroll or pinch</dd>
      <dt>Toggle grid</dt><dd>G</dd>
      <dt>Reset view</dt><dd>F</dd>
      <dt>Cancel stroke</dt><dd>Esc</dd>
      <dt>Browser maps</dt><dd>Ctrl or ⌘ + S</dd>
      <dt>Undo</dt><dd>Ctrl or ⌘ + Z</dd>
      <dt>Redo</dt><dd>Ctrl or ⌘ + Shift + Z</dd>
    </dl>
    ${section('Terrain',[
      ['hexagon','1 hex','Click again to regenerate the tile.'],
      ['seven','7 hex','Paint the center and its six neighbors.'],
      ['segment','Segment','Paint part of a hex in Features. Volcanoes and icebergs need whole hexes.'],
      ['plus','Add','Choose a feature and paint over the terrain.'],
      ['tree-pine','Erase forest','Choose Forest under Erase to clear trees from a segment, one hex or seven hexes. The ground stays in place.'],
      ['minus','Remove','Select the feature you want to clear.'],
      ['layers','Landscape features','Combine features on land. Click again with the same brush and setting to rearrange that feature. Choose Remove to clear only that layer.'],
      ['route','Terrain lines','Choose Lines and drag to cut a mountain pass on land. Canyons and escarpments work on land, underwater and across the shore. For escarpments, choose the low side relative to the direction you draw. Start or end a fjord in open sea. Choose Remove and click a line to restore the underlying terrain.'],
      ['segment','Local detail','Paint a segment for a small landform or a whole hex for a larger one. Hover or hold a tile to choose its size, density, height or depth.'],
      ['mountain','Peak height','Hover over Mountains or press and hold to compare heights. Choose a height and paint a new or existing mountain. Natural restores the generated height. Paint Snow for flat snowfields, then add hills or mountains for snowy slopes.'],
      ['waves','Coral reefs','Choose Coral reef in Water to paint a reef that follows the shoreline and thins in deep water. Click the same hex again to reshape it. Enable the equator in Climate to grow reefs in some shallow waters. Zoom in to see schools of fish with Wildlife on.'],
      ['waves','Underwater features','In Features, the mountain marks land and waves mark water. Paint relief, sand drifts, rocks, pillars or kelp on open water. Change the water depth to keep these layers. Remove a feature with the same brush.'],
      ['waves','Ice','Choose Ice in Water to paint flat frozen water. Join hexes to form an ice sheet. Paint Water to reopen a channel.'],
      ['waves','Icebergs','In Water or Features, select Icebergs and choose a shape and quantity. Paint over water. Repeat to rearrange or use Remove to clear the ice.'],
      ['mountain','Lava flows','Hover over Volcano or press and hold to set the maximum number of downhill flows.'],
      ['layers','Sun','Use the sun button to set a time, run a day and night cycle or drag the sun to a custom position. Pause the cycle to keep the current time. Map images use the current lighting. Software rendering supports terrain shadows only.'],
      ['layers','Atmosphere','Open Map settings to change activity and wind. '+(hasCreatures?'Watch for dragons above tall peaks, krakens in distant deep water and sharks in open water and shallows. ':'')+'Match activity shows up to 3 birds on Subtle, 5 on Standard and 8 on Lively. Low animation quality limits these to 2, 3 and 4. Choose Minimal for one bird. Zoom in to see resting birds, including penguins on snow and ice. Hover over rainforest to startle a pair of parrots. Choose Off under Birds to hide them.'],
      ['layers','Climate','Open Map settings next to the map name. Select Climate to set the equator and polar zones in rows from the map center.']
    ])}
    ${section('Roads and rivers',[
      ['pencil','Draw','Follow your stroke. Trace an existing path to join it.'],
      ['route','Route','Guide a road through passes and around steep slopes.'],
      ['roller','Resurface','Select a material, then click a road to change its surface.'],
      ['connect','Connect places','Link settlements using the selected road type and width.'],
      ['valley','Valley','Guide a river along low ground.'],
      ['drop','Spring','Select high ground to start a downhill river.'],
      ['rotate-ccw','Reset','Restore the default flow or road width.'],
      ['trash','Clear','Remove all paths of the selected type after confirmation.']
    ])}
    ${section('Places',[
      ['pin','Single','Place a settlement, castle or fort. Click again for a new layout. Castles and forts always have walls and face nearby roads.'],
      ['region','Region','Trace a castle, fort, settlement, field or orchard. Keep castles and forts separate from other places. Towns can grow into adjacent settlements.'],
      ['layers','Level terrain','Level the town center and blend its edges into the surrounding land. To update an existing town, select its type and wall setting, then click it in Single mode.'],
      ['mountain','Carve valley','Cut into steep hills and mountains to make room for buildings.'],
      ['dices','Generate places','Add settlements on suitable open land.'],
      ['paintbrush','Brush','Click to place one farm or drag to paint several.'],
      ['move','Landmarks','Drag a gold marker to move it. Reset positions with the circular arrow.']
    ])}
    ${section('Labels',[
      ['banner','Label','Choose a style, click the map and type. Press Enter to save or Escape to cancel. Select a label, then drag a corner to scale it or an edge to change only its width or height. Text fits automatically. Drag the grip or banner to move it. Click the selected text to rename it or × to delete it. The eye beside Undo toggles labels on the map and in PNG exports. Custom colors stay in this browser.']
    ])}
    ${section('Touch and files',[
      ['hand','Move','Drag to tilt or rotate. Use two fingers to pan, pinch or twist.'],
      ['save','Browser maps','Your draft autosaves as you edit. Select the map name, then Browser maps to save, open or delete named copies. Use a new name for another copy or the same name to replace it. Copies stay in this browser profile on this site. Export a file to keep a backup.'],
      ['download','Export','Choose Editable map for JSON, Map image for a 3D view or Hand-drawn map for a regional illustration. Choose a map style in the preview. Topographic survey traces terrain elevations. Classic hexcrawl pairs well with Top down and Hex grid. Each color style remembers its scheme. Editing a scheme updates all styles that use it. Select a feature under Edit color, then pick a swatch or enter a hex value. Original swatches stay available alongside colors you add. Set the PNG width and height in pixels. Top down looks straight at the map. North up rotates the view without changing its tilt. Fit to dimensions frames all land, including distant islands. Drag the preview or the center of the axis gizmo to pan. Drag the outer ring to rotate and Y to tilt. Click X for east, Y for overhead or Z for south. Shift-drag on the map to orbit. Scroll or pinch to zoom. The simplified preview updates in full detail when you finish. Reset view restores the editor camera and keeps your export settings. The editor view stays unchanged. In both PNG exports, water and the optional hex grid extend to the image edges. The distance scale uses the center of the view.']
    ])}
    ${hasScans?`<details class="birdCredits"><summary>Coral model credits</summary>
      <p>Five low-poly adaptations from the Smithsonian Institution’s <a href="https://sketchfab.com/Smithsonian/collections/coral-collection-916e2f4fe95f4bc995729415b0a07cfe" target="_blank" rel="noopener noreferrer">Coral Collection</a> (CC0). Colors are illustrative.</p>
      <p>Madrepora humilis, Acropora cervicornis, Madrepora conigera, Gemmipora brassica and Astraea (Fissicella) favistella.</p>
    </details>`:''}
    ${wildlifeCredits()}
    `,'Done')
    decorate()
  }
  return {menus}
}
