// Cache the two expensive paint passes at proof resolution only. Keep
// the grid between them and render text, the frame and grain on top.
const foreground=['paper','ink','road','bridge','wall','roof','accent','river','lava']
const other=new Set(['label','grid','road','bridge','wall','roof'])
export function proofLayers(){
  const layers={}
  function draw(c,m,plan,p,{clouds,frame},name,paint){
    const {width,height}=c.canvas
    // A larger download paints terrain directly at the requested size.
    // Reuse the foreground surface as scratch space, never scale a preview.
    if(Math.max(width,height)>1600&&name==='terrain'){
      clear()
      paint(c)
      return
    }
    const colors=name==='terrain'?
      [clouds,clouds&&frame,...Object.keys(p).filter(k=>!other.has(k)).map(k=>p[k])]:
      foreground.map(k=>p[k])
    // Illuminated towers use the sand pigment for their domes.
    if(name==='foreground'&&plan.style==='illuminated')colors.push(p.sand)
    const key=colors.join('|')
    const layer=layers[name]??={canvas:document.createElement('canvas')}
    const image=layer.canvas
    if(layer.plan!==plan||layer.key!==key||image.width!==width||image.height!==height){
      layer.plan=null
      if(image.width!==width)image.width=width
      if(image.height!==height)image.height=height
      const ctx=image.getContext('2d')
      ctx.save()
      try{
        ctx.clearRect(0,0,width,height)
        ctx.setTransform(width/m.width,0,0,height/m.height,0,0)
        ctx.lineJoin=ctx.lineCap='round'
        paint(ctx)
      }finally{ctx.restore()}
      layer.plan=plan
      layer.key=key
    }
    c.save()
    c.setTransform(1,0,0,1,0,0)
    c.drawImage(image,0,0)
    c.restore()
    if(Math.max(width,height)>1600)clear()
  }
  function clear(){
    for(const layer of Object.values(layers)){
      layer.canvas.width=layer.canvas.height=1
      layer.plan=null
    }
  }
  return {draw,clear}
}
