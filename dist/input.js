import {drawingLine} from './terrain-lines.js'
import {distance} from './landmarks.js'
import {$,toast} from './editor-dom.js'
import {tools} from './tool-state.js'

export function bindInput(session,mode,view,overlay,store,canvas,select,menus,{stroke,finish}){
  let space=false,touches=new Map(),gesture
  const xy=e=>[e.clientX,e.clientY-canvas.getBoundingClientRect().top]
  function pinch(){
    const [a,b]=touches.values()
    return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,d:distance(a,b),a:Math.atan2(b[1]-a[1],b[0]-a[0])}
  }
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.onpointerdown=e=>{
    if(!$('files').hidden||!$('exports').hidden)return
    document.activeElement.blur()
    canvas.setPointerCapture(e.pointerId)
    let [x,y]=xy(e)
    if(e.pointerType==='touch'){
      touches.set(e.pointerId,[x,y])
      if(touches.size>1){finish(true);gesture=pinch();return}
    }
    // A visible sign takes precedence over a brush stroke beneath it.
    // Modified clicks and secondary buttons still control the camera.
    if(!session.drag&&e.button===0&&!e.altKey&&!e.shiftKey&&!space&&
      mode.tool!=='Label'&&session.labels?.pick(x,y))select('Label')
    const action=e.button===2||e.altKey?'orbit':space||e.button===1||e.shiftKey?'pan':mode.tool==='Move'?(e.pointerType==='touch'?'orbit':'pan'):'edit'
    if(session.drag?.waiting?.at(-1)?.up){
      session.drag.waiting.push({e,x,y,action,moves:[]})
      session.drag.id=e.pointerId
      return
    }
    if(session.drag)return
    const paints=mode.groundBrush()
    // Paint can pick against the visible mesh immediately. Other tools
    // need the latest paths and parcels. Retain their samples until the
    // worker commits, instead of repeating the entire job on pointerdown.
    if(action==='edit'&&!paints&&view.land.pending){
      return defer([{e,x,y,action,moves:[]}])
    }
    begin(e,x,y,action)
  }
  function defer(waiting){
    const drag=session.drag={id:waiting.at(-1).e.pointerId,waiting,resume}
    function resume(){
      if(session.drag!==drag)return
      session.drag=null
      while(waiting.length){
        if(view.land.pending)return defer(waiting)
        const {e,x,y,action,moves,up}=waiting.shift()
        begin(e,x,y,action)
        for(const sample of moves)move(sample,...xy(sample))
        if(up)release(up)
      }
    }
  }
  function begin(e,x,y,action){
    session.drag={x,y,down:[x,y],id:e.pointerId,mode:action}
    if(action==='edit'){
      overlay.clear()
      session.drag.before=store.snapshot()
      if(mode.tool==='Label'){session.labels.begin(x,y);return}
      if(mode.moving()){
        session.drag.marker=overlay.pickMarker([x,y])
        if(!session.drag.marker){session.drag.mode='pan';delete session.drag.before}
        canvas.style.cursor='grabbing';overlay.markers([x,y]);return
      }
      // Keep the pointer-down sample even when the hit is a valid plot.
      // A drag can take over until release without undoing a first stamp.
      if(mode.regionMode()||mode.towns()){
        session.drag.samples=[[x,y]]
        if(mode.regionMode())overlay.drawRegion()
        else overlay.hover(x,y)
        return
      }
      if(e.pointerType==='touch'&&(mode.tool==='Places'||mode.tool==='River'&&mode.spring||mode.tool==='Terrain'&&!drawingLine(mode))){
        session.drag.positioning=true
        overlay.hover(x,y)
        return
      }
      // Sample against a stable surface for the whole stroke. A raised mountain
      // must not intercept the next pick while the pointer crosses its ridge.
      if(mode.groundBrush())session.drag.surface=view.land.snapshot()
      const point=view.hit(x,y)
      if(!point)toast('Outside the map. Pan or reset the view.')
      else{stroke(point);overlay.cursor(point)}
    }else{canvas.style.cursor='grabbing';overlay.clear()}
  }
  canvas.onpointermove=e=>{
    const [x,y]=xy(e)
    if(touches.has(e.pointerId))touches.set(e.pointerId,[x,y])
    if(touches.size>1){
      const now=pinch()
      view.pinchView(now,gesture)
      gesture=now;return
    }
    if(!session.drag){
      if(mode.moving()||e.pointerType!=='touch')overlay.scheduleHover(x,y)
      return
    }
    if(session.drag.id!==e.pointerId)return
    const waiting=session.drag.waiting?.at(-1)
    if(waiting){
      if(!waiting.up)waiting.moves.push(e)
      return
    }
    move(e,x,y)
  }
  function move(e,x,y){
    if(distance(session.drag.down,[x,y])>5)session.drag.moved=true
    if(session.drag.labelDrag){session.labels.move(x,y);return}
    if(session.drag.mode==='edit'&&mode.tool==='Places'&&session.drag.samples){
      if(session.drag.moved)session.drag.autoRegion=true
      for(const sample of e.getCoalescedEvents?.()??[])overlay.tracePointer(...xy(sample))
      overlay.tracePointer(x,y)
      if(mode.regionMode()){overlay.clear();overlay.drawRegion()}
      return
    }
    if(session.drag.positioning){
      if((mode.tool!=='Terrain'&&!mode.farming())||!session.drag.moved){overlay.hover(x,y);return}
      session.drag.positioning=false
      if(mode.tool==='Terrain')session.drag.surface=view.land.snapshot()
      stroke(view.hit(...session.drag.down))
    }
    if(session.drag.marker){overlay.markers([x,y],view.hit(x,y));return}
    if(session.drag.mode==='edit'){
      // Browsers may batch several pen or touch samples into one move.
      if((mode.tool==='Road'&&!mode.routing||mode.farming()||drawingLine(mode))&&e.getCoalescedEvents){
        for(const event of e.getCoalescedEvents())stroke(view.hit(...xy(event)))
      }
      const point=view.hit(x,y)
      stroke(point);overlay.cursor(point)
    }
    else if(session.drag.mode==='orbit')view.rotate(x-session.drag.x,y-session.drag.y)
    else view.pan(x-session.drag.x,y-session.drag.y)
    session.drag.x=x;session.drag.y=y
  }
  canvas.onpointerup=e=>{
    touches.delete(e.pointerId)
    if(session.drag?.id!==e.pointerId)return
    if(session.drag.waiting){
      session.drag.waiting.at(-1).up=e
      return
    }
    release(e)
  }
  function release(e){
    if(session.drag.labelDrag){
      move(e,...xy(e))
      finish()
      return
    }
    if(session.drag.mode==='edit'&&mode.tool==='Places'&&session.drag.samples){
      const end=xy(e)
      if(distance(session.drag.down,end)>5)session.drag.autoRegion=true
      overlay.tracePointer(...end)
      if(!mode.regionMode())stroke(view.hit(...session.drag.down))
      finish()
      return
    }
    if(mode.farming()&&session.drag.mode==='edit'&&distance(session.drag.down,xy(e))>5){
      session.drag.moved=true
      if(session.drag.positioning){session.drag.positioning=false;stroke(view.hit(...session.drag.down))}
    }
    if(session.drag.positioning){
      const p=view.hit(...xy(e))
      if(!p){finish(true);return}
      if(mode.tool==='Terrain')session.drag.surface=view.land.snapshot()
      stroke(p)
    }
    if((mode.farming()||mode.segmentMode())&&session.drag.mode==='edit'&&session.drag.moved&&!session.drag.positioning)stroke(view.hit(...xy(e)))
    if(session.drag.mode==='edit'&&drawingLine(mode)){
      const p=view.hit(...xy(e))
      if(p)stroke(p)
    }
    if(session.drag.marker)session.drag.destination=view.hit(...xy(e))
    if(session.drag.path?.type==='River'&&!mode.spring){
      const p=view.hit(...xy(e))
      if(p&&distance(p,session.drag.last)>.01)(session.drag.riverGuide??session.drag.path.points).push(p)
    }
    if(session.drag.start){
      const p=view.hit(...xy(e))
      if(!p){finish(true);return}
      session.drag.last=p
    }
    finish()
  }
  canvas.onpointercancel=e=>{touches.delete(e.pointerId);if(session.drag?.id===e.pointerId)finish(true)}
  canvas.onpointerleave=overlay.clear
  canvas.onwheel=e=>{e.preventDefault();if(!session.drag)view.wheel(...xy(e),e.deltaY)}
  canvas.onlostpointercapture=e=>{if(session.drag?.id===e.pointerId&&!session.drag.waiting?.at(-1)?.up)finish(!!session.drag.labelDrag||!!session.drag.positioning||!!session.drag.samples&&mode.tool==='Places')}
  window.onblur=()=>{space=false;touches.clear();finish(!!session.drag?.labelDrag||!!session.drag?.marker||!!session.drag?.positioning||!!session.drag?.samples&&mode.tool==='Places');overlay.clear()}
  window.onkeyup=e=>{if(e.code==='Space')space=false}
  window.onkeydown=e=>{
    if($('dialog').open||e.target.matches('select,input:not([type=range])'))return
    if(e.key==='Escape'){finish(true);overlay.clear();menus();return}
    if(session.drag)return
    if(e.ctrlKey||e.metaKey){
      if(e.key.toLowerCase()==='s'){e.preventDefault();if(!e.repeat)$('browserMaps').click()}
      if(e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
      if(e.key.toLowerCase()==='y'){e.preventDefault();$('redo').click()}
      return
    }
    if(e.code==='Space'&&!e.target.matches('button:focus-visible')){space=true;e.preventDefault()}
    if(e.key==='g')$('grid').click()
    if(e.key==='f')view.reset()
    if(/^[1-7]$/.test(e.key))select(tools[e.key-1])
    if(e.target.type==='range')return
    if(e.key==='ArrowLeft')view.rotate(12,0)
    if(e.key==='ArrowRight')view.rotate(-12,0)
    if(e.key==='ArrowDown')view.rotate(0,-10)
    if(e.key==='ArrowUp')view.rotate(0,10)
  }
}
