import {featureFamilies} from './landscape-brushes.js'
import {bindBrushOptions} from './brush-options.js'
import {kit} from './optional-kit.js'
import {groups,terrainFamilies,landBrushes} from './biomes.js'
import {defaultScale} from './paving.js'
import {styles,drawRoads,connectVillages} from './roads.js'
import {$,toast} from './editor-dom.js'
import {tools,brushRoadWidths,brushRiverWidth} from './tool-state.js'
import {icon,toolOptions} from './palette-options.js'

export function bindPalette(session,mode,view,overlay,store,canvas){
  const scaleKey='hexgrove.paving.scale'
  function readScale(){
    try{
      const n=Number(localStorage.getItem(scaleKey))
      if(n>=1&&n<=4)return n
    }catch{}
    return defaultScale
  }
  mode.pavingScale=readScale()
  const roadWidths={...brushRoadWidths}
  const icons=['paintbrush','route','waves','house','eraser','hand','banner']
  $('tools').innerHTML=tools.map((t,i)=>
    `<button title="${t} (${i+1})" aria-keyshortcuts="${i+1}" aria-label="${t}" data-tool="${t}">${icon(icons[i])}<span>${t}</span></button>`).join('')
  const pressed=(b,yes)=>b.setAttribute('aria-pressed',yes)
  const panel=$('options')
  const options=bindBrushOptions(panel,mode,select)
  function select(t){
    if(session.drag)return
    options.close()
    const changed=mode.tool!==t
    const previous=panel.contains(document.activeElement)?document.activeElement:null
    const focusKey=previous?.id||previous?.getAttribute('aria-label')||previous?.textContent
    const scroll=changed?0:panel.scrollTop
    const strip=panel.querySelector('.samples')
    const top=changed?0:strip?.scrollTop??0
    const offset=changed?0:strip?.scrollLeft??0
    mode.tool=t
    overlay.clear()
    for(const b of $('tools').children)pressed(b,t===b.dataset.tool)
    $('palette').setAttribute('aria-label',t+' options')
    $('palette').hidden=t==='Move'
    $('show').hidden=true
    canvas.style.cursor=t==='Move'||mode.moving()?'grab':'crosshair'
    panel.innerHTML=toolOptions(mode,session.map)
    if(t==='Label'||changed)session.labels?.bind()
    store.state()
    const features=$('featureFamily')
    if(features)features.onchange=()=>{
      mode.featureFamily=features.value
      const ids=featureFamilies[mode.featureFamily]??groups.Features
      if(!ids.includes(mode.biome))mode.biome=ids[0]
      select('Terrain')
      $('tiles').scrollTo(0,0)
    }
    const filter=$('landFamily')
    if(filter)filter.onchange=()=>{
      mode.family=filter.value
      const ids=terrainFamilies[mode.family]??landBrushes
      if(!ids.includes(mode.biome))mode.biome=ids[0]
      select('Terrain')
      $('tiles').scrollTo(0,0)
    }
    if(t==='Road')bindRoadOptions()
    if($('size'))bindSize(t)
    decorate()
    panel.scrollTop=scroll
    const nextStrip=panel.querySelector('.samples')
    if(nextStrip){
      nextStrip.scrollTop=top
      nextStrip.scrollLeft=offset
      const item=nextStrip.querySelector('[aria-pressed=true]')
      if(item&&nextStrip.scrollWidth>nextStrip.clientWidth){
        const rect=item.getBoundingClientRect(),bounds=nextStrip.getBoundingClientRect()
        if(rect.left<bounds.left||rect.right>bounds.right)nextStrip.scrollLeft+=rect.left-bounds.left-(bounds.width-rect.width)/2
      }
    }
    if(focusKey&&!changed){
      const next=[...panel.querySelectorAll('button,input,select')].find(el=>(el.id||el.getAttribute('aria-label')||el.textContent)===focusKey)
      next?.focus({preventScroll:true})
    }
  }
  function bindRoadOptions(){
    for(const el of document.querySelectorAll('[data-kind] canvas')){
      const ctx=el.getContext('2d'),kind=el.parentElement.dataset.kind
      ctx.setTransform(55,0,0,55,0,28)
      const samples=Array.from({length:36},(_,i)=>({x:i/10-.1,z:.21*Math.cos(i*.19-.25)}))
      drawRoads(ctx,{strokes:[{kind,width:styles[kind].width,samples}],junctions:[]})
    }
    const control=$('pavingScale')
    if(!kit.stone)control.closest('.slider').hidden=true
    control.value=mode.pavingScale
    control.oninput=()=>{
      $('scaleValue').textContent=Number(control.value).toFixed(1)+'×'
      control.setAttribute('aria-valuetext',$('scaleValue').textContent)
      control.style.setProperty('--value',(Number(control.value)-1)*100/3+'%')
    }
    control.oninput()
    control.onchange=()=>{
      mode.pavingScale=Number(control.value)
      view.land.setPavingScale(mode.pavingScale)
      view.redraw(true)
      try{localStorage.setItem(scaleKey,String(mode.pavingScale))}catch{}
    }
  }
  function bindSize(t){
    const el=$('size')
    el.oninput=()=>{
      mode.widths[t]=Number(el.value)/100
      if(t==='Road')roadWidths[mode.roadKind]=mode.widths.Road
      const relative=t==='River'?(mode.widths.River/.48)**2:mode.widths.Road/styles[mode.roadKind].width
      $('sizeText').textContent=Math.round(relative*100)+'%'
      el.setAttribute('aria-valuetext',$('sizeText').textContent)
      el.style.setProperty('--value',100*(el.value-el.min)/(el.max-el.min)+'%')
    }
    el.oninput()
  }
  $('tools').onclick=e=>{const b=e.target.closest('button');if(b)select(b.dataset.tool)}
  $('options').onclick=e=>{
    const b=e.target.closest('button')
    if(!b||b.disabled||session.drag)return
    if(b.dataset.radius!==undefined){
      mode.radius=Number(b.dataset.radius)
      if(mode.brushLayer()==='Features')mode.segmentBrush=false
      select(mode.tool);return
    }
    if(b.id==='resetSize'){
      const value=mode.tool==='River'?brushRiverWidth:brushRoadWidths[mode.roadKind]
      $('size').value=value*100
      $('size').oninput()
      return
    }
    if(b.dataset.scope){mode.segmentBrush=b.dataset.scope==='segment';select(mode.tool);return}
    if(b.dataset.feature){mode.removeFeature=b.dataset.feature==='Remove';select(mode.tool);return}
    if(b.dataset.line){
      const {line,kind,level}=b.dataset
      if(line==='action')mode.removeLine=level==='2'
      else if(line==='kind')mode.line.kind=kind
      else if(line==='flip')mode.line.flip=level==='1'
      else mode.line[line]=Number(level)
      select('Terrain');return
    }
    if(b.dataset.group){
      mode.category=b.dataset.group
      if(mode.category==='Lines'){select('Terrain');return}
      const ids=mode.category==='Land'?(terrainFamilies[mode.family]??landBrushes):mode.category==='Features'?(featureFamilies[mode.featureFamily]??groups.Features):groups[mode.category]
      if(!ids.includes(mode.biome))mode.biome=ids[0]
      select('Terrain');return
    }
    if(b.dataset.townFill){mode.townPaint=b.dataset.townFill==='region';select('Places');return}
    if(b.dataset.fill){mode.regionPaint=b.dataset.fill==='region';select('Places');return}
    if(b.dataset.rural){mode.ruralKind=b.dataset.rural;select('Places');return}
    if(b.dataset.places){mode.placeMode=b.dataset.places;select('Places');return}
    if(['resetMoves','populate','connect'].includes(b.id))view.land.finishPending()
    if(b.id==='resetMoves'){
      const before=store.snapshot()
      delete session.map.moves
      view.land.refreshPlaces();view.redraw(true);store.commit(before);select('Places')
      return
    }
    if(b.dataset.place){mode.settlement=b.dataset.place;select('Places');return}
    if(b.id==='populate'){
      const sites=view.land.suggestSites(mode.walls,mode.levelTerrain)
      if(!sites.length){toast('No open sites found. Paint more level land.');return}
      const before=store.snapshot()
      session.map.villages.push(...sites)
      view.land.paths(session.map.paths);view.land.scenery();view.redraw(true);store.commit(before)
      toast(sites.length+(sites.length===1?' settlement added.':' settlements added.'))
      return
    }
    if(b.id==='levelTerrain'){mode.levelTerrain=!mode.levelTerrain;pressed(b,mode.levelTerrain);overlay.clear();return}
    if(b.id==='valley'){mode.carveValley=!mode.carveValley;pressed(b,mode.carveValley);return}
    if(b.id==='walls'){mode.walls=!mode.walls;pressed(b,mode.walls);return}
    if(b.dataset.clear){store.clearLayer(b.dataset.clear);return}
    if(b.dataset.mode){mode.routing=b.dataset.mode==='route';mode.resurfacing=b.dataset.mode==='replace';select('Road');return}
    if(b.dataset.kind){mode.roadKind=b.dataset.kind;mode.widths.Road=roadWidths[mode.roadKind];select('Road');return}
    if(b.id==='connect'){
      const before=store.snapshot()
      const {added,complete,full}=connectVillages(session.map,view.land.roads(),mode.roadKind,mode.widths.Road)
      if(added.length){
        if(!store.appendPaths(added))return
        view.land.paths(session.map.paths);view.land.scenery();view.redraw(true);store.commit(before)
      }
      toast(full?'Map path limit reached.':!complete?'Some places have no land route.':added.length?
        added.length+(added.length===1?' road added.':' roads added.'):'Places are already connected.')
      return
    }
    if(b.dataset.river){
      mode.spring=b.dataset.river==='spring';mode.valley=b.dataset.river==='valley'
      select('River');return
    }
    if(b.dataset.biome){
      const old=mode.biome
      mode.biome=Number(b.dataset.biome)
      if(old===51||mode.biome===51||mode.category==='Features'&&(old===22)!==(mode.biome===22))select(mode.tool)
      else for(const item of panel.querySelectorAll('[data-biome]'))pressed(item,item===b)
      if(b.dataset.options)options.open(panel.querySelector('[data-options="'+mode.biome+'"]'))
    }
    if(b.dataset.erase){mode.erasing=b.dataset.erase;select('Erase')}
  }
  $('hide').onclick=()=>{$('palette').hidden=true;$('show').hidden=false;$('show').focus({preventScroll:true})}
  $('show').onclick=()=>{$('palette').hidden=false;$('show').hidden=true;$('hide').focus({preventScroll:true})}
  $('focus').onclick=view.reset
  $('compass').onclick=view.north
  $('grid').onclick=()=>{view.land.grid.value=1-view.land.grid.value;pressed($('grid'),!!view.land.grid.value);view.redraw()}
  $('plus').onclick=()=>view.changeZoom(1.25)
  $('minus').onclick=()=>view.changeZoom(.8)
  $('undo').onclick=()=>store.historyStep(false)
  $('redo').onclick=()=>store.historyStep(true)
  window.addEventListener('storage',e=>{
    if(e.key!==scaleKey)return
    const next=readScale()
    if(next===mode.pavingScale)return
    mode.pavingScale=next
    view.land.setPavingScale(mode.pavingScale)
    view.redraw(true)
    if(mode.tool==='Road'||mode.tool==='Places')select(mode.tool)
  })
  return {select}
}
