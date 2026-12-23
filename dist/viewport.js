import {cloudLayer} from './cloud-layer.js'
import {skyClock} from './sky-clock.js'
import {graphics} from './graphics.js'
import {atmosphere} from './atmosphere.js'
import {loading} from './map-loading.js'
import {$} from './editor-dom.js'
import * as T from './lib/three.module.min.js'
import {terrain} from './terrain.js'
import {windLayer} from './windmills.js'
import {clamp,inGrid,hex,gridExtent} from './world.js'

export function viewport(session,canvas,overlay,pen,clear){
  if(!canvas.getContext('webgl2',{antialias:true,preserveDrawingBuffer:true})){
    loading.finish()
    $('notice').hidden=false
    $('notice').textContent='This editor requires WebGL 2. Enable hardware acceleration or use another browser.'
    throw new Error('WebGL 2 unavailable')
  }
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,.2,350)
  loading.advance(1)
  let progress
  const land=terrain(scene,{
    preview:()=>redraw(),
    terrainReady:()=>loading.advance(2),
    busy(value){
      clearTimeout(progress)
      canvas.setAttribute('aria-busy',String(value))
      if(value&&!loading.active)progress=setTimeout(()=>{$('generating').hidden=false},180)
      else $('generating').hidden=true
    },
    ready(){
      loading.advance(3)
      if(!session.drag)clear()
      redraw(true)
      if(session.drag?.resume)queueMicrotask(session.drag.resume)
    }
  })
  let W,H,zoom=1,yaw=0,pitch=53*Math.PI/180,dist=40,target=new T.Vector3(),queued=null
  const sky=skyClock(scene,renderer,session,land,()=>redraw())
  land.mesh.material.shadowSide=T.DoubleSide
  const mobile=matchMedia('(max-width:770px),(max-height:555px)')
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
  const wind=windLayer(renderer,scene,cam)
  const clouds=cloudLayer(scene,land)
  const air=atmosphere(scene,session,land,cam)
  land.atmosphereLandmarks=air.landmarks
  const gl=renderer.getContext()
  let windTimer,shoreTimer,frame,resumeAir
  const quality=graphics(renderer,canvas,$('notice'),()=>{
    frame=null
    sky.pause()
    stopAnimation()
    clearTimeout(shoreTimer)
    air.suspend()
    resumeAir=null
  },()=>redraw(true))
  // Do not queue animation behind an unfinished GPU frame. Camera,
  // painting and export renders always take priority and never wait.
  function stopAnimation(){
    clearTimeout(windTimer)
    if(frame)gl.deleteSync(frame)
    frame=null
  }
  function growShore(){
    if(document.hidden||!land.growing)return
    if(!session.drag&&land.advance(Date.now()))redraw(true)
    else shoreTimer=setTimeout(growShore,1200)
  }
  function render(){
    if(queued!==null)cancelAnimationFrame(queued)
    queued=null
    stopAnimation()
    clearTimeout(shoreTimer)
    // Resize can queue an empty frame before the worker returns.
    if(gl.isContextLost()||loading.active&&land.pending)return
    if(land.growing&&!document.hidden)shoreTimer=setTimeout(growShore,1200)
    land.uploadRoutes(renderer)
    sky.apply(performance.now())
    land.detail(cam,H)
    renderer.render(scene,cam)
    session.labels?.draw()
    const motion=land.motion
    air.suspend()
    resumeAir=null
    if(motion&&!document.hidden){
      const animate=!reducedMotion.matches,base=motion.visible(cam)
      const cloudy=clouds.prepare(session.map,cam,motion,performance.now()/1000,!animate)
      let captured=false
      function draw(restore){
        const time=animate?performance.now()/1000:0
        const arriving=clouds.update(time)
        const running=air.update(time)||arriving
        if(!captured&&(animate||sky.cycling||base&&session.map.atmosphere?.activity!==0&&!session.drag&&!land.pending)){wind.capture();captured=true}
        wind.draw(motion,time,restore)
        if((animate&&(base||running||clouds.rolling))||sky.cycling){
          frame=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
          // A settled bank changes only slightly over several seconds.
          const interval=base?quality.interval:running?air.interval:240
          const delay=Math.min(animate?interval:Infinity,sky.cycling?Math.max(40,sky.due-performance.now()):Infinity)
          windTimer=setTimeout(tick,delay)
        }
      }
      function tick(){
        if(queued!==null||motion!==land.motion||document.hidden||(!sky.cycling&&reducedMotion.matches))return stopAnimation()
        if(frame&&gl.clientWaitSync(frame,0,0)===gl.TIMEOUT_EXPIRED){
          windTimer=setTimeout(tick,16)
          return
        }
        stopAnimation()
        if(gl.isContextLost())return
        // Refresh the cached landscape only when the light moves. Keep
        // the existing activity survey, geometry and GPU fence in use.
        const now=performance.now()
        const relight=sky.cycling&&now>=sky.due&&!session.drag&&!land.pending&&sky.apply(now)
        if(relight){
          renderer.render(scene,cam)
          captured=false
        }
        draw(!relight)
      }
      if(base||cloudy||sky.cycling)draw(false)
      resumeAir=()=>air.prepare(H,mobile.matches,!animate,()=>{
        if(!frame&&queued===null&&motion===land.motion&&!gl.isContextLost())draw(captured)
      })
      if(!session.drag&&!land.pending)resumeAir()
    }
    if(loading.active&&!land.pending)loading.finish()
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){sky.pause();stopAnimation();air.suspend()}else redraw()
  })
  // A held brush or camera gesture can outlive the most recent render.
  canvas.addEventListener('pointerdown',()=>air.suspend())
  canvas.addEventListener('lostpointercapture',()=>{
    queueMicrotask(()=>{if(!session.drag&&!land.pending&&queued===null)resumeAir?.()})
  })
  reducedMotion.addEventListener('change',()=>redraw())
  // Reuse the normal WebGL buffer in tiles. A large PNG never requests
  // a matching multisampled GPU buffer or resizes the editor canvas.
  function printImage(out,shot,grid){
    const frame=shot.cam,tile=frame.clone()
    const ctx=out.getContext('2d'),w=out.width,h=out.height
    const dx=frame.view?.enabled?frame.view.offsetX*w/shot.W:0
    const dy=frame.view?.enabled?frame.view.offsetY*h/shot.H:0
    stopAnimation()
    const restoreOcean=land.printOcean(shot.corners,grid)
    try{
      land.uploadRoutes(renderer)
      land.detail(frame,h)
      air.print()
      clouds.prepare(session.map,frame,land.motion,0,false,true)
      tile.layers.enable(1)
      const tw=canvas.width,th=canvas.height
      if(!tw||!th||gl.isContextLost())throw Error('Renderer unavailable')
      for(let y=0;y<h;y+=th)for(let x=0;x<w;x+=tw){
        tile.setViewOffset(w,h,x+dx,y+dy,tw,th)
        renderer.render(scene,tile)
        ctx.drawImage(canvas,x,y)
      }
    }finally{
      restoreOcean()
      render()
    }
  }
  function redraw(shadows=false){
    // The completed worker result requests one shadow pass. Leave
    // navigation and interactive brush previews responsive in between.
    if(shadows&&land.pending)return
    if(shadows)sky.invalidate()
    if(queued===null)queued=requestAnimationFrame(()=>{queued=null;render()})
  }
  function camera(refresh=true){
    let narrow=mobile.matches
    const side=narrow?0:W>1140?200:165
    const availableH=Math.max(H-(narrow?155:110),H*.64)
    const [gx,gz]=gridExtent(session.map)
    const size=session.map?.gridSize?Math.max(2.35*gx*H/(W-side),2.32*gz*H/availableH):
      Math.max((W<600?30.8:34.3)*H/(W-side),18.7*H/availableH)
    dist=size/(2*Math.tan(cam.fov*Math.PI/360))/zoom
    cam.aspect=W/H
    cam.setViewOffset(W,H,-side/2,narrow?Math.min(55,H*.1):-14,W,H)
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(dist).add(target)
    cam.lookAt(target)
    cam.updateMatrixWorld()
    if(!refresh)return
    $('dial').style.transform='rotate('+yaw+'rad)'
    clear()
    redraw()
  }
  function reset(){
    zoom=1;yaw=0;pitch=53*Math.PI/180;target.set(0,0,0);camera()
  }
  function resize(){
    if(W===canvas.clientWidth&&H===canvas.clientHeight)return
    W=canvas.clientWidth;H=canvas.clientHeight
    quality.configure()
    renderer.setSize(W,H,false)
    const ratio=Math.min(devicePixelRatio,2)
    overlay.width=W*ratio;overlay.height=H*ratio
    pen.setTransform(ratio,0,0,ratio,0,0)
    camera()
  }
  function changeZoom(k){const next=clamp(zoom*k,.43,10);if(next!==zoom){zoom=next;camera()}}
  function pan(dx,dy){
    const u=2*dist*Math.tan(cam.fov*Math.PI/360)/H,c=Math.cos(yaw),s=Math.sin(yaw)
    dy/=Math.sin(pitch)
    target.x=clamp(target.x-u*(dx*c+dy*s),-28,28)
    target.z=clamp(target.z-u*(-dx*s+dy*c),-28,28)
    camera()
  }
  function rotate(dx,dy){
    yaw-=dx*.008;pitch=clamp(pitch+dy*.007,.35,1.565);camera()
  }
  const ray=new T.Raycaster()
  function hit(x,y){
    ray.setFromCamera(new T.Vector2(2*x/W-1,1-2*y/H),cam)
    const {origin:o,direction:d}=ray.ray
    if(d.y>=-.02)return
    const at=h=>[o.x+(h-o.y)*d.x/d.y,o.z+(h-o.y)*d.z/d.y]
    const sample=h=>{
      const [a,b]=at(h)
      return Math.max(Math.abs(a),Math.abs(b))<31.9?land.elevation(a,b,session.drag?.surface):0
    }
    let lo=Math.min(5,o.y),hi=lo,step=Math.max(.012,-d.y*.115)
    while(lo>0&&sample(lo)<lo){hi=lo;lo=Math.max(0,lo-step)}
    for(let i=0;i<9;i++){const mid=(lo+hi)/2;if(sample(mid)<mid)hi=mid;else lo=mid}
    const p=at(lo)
    if(inGrid(session.map,...hex(...p)))return p
  }

  function north(){yaw=0;camera()}
  function pinchView(now,last){
    yaw+=now.a-last.a
    const previous=zoom
    zoom=clamp(zoom*now.d/Math.max(last.d,1),.43,10)
    dist*=previous/zoom
    pan(now.x-last.x,now.y-last.y)
  }
  function wheel(x,y,delta){
    const next=clamp(zoom*Math.exp(-clamp(delta,-220,220)*.0016),.43,10)
    if(next===zoom)return
    const p=hit(x,y)
    zoom=next
    camera(false)
    const after=hit(x,y)
    if(p&&after){
      target.x=clamp(target.x+p[0]-after[0],-28,28)
      target.z=clamp(target.z+p[1]-after[1],-28,28)
      camera()
    }else {clear();redraw()}
  }
  return {sky,atmosphereHover:air.hover,loading,land,cam,printImage,redraw,render,reset,resize,changeZoom,pan,rotate,hit,mobile,north,pinchView,wheel,get W(){return W},get H(){return H}}
}
