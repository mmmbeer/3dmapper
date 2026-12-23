// Software rasterizers can lose the context on the first shadow pass.
// Limit the interactive buffer only. PNG exports use the same tiled camera.
export function graphics(renderer,canvas,notice,suspend,redraw){
  const gl=renderer.getContext()
  const debug=gl.getExtension('WEBGL_debug_renderer_info')
  const software=debug&&/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  const message='Graphics paused. Restoring the map…'
  let recovering=false
  function configure(){
    const light=software||recovering
    renderer.shadowMap.enabled=!light
    renderer.shadowMap.autoUpdate=false
    const pixels=canvas.clientWidth*canvas.clientHeight
    const cap=recovering?450000:780000
    renderer.setPixelRatio(Math.min(devicePixelRatio,light?Math.min(1,Math.sqrt(cap/Math.max(1,pixels))):2))
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    suspend()
    notice.textContent=message
    notice.hidden=false
  })
  // Three restores its internal buffers first. Draw the retained scene
  // again, even when the user hasn't moved the pointer since the loss.
  canvas.addEventListener('webglcontextrestored',()=>{
    recovering=true
    configure()
    if(notice.textContent===message)notice.hidden=true
    redraw()
  })
  return {configure,get interval(){return software||recovering?84:42}}
}
