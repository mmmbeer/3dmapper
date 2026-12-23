import {$} from './editor-dom.js'
import {previewMatrix} from './export-camera.js'
import {clamp} from './world.js'

export const previewControls=`
  <div class="printTools" role="group" aria-label="Export view">
    <div class="printModes">
      <button type="button" id="printPan" aria-pressed="true" title="Drag to pan">Pan</button>
      <button type="button" id="printTilt" aria-pressed="false" title="Drag vertically to tilt">Tilt</button>
    </div>
    <div class="printZoom">
      <button type="button" id="printOut" aria-label="Zoom out">−</button>
      <button type="button" id="printIn" aria-label="Zoom in">+</button>
    </div>
    <button type="button" id="printReset" title="Return to the editor camera">Reset view</button>
  </div>
  <div class="proof">
    <div id="printSheet" hidden>
      <canvas id="proof" tabindex="0" aria-label="Export preview" aria-describedby="printGestures"></canvas>
    </div>
    <span role="status" id="proofStatus">Drawing the map…</span>
  </div>
  <div class="printViews">
    <button type="button" id="printTop" aria-pressed="false">Top down</button>
    <button type="button" id="printNorth" aria-pressed="false">North up</button>
    <button type="button" id="printFit" aria-pressed="false">Fit to dimensions</button>
    <output id="printAngle" aria-label="View angle"></output>
  </div>
  <small id="printGestures">Drag to pan · Shift-drag to tilt · Scroll or pinch to zoom</small>`

// Keep a stable pointer surface while the previous render moves under it.
// Two contacts always pan and zoom, even when the drag tool is Tilt.
export function bindPreview(camera,update,enabled){
  const canvas=$('proof'),sheet=$('printSheet'),pointers=new Map()
  let last,tilting=false,rendered
  const toggle=(name,on)=>$('print'+name).setAttribute('aria-pressed',on)
  function sync(){
    toggle('Top',camera.topDown)
    toggle('North',camera.northUp)
    toggle('Fit',camera.fitted)
    $('printNorth').disabled=!camera.canNorth
    $('printAngle').textContent=camera.tilt+'°'
  }
  function changed(delay=110){
    sync()
    const {width,height}=sheet.getBoundingClientRect()
    if(width&&height&&rendered){
      const matrix=previewMatrix(rendered,camera.current.cam,width,height)
      canvas.style.transform='matrix3d('+matrix.join(',')+')'
    }
    update(delay)
  }
  function mode(tilt){
    tilting=tilt
    toggle('Pan',!tilt);toggle('Tilt',tilt)
    sheet.classList.toggle('tilting',tilt)
    $('printGestures').textContent=tilt?'Drag up or down to tilt · Scroll or pinch to zoom':
      'Drag to pan · Shift-drag to tilt · Scroll or pinch to zoom'
  }
  $('printPan').onclick=()=>mode(false)
  $('printTilt').onclick=()=>mode(true)
  for(const [name,method] of Object.entries({Top:'toggleTop',North:'toggleNorth',Fit:'toggleFit',Reset:'reset'})){
    $('print'+name).onclick=()=>{
      if(!enabled())return
      camera[method]()
      if(name==='Reset')mode(false)
      changed(0)
    }
  }
  function zoom(factor,at){
    if(!enabled())return
    camera.move(at,at,factor);changed()
  }
  $('printIn').onclick=()=>zoom(1.25)
  $('printOut').onclick=()=>zoom(.8)
  function local(e){
    const box=sheet.getBoundingClientRect()
    return {x:(e.clientX-box.left)/box.width,y:(e.clientY-box.top)/box.height}
  }
  function pose(){
    const [a,b]=pointers.values()
    if(!b)return a&&{...local(a),tilt:tilting||a.shiftKey||a.button===2||(a.buttons&2)}
    return {...local({clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2}),
      distance:Math.max(6,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))}
  }
  sheet.oncontextmenu=e=>e.preventDefault()
  sheet.onpointerdown=e=>{
    if(!enabled()||pointers.size>=2||e.button===1)return
    e.preventDefault()
    canvas.focus({preventScroll:true})
    sheet.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,e);last=pose()
    sheet.classList.add('dragging')
  }
  sheet.onpointermove=e=>{
    if(!pointers.has(e.pointerId)||!enabled())return
    pointers.set(e.pointerId,e)
    const next=pose()
    if(next.distance)camera.move(last,next,next.distance/last.distance)
    else if(last.tilt)camera.tiltBy((next.y-last.y)*1.65)
    else camera.move(last,next)
    last=next;changed(150)
  }
  sheet.onpointerup=sheet.onpointercancel=sheet.onlostpointercapture=e=>{
    if(!pointers.delete(e.pointerId))return
    last=pose()
    if(!last){
      sheet.classList.remove('dragging')
      if(rendered!==camera.current?.cam)update(0)
    }
  }
  sheet.onwheel=e=>{
    e.preventDefault()
    const unit=e.deltaMode===1?16:e.deltaMode===2?sheet.clientHeight:1
    zoom(Math.exp(-clamp(e.deltaY*unit,-220,220)*.002),local(e))
  }
  canvas.onkeydown=e=>{
    if(!enabled())return
    const d={ArrowLeft:[-.07,0],ArrowRight:[.07,0],ArrowUp:[0,-.07],ArrowDown:[0,.07]}[e.key]
    if(d){
      if((e.shiftKey||tilting)&&d[1])camera.tiltBy(d[1])
      else camera.move(undefined,{x:.5-d[0],y:.5-d[1]})
    }else if(['+','=','-'].includes(e.key))camera.move(undefined,undefined,e.key==='-'?.8:1.25)
    else if(e.key==='Home')camera.reset()
    else return
    e.preventDefault();changed()
  }
  return ()=>{
    rendered=camera.current.cam
    sheet.style.setProperty('--ratio',canvas.width/canvas.height)
    canvas.style.transform=''
    sheet.hidden=false
    sync()
  }
}
