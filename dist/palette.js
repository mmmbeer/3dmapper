import {kit} from './optional-kit.js'
import {defaultScale} from './paving.js'
import {styles,drawRoads,connectVillages} from './roads.js'
import {$,toast} from './editor-dom.js'
import {tools} from './tool-state.js'
import {groups,settlementSizes,isStronghold} from './biomes.js'
import {tile,ruralTile,placeTile} from './tiles.js'
import {ruralKinds} from './world.js'

export function bindPalette(session,mode,view,overlay,store,canvas,openClimate){
  const scaleKey='hexgrove.paving.scale'
  function readScale(){
    try{
      const n=Number(localStorage.getItem(scaleKey))
      if(n>=1&&n<=4)return n
    }catch{}
    return defaultScale
  }
  mode.pavingScale=readScale()
  const roadWidths=Object.fromEntries(Object.entries(styles).map(([k,v])=>[k,v.width]))
  function scopeButton(small){
    const hex='M12 1 21.5 6.5V17.5L12 23 2.5 17.5V6.5Z'
    const lines='M12 8V1M15.5 10 21.5 6.5M15.5 14 21.5 17.5M12 16V23M8.5 14 2.5 17.5M8.5 10 2.5 6.5'
    const core='M12 8 15.5 10V14L12 16 8.5 14V10Z'
    return '<button data-scope="'+(small?'segment':'hex')+'" aria-pressed="'+(small===mode.segmentMode())+'"'+(small&&mode.biome===22?' disabled':'')+'>'+
      '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">'+
      '<path d="'+hex+'" fill="currentColor" fill-opacity="'+(small?0:.4)+'"/>'+
      (small?'<path d="'+lines+'"/><path d="'+core+'" fill="currentColor"/>':'')+'</svg>'+
      (small?'Segment':'Whole hex')+'</button>'
  }
  const icons=['paintbrush','route','waves','house','eraser','hand']
  const actions=['Drag to paint','Drag to draw a road','Drag to draw a river','Click to place or update','Drag to erase','Drag to pan']
  const icon=s=>'<i data-lucide="'+s+'"></i>'
  $('tools').innerHTML=tools.map((t,i)=>'<button title="'+t+' ('+(i+1)+')" aria-label="'+t+'" data-tool="'+t+'">'+icon(icons[i])+'<span>'+t+'</span></button>').join('')
  const pressed=(b,yes)=>b.setAttribute('aria-pressed',yes)
  function reflect(){
    for(const b of document.querySelectorAll('[data-biome]'))pressed(b,Number(b.dataset.biome)===mode.biome)
  }
  function select(t){
    if(session.drag)return
    mode.tool=t;overlay.clear()
    for(const b of $('tools').children)pressed(b,t===b.dataset.tool)
    $('palette').hidden=t==='Move';$('show').hidden=true
    if(t==='Move'&&view.mobile.matches)toast('Drag to rotate. Pan or pinch with two fingers.')
    $('heading').textContent=t==='Terrain'?'Biomes':t
    $('action').textContent=t==='River'&&mode.spring?'Place a spring':t==='River'&&mode.valley?'Drag to guide the river':t==='Road'&&mode.routing?'Drag to guide the route':actions[tools.indexOf(t)]
    canvas.style.cursor=t==='Move'||mode.moving()?'grab':'crosshair'
    if(t==='Road'&&mode.resurfacing)$('action').textContent='Click an existing road to change its surface'
    if(mode.moving())$('action').textContent='Drag a marked landmark'
    const {content,slider,route}=toolOptions(t)
    $('options').innerHTML=content
    store.state()
    if(t==='Road')bindRoadOptions()
    if(slider)bindSize(t,route)
    reflect()
    decorate()
  }
  function toolOptions(t){
    let content=''
    if(t==='Terrain'){
      content='<div class="river-mode categories">'+Object.keys(groups).map(g=>
        '<button data-group="'+g+'" aria-pressed="'+(g===mode.category)+'">'+g+'</button>').join('')+'</div>'+
        (mode.category==='Features'?'<div class="river-mode feature-mode">'+['Add','Remove'].map((verb,i)=>
          '<button data-feature="'+verb+'" aria-pressed="'+(!!i===mode.removeFeature)+'">'+verb+'</button>').join('')+'</div>'+
          '<div role="group" aria-label="Feature brush" class="river-mode scope">'+scopeButton(false)+scopeButton(true)+'</div>':'')+
        '<div id="tiles">'+groups[mode.category].map(i=>'<button data-biome="'+i+'">'+tile(i,mode.category==='Features')+mode.terrainName(i)+icon('check')+'</button>').join('')+
        '<button id="climateOpen"><svg class="tile" viewBox="0 0 100 76" aria-hidden="true"><defs><clipPath id="globe"><circle cx="50" cy="38" r="32"/></clipPath></defs><g clip-path="url(#globe)"><path fill="#4288bc" d="M15 4h70v70H15z"/><path fill="#93c46d" d="M22 19l20-8 13 17-12 7-13-3-6 10-8-5zm35 9 27-8 2 28-18 4-5 13-13-8-4-17z"/><path fill="#c2edff" d="M16 8h68v9Q51 24 16 17zM16 70h68V58Q51 51 16 58z"/><path fill="#15bc84" opacity=".7" d="M16 32Q51 39 84 32v10Q51 49 16 42z"/><path fill="none" stroke="#fff6cf" stroke-width="2.8" d="M15 36Q50 44 85 36"/></g></svg>Climate</button></div>'
      content+='<p class="reroll">'+({Coast:'Paint water to clear land or an island.',Land:'Paint whole hexes. Use Features for a single hill or peak.',Features:mode.biome===22?'Volcanoes use whole hexes and form islands on water.':mode.segmentMode()?'Click one of seven segments or drag across several.':'Choose Segment to paint part of a hex.'})[mode.category]+'</p>'
      if(mode.category==='Features')$('action').textContent=mode.removeFeature?'Drag to remove features':'Drag to add features'
    }
    if(t==='Erase')content=['Paths','Places','Farmland','Terrain'].map(name=>'<button class="choice" aria-pressed="'+(mode.erasing===name)+'">'+name+'</button>').join('')+'<p>'+(mode.erasing==='Terrain'?'Replace painted terrain with water.':mode.erasing==='Farmland'?'Erase one plot or a whole painted region. A red × marks a plot blocked by a later edit.':mode.erasing==='Paths'?'Touch a road or river to remove the whole stroke.':'Touch a settlement to remove it.')+'</p>'
    if(t==='Places'){
      content='<div class="river-mode place-mode">'+Object.entries({build:'Towns',farms:'Farms',move:'Landmarks'}).map(([option,label])=>
        '<button data-places="'+option+'" aria-pressed="'+(mode.placeMode===option)+'">'+label+'</button>').join('')+'</div>'
      if(mode.farming()){
        $('action').textContent=mode.regionMode()?'Trace a region and release':'Click or drag to paint'
        content+='<div class="places farm-tools">'+ruralKinds.map(kind=>
          '<button data-rural="'+kind+'" aria-pressed="'+(kind===mode.ruralKind)+'">'+ruralTile(kind)+'<span>'+kind+'</span></button>').join('')+'</div>'+
          (['Field','Orchard'].includes(mode.ruralKind)?'<div class="river-mode farm-mode"><button data-fill="brush" aria-pressed="'+!mode.regionPaint+'">Brush</button><button data-fill="region" aria-pressed="'+mode.regionPaint+'">Region</button></div>':'')+
          (mode.regionMode()?'<p>Trace an outline, drag diagonally for a rectangle or drag straight for a strip. Pause to preview. Release to plant.</p>':
          '<p>Click to place one or drag to paint several. Paths join nearby roads and towns.</p>')+
          (mode.ruralKind==='Field'?'<p class="road-note">Farmhouses appear on level ground with room for a yard.</p>':'')
      }else if(mode.moving()){
        const total=view.land.plan?.landmarks.length??0
        content+='<p>'+(total?'Drag a gold marker to move a landmark onto open land. Moved landmarks appear in green.':'Draw a longer road or river across open land to generate landmarks.')+'</p>'+
          '<button class="choice" id="resetMoves" '+(Object.keys(session.map.moves??{}).length?'':'disabled')+'>Reset positions</button>'
      }else{
        const fixed=isStronghold(mode.settlement)
        $('action').textContent=fixed?'Click to place a '+mode.settlement.toLowerCase():mode.townPaint?'Trace a settlement and release':'Click to place or drag a region'
        const subtitles={Village:'Cottages and a green',Town:'Market and town hall',City:'Districts and a keep',Castle:'Keep and towers',Fort:'Walled garrison'}
        content+='<div class="places">'+Object.keys(settlementSizes).map(type=>
        '<button data-place="'+type+'" aria-pressed="'+(type===mode.settlement)+'">'+placeTile(type)+'<span>'+type+'<small>'+subtitles[type]+'</small></span></button>').join('')+'</div>'+
        '<div class="river-mode farm-mode"><button data-town-fill="single" aria-pressed="'+(fixed||!mode.townPaint)+'">Single</button><button data-town-fill="region" aria-pressed="'+(!fixed&&mode.townPaint)+'" '+(fixed?'disabled':'')+'>Region</button></div>'+
        '<button id="valley" aria-pressed="'+mode.carveValley+'" title="Level rugged ground for new settlements and expansions">Carve valley<span></span></button>'+
        '<button id="walls" aria-pressed="'+(fixed||mode.walls)+'" '+(fixed?'disabled':'')+'>City walls<span></span></button>'+
        (fixed?'<p>Click on dry ground near a road. Click again for a new layout.</p>':mode.townPaint?'<p>Trace a boundary or drag a rectangle. Touch or overlap a settlement to expand it. Pause to preview.</p>':'<p>Click to place or update. Drag to build or expand a settlement. Click again for a new layout.</p>')+
        '<button id="populate">'+icon('house')+'Generate places</button><p class="road-note">Add up to 7 settlements on open land. The wall setting applies to generated cities.</p>'
      }
    }
    const route=t==='River'||t==='Road'
    if(t==='Road'){
      content='<div class="river-mode road-mode"><button data-mode="draw" aria-pressed="'+(!mode.routing&&!mode.resurfacing)+'">Draw</button><button data-mode="route" aria-pressed="'+mode.routing+'">Route</button><button data-mode="replace" aria-pressed="'+mode.resurfacing+'">Resurface</button></div>'+
        (mode.resurfacing?'<p>Choose a surface and click an existing road. Its route and width stay the same.</p>':mode.routing?'<p>Drag to guide the road. Routes seek low passes and use switchbacks on steep climbs.</p>':'<p>Draw a path to cut into slopes. Use Route for gentler climbs.</p>')+
        '<div class="road-types">'+['dirt','gravel','stone','snow','cart','trail'].map(k=>[k,styles[k]]).map(([k,s])=>
          '<button data-kind="'+k+'" aria-pressed="'+(k===mode.roadKind)+'"><canvas width="180" height="56"></canvas>'+s.name+'</button>').join('')+'</div>'
    }
    if(t==='River'){
      content='<div class="river-mode"><button aria-pressed="'+(!mode.spring&&!mode.valley)+'">Draw</button><button aria-pressed="'+mode.valley+'">Valley</button><button aria-pressed="'+mode.spring+'">Spring</button></div>'+
        (mode.spring?'<p>Tap high ground to start a river. Low basins fill and drain through their lowest bank.</p>':mode.valley?'<p>Drag in either direction. Water follows low ground near your stroke.</p>':'<p>Draw in either direction. Trace a river to merge.</p>')+
        '<p>Tributaries widen the river. Flat coasts can form deltas.</p>'
    }
    const slider=route&&!(t==='Road'&&mode.resurfacing)||t==='Terrain'&&!mode.segmentMode()||t==='Erase'&&mode.erasing==='Terrain'
    if(slider)content+='<div class="brush"><div class="row"><label for="size">'+(t==='River'?'Flow':route?'Width':'Brush size')+'</label><output id="sizeText"></output></div><input type="range" id="size" min="'+(t==='Road'?8:route?12:0)+'" max="'+(route?100:4)+'" value="'+(route?Math.round(mode.widths[t]*100):mode.radius)+'"></div>'
    if(t==='Road')content+='<div class="brush pavingScale"><div class="row"><label for="pavingScale">Paving size</label><output id="scaleValue"></output></div><input id="pavingScale" type="range" min="1" max="4" step=".1" title="Adjust surface detail on all roads in this browser"></div>'
    if(t==='Road'&&!mode.resurfacing)content+='<button id="connect" class="choice">'+icon('route')+'Connect places</button>'+
      '<p class="road-note">'+(session.map.villages.length<2?'Place at least two places to connect them.':'New links use the selected road type and width.')+'</p><p class="road-note stops">Long routes attract inns and trading posts on open ground.</p>'
    if(route||t==='Erase'&&mode.erasing==='Paths'){
      const kinds=route?[t]:['Road','River','Both']
      content+='<div class="clear-actions">'+kinds.map(k=>'<button data-clear="'+k+'">'+icon('eraser')+'Clear '+(k==='Both'?'both':k.toLowerCase()+'s')+'</button>').join('')+'</div>'
    }
    return {content,slider,route}
  }
  function bindRoadOptions(){
    for(const el of document.querySelectorAll('[data-kind] canvas')){
      const ctx=el.getContext('2d'),kind=el.parentElement.dataset.kind
      ctx.setTransform(55,0,0,55,0,28)
      const samples=Array.from({length:36},(_,i)=>({x:i/10-.1,z:.21*Math.cos(i*.19-.25)}))
      drawRoads(ctx,{strokes:[{kind,width:styles[kind].width,samples}],junctions:[]})
    }
    if($('connect'))$('connect').disabled=session.map.villages.length<2
    const control=$('pavingScale')
    if(!kit.stone)control.closest('.brush').hidden=true
    control.value=mode.pavingScale
    control.oninput=()=>{
      $('scaleValue').textContent=Number(control.value).toFixed(1)+'×'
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
  function bindSize(t,route){
    const el=$('size')
    el.oninput=()=>{
      if(route)mode.widths[t]=Number(el.value)/100;else mode.radius=Number(el.value)
      if(t==='Road')roadWidths[mode.roadKind]=mode.widths.Road
      $('sizeText').textContent=t==='River'?Math.round((mode.widths.River/.48)**2*100)+'%':route?Math.round(mode.widths[t]/styles[mode.roadKind].width*100)+'%':mode.radius===0?'1 hex':(3*mode.radius*(mode.radius+1)+1)+' hexes'
      el.style.setProperty('--value',100*(el.value-el.min)/(el.max-el.min)+'%')
    }
    el.oninput()
  }
  $('tools').onclick=e=>{const b=e.target.closest('button');if(b)select(b.dataset.tool)}
  $('options').onclick=e=>{
    const b=e.target.closest('button')
    if(!b||session.drag)return
    if(b.id==='climateOpen'){openClimate();return}
    if(b.dataset.scope){mode.segmentBrush=b.dataset.scope==='segment';select(mode.tool);return}
    if(b.dataset.feature){mode.removeFeature=b.dataset.feature==='Remove';select(mode.tool);return}
    if(b.dataset.group){
      mode.category=b.dataset.group
      if(!groups[mode.category].includes(mode.biome))mode.biome=groups[mode.category][0]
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
      const sites=view.land.suggestSites(mode.walls)
      if(!sites.length){toast('No open sites found. Paint more level land.');return}
      const before=store.snapshot()
      session.map.villages.push(...sites)
      view.land.paths(session.map.paths);view.land.scenery();view.redraw(true);store.commit(before)
      toast(sites.length+(sites.length===1?' settlement added.':' settlements added.'))
      return
    }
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
    if(b.closest('.river-mode')){mode.spring=b.textContent==='Spring';mode.valley=b.textContent==='Valley';select('River');return}
    if(b.dataset.biome){
      const old=mode.biome
      mode.biome=Number(b.dataset.biome)
      if(mode.category==='Features'&&(old===22||mode.biome===22))select(mode.tool)
      else reflect()
    }
    if(b.classList.contains('choice')){mode.erasing=b.textContent;select(mode.tool)}
  }
  $('hide').onclick=()=>{$('palette').hidden=true;$('show').hidden=false}
  $('show').onclick=()=>{$('palette').hidden=false;$('show').hidden=true}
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
