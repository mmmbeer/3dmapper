import {$,modal} from './editor-dom.js'
import {framing,regionalMap} from './regional-map.js'
import {illustrate} from './engraving.js'
import {inkColors} from './black-ink.js'
import {picker,bindColors} from './color-picker.js'
import {artReady} from './banners.js'
import {drawScale,ruler} from './print-scale.js'
import {defaultMiles} from './scale.js'
import {exportView,outputSize,sizeError,minSide,maxSide} from './export-view.js'

export function regionalExport(map,view,download){
  exportDialog(map,view,download,true,outputSize(view.W,view.H,true))
}

export function imageExport(session,view,source,download){
  exportDialog(session.map,view,download,false,outputSize(source.width,source.height,false),session.labels)
}

function exportDialog(map,view,download,illustrated,initial,banners){
  const original={cam:view.cam.clone(),land:view.land}
  let shot,plate,lastKey,topDown=false,northUp=false,fit=false
  function paint(canvas,options){
    const {width,height,labels,grid,scale}=options
    const key=[width,height,topDown,northUp,fit].join('/')
    if(key!==lastKey){
      shot=exportView(original,map,{width,height,topDown,northUp,fit})
      if(illustrated)plate=regionalMap(map,shot)
      lastKey=key
    }
    const ratio=options.preview??1
    const w=Math.round(width*ratio),h=Math.round(height*ratio)
    if(illustrated)return illustrate(canvas,plate,options.colors,{...options,width:w,height:h})
    canvas.width=w;canvas.height=h
    view.printImage(canvas,shot,grid)
    if(labels)banners.printLabels(canvas,shot)
    if(scale){
      const {width:u,height:v}=framing(shot)
      const c=canvas.getContext('2d')
      c.save()
      c.scale(w/u,h/v)
      drawScale(c,{width:u,height:v,ruler:ruler(shot,map,u,v)},inkColors,false)
      c.restore()
    }
  }
  const dimension=(name,value)=>`<label>${name} (px)<input id="print${name}" type="number" required min="${minSide}" max="${maxSide}" step="1" value="${value}"></label>`
  const dialog=$('dialog'),accept=$('accept'),hidden=$('labels').hidden
  modal(illustrated?'Hand-drawn regional map':'Map image',`
    <div id="regional">
      <div class="proof"><canvas id="proof" aria-label="${illustrated?'Regional map':'Map image'} preview" hidden></canvas>
        <span role="status" id="proofStatus">Drawing the map…</span></div>
      <div class="printOptions">
        <div class="printDimensions">${dimension('Width',initial[0])}${dimension('Height',initial[1])}</div>
        <small class="printLimit">256–4,096 px per side · 12 MP maximum</small>
        <div class="printViews">
          <button type="button" id="printTop" aria-pressed="false">Top down</button>
          <button type="button" id="printNorth" aria-pressed="false">North up</button>
          <button type="button" id="printFit" aria-pressed="false">Fit to dimensions</button>
        </div>
        <div class="printSummary"><span id="printSize" aria-live="polite"></span><button type="button" id="printReset">Reset view</button></div>
        <div id="printError" role="alert" hidden></div>
        ${illustrated?picker:''}
        <div class="printLayers">
          <label><input type="checkbox" id="printLabels" ${hidden?'':'checked'}>Labels</label>
          ${illustrated?'<label><input type="checkbox" checked id="printFrame">Border &amp; compass</label>':''}
          <label><input type="checkbox" id="printGrid">Hex grid</label>
          <label><input type="checkbox" id="printScale">Scale bar</label>
        </div>
        <small class="printHint">${map.hexMiles??defaultMiles} mi per hex. The scale bar measures distance at the center of the view.</small>
      </div>
    </div>`,'Download PNG',()=>{
    if(!accept.disabled&&!saving){
      accept.disabled=true;saving=true
      const {style,scheme}=settings()
      const suffix=!illustrated?'.png':style==='ink'?'-black-ink.png':
        style!=='watercolor'?`-${style}-${scheme}.png`:scheme==='watercolor'?'-regional.png':'-'+scheme+'.png'
      const request=options()
      if(sizeError(request.width,request.height)){saving=false;draw();return false}
      const image=document.createElement('canvas')
      try{
        dialog.setAttribute('aria-busy','true')
        paint(image,request)
        image.toBlob(blob=>{
          image.width=image.height=1
          dialog.removeAttribute('aria-busy')
          if(!active())return
          if(!blob){failed();return}
          download(blob,suffix)
          dialog.close()
        },'image/png')
      }catch(err){image.width=image.height=1;failed(err)}
    }
    return false
  })
  const canvas=$('proof'),status=$('proofStatus')
  let ready=false,saving=false,timer
  accept.disabled=true
  const active=()=>dialog.open&&canvas===$('proof')
  function failed(err){
    if(err)console.error(err)
    saving=false
    dialog.removeAttribute('aria-busy')
    status.textContent='Could not draw the map. Try smaller dimensions.'
    status.hidden=false;canvas.hidden=true;accept.disabled=true
  }
  const w=$('printWidth'),h=$('printHeight'),error=$('printError')
  function options(){
    return {...settings(),width:w.valueAsNumber,height:h.valueAsNumber,topDown,northUp,fit,
      labels:$('printLabels').checked,frame:$('printFrame')?.checked,
      grid:$('printGrid').checked,scale:$('printScale').checked}
  }
  function draw(){
    if(!active()||!ready||saving)return
    try{
      const opts=options(),{width,height}=opts
      const reason=sizeError(width,height)
      error.textContent=reason
      error.hidden=!reason
      if(reason){$('printSize').textContent='Check dimensions';accept.disabled=true;return}
      // Cache the same logical plate for full-resolution output. Limit
      // preview memory and avoid large allocations while typing dimensions.
      const ratio=Math.min(1,1600/Math.max(width,height))
      paint(canvas,{...opts,width,height,preview:ratio})
      $('printSize').textContent=width+' × '+height+' px'
      status.hidden=true;canvas.hidden=false;accept.disabled=false
    }catch(err){failed(err)}
  }
  function update(){
    if(saving)return
    accept.disabled=true
    clearTimeout(timer)
    timer=setTimeout(draw,70)
  }
  function reframe(){
    $('printTop').setAttribute('aria-pressed',topDown)
    $('printNorth').setAttribute('aria-pressed',northUp)
    $('printFit').setAttribute('aria-pressed',fit)
    update()
  }
  $('printTop').onclick=()=>{topDown=!topDown;reframe()}
  $('printNorth').onclick=()=>{northUp=!northUp;reframe()}
  $('printFit').onclick=()=>{fit=!fit;reframe()}
  $('printReset').onclick=()=>{topDown=northUp=fit=false;w.value=initial[0];h.value=initial[1];reframe()}
  w.oninput=h.oninput=update
  const settings=illustrated?bindColors(update):()=>({})
  for(const box of dialog.querySelectorAll('.printLayers input'))box.onchange=update
  dialog.addEventListener('close',()=>{
    clearTimeout(timer)
    dialog.removeAttribute('aria-busy')
    canvas.width=canvas.height=1
    if(canvas===$('proof')){
      $('content').replaceChildren()
      $('form').onsubmit=null
      accept.disabled=false
      $('export').focus()
    }
  },{once:true})
  requestAnimationFrame(async()=>{
    if(!active())return
    try{
      await Promise.all([document.fonts.ready,artReady])
      if(!active())return
      view.land.finishPending()
      ready=true;draw()
    }catch(err){if(active())failed(err)}
  })
}
