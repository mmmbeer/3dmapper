import {artReady} from './banners.js'
import {defaultMiles} from './scale.js'
function scaleField(map){
  return `<label>Miles per hex<input id="hexMiles" type="number" step="any" required min="1" max="500" value="${map.hexMiles??defaultMiles}"></label>
    <small class="scaleHelp">Larger hexes fit more peaks and smaller, denser scenery. Roads, rivers and settlements also adjust.</small>
    <label>Scenery size (%)<input id="sceneryPercent" type="number" required min="50" max="125" value="${map.sceneryPercent??100}"></label>
    <small class="scaleHelp">Adjust trees, rocks and other natural models from 50% to 125% of their size at this scale.</small>`
}
function readScale(map){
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
import {generate,validate} from './world.js'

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
  $('rename').onclick=()=>{
    modal('Rename map',nameField,'Save',()=>{const prev=store.snapshot();session.map.name=$('mapName').value.trim();store.commit(prev)})
    $('mapName').value=session.map.name;$('mapName').select()
  }
  function openClimate(){
    modal('Map settings',scaleField(session.map)+climatePanel(session.map.climate),'Apply settings',()=>{
      const before=store.snapshot(),climate=readClimate()
      readScale(session.map)
      if(climate)session.map.climate=climate
      else delete session.map.climate
      const current=store.snapshot()
      if(before!==current){store.restore(session.map);store.commit(before,current)}
    })
    bindClimate(()=>session.map)
  }
  $('mapSettings').onclick=openClimate
  $('scale').onclick=openClimate
  const replaceHint='<p>This replaces the current map in this browser. Export a map file first to keep a separate copy.</p>'
  $('new').onclick=()=>{
    const seed=Math.floor(Math.random()*1000000)
    let next=generate(seed,'blank')
    modal('New map',nameField+scaleField(next)+'<label>Starting terrain<select id="kind"><option value="blank">Open water</option><option value="island">Random island</option><option value="archipelago">Archipelago</option></select></label><details><summary>Climate zones (optional)</summary>'+climatePanel()+'</details>'+replaceHint,'Create map',()=>{
      readScale(next)
      const c=readClimate()
      if(c)next.climate=c
      next.name=$('mapName').value.trim();store.replace(next,$('kind').value!=='blank');select('Terrain')
    })
    const update=bindClimate(()=>next)
    $('kind').onchange=()=>{next=generate(seed,$('kind').value);update()}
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
  $('png').onclick=async()=>{
    await artReady
    view.land.finishPending()
    const old=view.land.grid.value
    view.land.grid.value=0;view.render()
    session.labels.exportImage(canvas).toBlob(blob=>download(blob,'.png'))
    view.land.grid.value=old;view.redraw()
  }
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
      <dt>Undo</dt><dd>Ctrl or ⌘ + Z</dd>
      <dt>Redo</dt><dd>Ctrl or ⌘ + Shift + Z</dd>
    </dl>
    ${section('Terrain',[
      ['hexagon','1 hex','Click again to regenerate the tile.'],
      ['seven','7 hex','Paint the center and its six neighbors.'],
      ['segment','Segment','Paint part of a hex in Features. Volcanoes need whole hexes.'],
      ['plus','Add','Choose a feature and paint over the terrain.'],
      ['tree-pine','Erase forest','Choose Forest under Erase to clear trees from a segment, one hex or seven hexes. The ground stays in place.'],
      ['minus','Remove','Select the feature you want to clear.'],
      ['layers','Landscape features','Filter Features by landforms, wetlands, vegetation or rock and ice. Paint over any land. Select minus and the same feature to remove just that layer.'],
      ['segment','Local detail','Paint a segment for a small landform or a whole hex for a larger one. Hover or hold a tile to choose its size, density, height or depth.'],
      ['mountain','Peak height','Hover over Mountains or press and hold to compare heights. Choose a height and paint a new or existing mountain. Natural restores the generated height. Snow depends on altitude and climate.'],
      ['mountain','Lava flows','Hover over Volcano or press and hold to set the maximum number of downhill flows.'],
      ['layers','Climate','Set the equator and polar zones in rows from the map center.']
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
      ['banner','Label','Choose a style, click the map and type. Press Enter to save or Escape to cancel. Click a label to rename it or use its × to remove it. Drag to move. The eye beside Undo toggles labels on the map and in PNG exports. Custom colors stay in this browser.']
    ])}
    ${section('Touch and files',[
      ['hand','Move','Drag to tilt or rotate. Use two fingers to pan, pinch or twist.'],
      ['save','Local save','This browser keeps your latest map. Use the map name menu to open a file.'],
      ['download','Export','Choose JSON to keep an editable copy or PNG for an image without the grid.']
    ])}
    `,'Done')
    decorate()
  }
  return {menus,openClimate}
}
