import {proofLayers} from './proof-layers.js'
import {cloudsEnabled} from './cloud-banks.js'
import {$,modal} from './editor-dom.js'
import {framing,plateCache} from './regional-map.js'
import {illustrate} from './engraving.js'
import {inkColors} from './black-ink.js'
import {pickFeature} from './color-hit.js'
import {picker,bindColors} from './color-picker.js'
import {artReady} from './banners.js'
import {drawScale,ruler} from './print-scale.js'
import {defaultMiles} from './scale.js'
import {prepareDraft,drawDraft,draftQueue} from './export-draft.js'
import {exportCamera} from './export-camera.js'
import {bindPreview,previewControls} from './export-controls.js'
import {outputSize,sizeError,minSide,maxSide} from './export-view.js'

export function regionalExport(map,view,download){
  exportDialog(map,view,download,true,outputSize(view.W,view.H,true))
}

export function imageExport(session,view,source,download){
  exportDialog(session.map,view,download,false,outputSize(source.width,source.height,false),session.labels)
}

function exportDialog(map,view,download,illustrated,initial,banners){
  const camera=exportCamera(view,map)
  // Keep the cloud layer available even if the editor has it switched off.
  const shared={}
  const project=illustrated&&plateCache(cloudsEnabled(map)?map:
    {...map,atmosphere:{...map.atmosphere,activity:1,clouds:true}},shared)
  const proof=illustrated&&proofLayers()
  let lastShot,plate
  function paint(canvas,options){
    const {width,height,labels,grid,scale}=options
    const shot=camera.frame(width,height)
    if(illustrated){
      plate=project(shot)
      lastShot=shot
    }
    const ratio=options.preview??1
    const w=Math.round(width*ratio),h=Math.round(height*ratio)
    if(illustrated)return illustrate(canvas,plate,options.colors,{...options,width:w,height:h,proof})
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
      <section class="printPreview" aria-label="Frame the export">${previewControls}</section>
      <div class="printOptions">
        <div class="printDimensions">${dimension('Width',initial[0])}${dimension('Height',initial[1])}</div>
        <small class="printLimit">256–4,096 px per side · 12 MP maximum</small>
        <div id="printError" role="alert" hidden></div>
        <div class="printLayers">
          <label><input type="checkbox" id="printLabels" ${hidden?'':'checked'}>Labels</label>
          ${illustrated?'<label><input type="checkbox" checked id="printFrame">Border &amp; compass</label>':''}
          <label><input type="checkbox" id="printGrid">Hex grid</label>
          <label><input type="checkbox" id="printScale">Scale bar</label>
          ${illustrated?`<label><input type="checkbox" id="printClouds" ${cloudsEnabled(map)?'checked':''}>Show clouds</label>`:''}
        </div>
        <small class="printHint">${map.hexMiles??defaultMiles} mi per hex · Scale measured at map center</small>
        ${illustrated?picker:''}
      </div>
    </div>`,'Download PNG',()=>{
    if(!accept.disabled&&!saving){
      pending(true);saving=true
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
  view.sky.hold(true)
  const canvas=$('proof'),status=$('proofStatus')
  let ready=false,saving=false,timer,idle,cache
  const draft=$('printDraft'),pickButton=illustrated&&$('pickRegion')
  function pending(value){
    accept.disabled=value
    if(pickButton)pickButton.disabled=value
  }
  pending(true)
  const active=()=>dialog.open&&canvas===$('proof')
  function failed(err){
    if(err)console.error(err)
    saving=false
    dialog.removeAttribute('aria-busy')
    status.textContent='Could not draw the map. Try smaller dimensions.'
    status.hidden=false;$('printSheet').hidden=true;pending(true)
  }
  const w=$('printWidth'),h=$('printHeight'),error=$('printError')
  function options(){
    return {...settings(),width:w.valueAsNumber,height:h.valueAsNumber,
      labels:$('printLabels').checked,frame:$('printFrame')?.checked,
      clouds:$('printClouds')?.checked,grid:$('printGrid').checked,scale:$('printScale').checked}
  }
  function draw(){
    if(!active()||!ready||saving)return
    try{
      const opts=options(),{width,height}=opts
      const reason=sizeError(width,height)
      error.textContent=reason
      error.hidden=!reason
      if(reason){pending(true);return}
      // Cache the same logical plate for full-resolution output. Limit
      // preview memory and avoid large allocations while typing dimensions.
      const ratio=Math.min(1,1600/Math.max(width,height))
      paint(canvas,{...opts,width,height,preview:ratio})
      preview.show()
      if(!cache&&idle===undefined&&globalThis.requestIdleCallback){
        idle=requestIdleCallback(()=>{if(active()&&!cache)prepare()})
      }
      status.hidden=true;pending(false)
    }catch(err){failed(err)}
  }
  function prepare(){
    try{cache=prepareDraft(map,view.land,shared)}
    catch(error){cache=false;console.warn('Export draft unavailable',error)}
  }
  const motion=draftQueue(()=>{
    if(!active()||saving)return
    preview.sync()
    if(cache===undefined)prepare()
    if(!cache)return
    try{
      drawDraft(draft,cache,camera.current,map,options())
      draft.hidden=false
    }catch(error){
      cache=false;draft.hidden=true
      console.warn('Export draft unavailable',error)
    }
  },()=>schedule(0))
  function schedule(delay){
    if(saving)return
    motion.clear()
    pending(true)
    clearTimeout(timer)
    timer=setTimeout(draw,delay)
  }
  const update=()=>schedule(70)
  const preview=bindPreview(camera,schedule,()=>ready&&!saving&&!!camera.current&&active(),{
    change(continuous){
      clearTimeout(timer)
      pending(true)
      motion.change(continuous)
    },
    settle:motion.settle
  })
  w.oninput=h.oninput=update
  function pick(point){
    if(!active()||!ready||saving||accept.disabled||!draft.hidden||!plate)return
    return pickFeature(canvas,plate,map,lastShot.cam,options(),point)
  }
  const settings=illustrated?bindColors(update,pick):()=>({})
  for(const box of dialog.querySelectorAll('.printLayers input'))box.onchange=update
  dialog.addEventListener('close',()=>{
    view.sky.hold(false)
    clearTimeout(timer)
    motion.clear()
    if(idle!==undefined)cancelIdleCallback(idle)
    if(illustrated)proof.clear()
    cache=null
    draft.width=draft.height=1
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
