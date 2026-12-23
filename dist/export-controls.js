import {$} from './editor-dom.js'
import {gizmo,bindGizmo} from './export-gizmo.js'
import {clamp} from './world.js'

export const previewControls=`
  <div class="printTools" role="group" aria-label="Export view">
    <button type="button" id="axisToggle" aria-pressed="true" aria-controls="axisGizmo" title="Show or hide camera gizmo">Axes</button>
    <div class="printZoom">
      <button type="button" id="printOut" aria-label="Zoom out">−</button>
      <button type="button" id="printIn" aria-label="Zoom in">+</button>
    </div>
    <button type="button" id="printReset" title="Return to the editor camera">Reset view</button>
  </div>
  <div class="proof">
    <div id="printSheet" hidden>
      <canvas id="proof" tabindex="0" aria-label="Export preview" aria-describedby="printGestures"></canvas>
      <canvas id="printDraft" aria-hidden="true" hidden></canvas>
    </div>
    ${gizmo}
    <span role="status" id="pickHint" hidden>Choose a region on the map · Esc to cancel</span>
    <span role="status" id="proofStatus">Drawing the map…</span>
  </div>
  <div class="printViews">
    <button type="button" id="printTop" aria-pressed="false">Top down</button>
    <button type="button" id="printNorth" aria-pressed="false">North up</button>
    <button type="button" id="printFit" aria-pressed="false">Fit to dimensions</button>
    <output id="printAngle" aria-label="View angle"></output>
  </div>
  <small id="printGestures">Drag to pan · Drag the ring to rotate or Y to tilt · Scroll or pinch to zoom</small>`

// The draft and the final proof share one stable pointer surface.
export function bindPreview(camera,update,enabled,motion){
  const canvas=$('proof'),sheet=$('printSheet'),pointers=new Map()
  let last,visible=true
  $('axisToggle').onclick=()=>{
    visible=!visible
    $('axisToggle').setAttribute('aria-pressed',visible)
    if(visible&&camera.current)orient()
    else $('axisGizmo').hidden=true
  }
  const toggle=(name,on)=>$('print'+name).setAttribute('aria-pressed',on)
  function sync(){
    toggle('Top',camera.topDown)
    toggle('North',camera.northUp)
    toggle('Fit',camera.fitted)
    $('printNorth').disabled=!camera.canNorth
    $('printAngle').textContent=camera.tilt+'°'
    if(visible)orient()
  }
  function changed(discrete=false){
    motion.change(!discrete)
  }
  const orient=bindGizmo(camera,{
    enabled,
    pan(dx,dy,discrete){
      const {width,height}=sheet.getBoundingClientRect()
      if(width&&height){
        camera.move(undefined,{x:.5+dx/width,y:.5+dy/height})
        changed(discrete)
      }
    },
    orbit(turn,rise,discrete){
      camera.orbitBy(turn,rise);changed(discrete)
    },
    end:motion.settle,
    snap(axis){
      if(!enabled())return
      camera.snap(axis);sync();update(0)
    }
  })
  for(const [name,method] of Object.entries({Top:'toggleTop',North:'toggleNorth',Fit:'toggleFit',Reset:'reset'})){
    $('print'+name).onclick=()=>{
      if(!enabled())return
      camera[method]()
      sync();update(0)
    }
  }
  function zoom(factor,at){
    if(!enabled())return
    camera.move(at,at,factor);changed(true)
  }
  $('printIn').onclick=()=>zoom(1.25)
  $('printOut').onclick=()=>zoom(.8)
  function local(e){
    const box=sheet.getBoundingClientRect()
    return {x:(e.clientX-box.left)/box.width,y:(e.clientY-box.top)/box.height}
  }
  function pose(){
    const [a,b]=pointers.values()
    if(!b)return a&&{...local(a),orbit:a.shiftKey||a.button===2||(a.buttons&2)}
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
    else if(last.orbit)camera.orbitBy((last.x-next.x)*3,(next.y-last.y)*1.65)
    else camera.move(last,next)
    last=next;changed()
  }
  sheet.onpointerup=sheet.onpointercancel=sheet.onlostpointercapture=e=>{
    if(!pointers.delete(e.pointerId))return
    last=pose()
    if(!last){
      sheet.classList.remove('dragging')
      motion.settle()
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
      if(e.shiftKey)camera.orbitBy(d[0],-d[1])
      else camera.move(undefined,{x:.5-d[0],y:.5-d[1]})
    }else if(['+','=','-'].includes(e.key))camera.move(undefined,undefined,e.key==='-'?.8:1.25)
    else if(e.key==='Home')camera.reset()
    else return
    e.preventDefault();changed(true)
  }
  return {sync,show(){
    sheet.style.setProperty('--ratio',canvas.width/canvas.height)
    $('printDraft').hidden=true
    sheet.hidden=false
    sync()
  }}
}
