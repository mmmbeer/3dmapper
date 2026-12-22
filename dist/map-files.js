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
    modal('Map settings',climatePanel(session.map.climate),'Apply climate',()=>{
      const before=store.snapshot(),climate=readClimate()
      if(climate)session.map.climate=climate
      else delete session.map.climate
      const current=store.snapshot()
      if(before!==current){store.restore(session.map);store.commit(before,current)}
    })
    bindClimate(()=>session.map)
  }
  $('mapSettings').onclick=openClimate
  const replaceHint='<p>This replaces the current map in this browser. Export a map file first to keep a separate copy.</p>'
  $('new').onclick=()=>{
    const seed=Math.floor(Math.random()*1000000)
    let next=generate(seed,'blank')
    modal('New map',nameField+'<label>Starting terrain<select id="kind"><option value="blank">Open water</option><option value="island">Random island</option><option value="archipelago">Archipelago</option></select></label><details><summary>Climate zones (optional)</summary>'+climatePanel()+'</details>'+replaceHint,'Create map',()=>{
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
  $('png').onclick=()=>{
    view.land.finishPending()
    const old=view.land.grid.value
    view.land.grid.value=0;view.render()
    canvas.toBlob(blob=>download(blob,'.png'))
    view.land.grid.value=old;view.redraw()
  }
  $('help').onclick=()=>modal('Editor controls',`
  <p>Neighboring hex centers are 60 miles apart. Towns, routes and trees use enlarged map symbols. Zoom in for streets, arched gates, piers and boats.</p>
  <p>Hover to preview a brush. A check marks a valid spot. A cross explains why a feature won’t fit. On touchscreens, tap to place a settlement or drag to paint its region. Hold and slide to position a spring.</p>
  <p>In Features, choose Segment to divide each hex into seven equal parts. Click or drag to paint forests, hills, mountains or desert oases. Choose Remove and the same feature to clear a segment. Use Whole hex to cover a larger area or place a volcano.</p>
  <p>Drag to paint. With the one-hex brush, click the same biome again to regenerate just that hex. Use Land → Hills or Mountains for whole hexes. Features → Hill or Mountain adds a smaller rise over the existing terrain. The Forest brush adapts to the ground. It adds thorn scrub on dry sand, willows in marshes and conifers on cold slopes. Palms grow near desert oases and wet riverbanks. Trees thin out near summits. Hills and mountains replace each other. Paint neighboring mountains to form a ridge. Foothills and valleys adjust automatically as you paint or erase. Paint a volcano on water to form an island. Volcanoes grow taller on hills and mountains. Lava follows slopes downhill. It steams and cools into basalt at rivers and builds a narrow shelf along the shoreline over 18 seconds. Remove a volcano to reveal the original terrain. Desert rivers green low banks and spread at bends. Open Climate or Map settings to position the equator and either arctic zone. Disable a zone to restore the underlying terrain. Hills and mountains form rocky shores and cliffs where they meet water. Water beside land defaults to Shallows. Paint a water type to keep it when the coastline changes. Erase the tile to restore automatic depth. Small islands sometimes form near the shore. Use Coast → Tiny island to add one or paint Water over an island to clear it.</p>
  <p>In Places → Towns, click to place a settlement or use Region to trace its boundary. Choose Castle or Fort to place a single walled site. Its gate faces a nearby road where possible. Click again for another layout. Pause to preview and release to build. Drag a straight line for a strip or a diagonal for a rectangle. Touch or overlap a settlement to expand it. Joined settlements keep the largest type and any existing walls around the new perimeter. Undo restores the original layouts. Carve valley levels rugged ground for clicks and painted regions. Switch it off to build only on natural ground. Existing valleys stay level during expansion. Erasing a settlement restores the slope. The streets follow usable ground and join existing roads. Click inside a region in Single mode to update its buildings or walls without changing its outline. Choose its size and wall setting, then click the settlement to apply. Repeat with the same settings to regenerate only its layout. Generate places looks for gentle slopes near roads and water. Streets join nearby roads. Walls follow the outer blocks and gate arches span the entrances. A street can cross a low beach to a pier when there is room for a boat. Farm tracks lead from streets, gates and nearby roads to fields, pastures and orchards. Farms stay close to villages and spread farther around towns and cities. Steep slopes, forests and beaches limit the available farmland. Choose Landmarks and drag a marker to move a generated inn, market, camp or other stop. Reset positions returns them to their original sites.</p>
  <p>Choose Places → Farms to paint a farmstead, a crop field, an orchard or a windmill. Use Brush to paint a row. For fields and orchards, choose Region and drag around the land to fill. Pause to preview or press Esc to cancel. Release to close the outline. Neighboring plots share boundaries. Level fields can get a farmhouse and yard. Nearby roads and town streets attract connecting paths. Painting a road later can add a connection. Fields follow bends in roads, riverbanks and forest edges. Paths enter through gates in hedgerows, fences and low stone walls. Erase → Farmland removes the entire painted region or a single brush plot.</p>
  <p>In Road, choose a surface and drag from start to finish. Draw follows your stroke. Route keeps your bends and looks for passes through ridges. On steep slopes, it uses switchbacks. Footpaths tolerate steeper climbs than paved roads. Both modes cut roadbeds into slopes. Resurface changes an existing road without moving it. Paving size changes surface detail on all roads in this browser. Cobblestone picks up snow on snowfields and high peaks. Choose Snow cobble for a snowy path at any elevation.</p>
  <p>A gold ring marks where a road will join another. Cross a road to make a junction or a river to add a bridge. Connect places adds links on the same landmass. Undo removes the batch.</p>
  <p>In River, drag with Valley to guide water along low ground between mountains. Use Spring to trace downhill from a single point. Rivers can fill compact basins and flow over the lowest bank toward the sea. Higher flow, deep bowls and painted marshes allow larger lakes. Erase the last feeder to drain a generated pond or lake. Draw keeps your chosen course. It cuts a shallow channel even across ridges. Flow sets the new stream’s contribution. Draw tributaries into existing rivers to widen them downstream.</p>
  <p>Retrace a road or river to reuse it. Erase lets you clear roads, rivers or both. Use Undo and Redo in the header to reverse or restore a change.</p>
  <dl>
  <dt>Rotate and tilt</dt><dd>Right drag or arrow keys</dd>
  <dt>Pan</dt><dd>Space + drag</dd>
  <dt>Zoom</dt><dd>Scroll</dd>
  <dt>Select tool</dt><dd>1 through 6</dd>
  <dt>Toggle grid</dt><dd>G</dd>
  <dt>Reset view</dt><dd>F</dd>
  <dt>Cancel stroke</dt><dd>Esc</dd>
  <dt>Undo / redo</dt><dd>Ctrl or ⌘ + Z / Shift Z</dd>
  </dl>
  <p>On touchscreens, use two fingers to pan, pinch and twist. Select Move and drag with one finger to rotate and tilt.</p>
  <p>Your latest map saves in this browser. Open the map name menu to start a new map or load a file. Export JSON to keep editable copies or PNG for a grid-free image.</p>
  `,'Done')
  return {menus,openClimate}
}
