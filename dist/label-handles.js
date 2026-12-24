// Screen-space controls stay the same size at every map zoom and banner size.
export const limits={minWidth:56,maxWidth:1240,minHeight:22,maxHeight:258}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))

export function handles(box,viewHeight){
  const {x,y,radius,above,below}=box
  const top=y-above,bottom=y+below,mid=(top+bottom)/2
  const controls=[]
  for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
    if(!dx&&!dy)continue
    const cursor=!dx?'ns-resize':!dy?'ew-resize':dx===dy?'nwse-resize':'nesw-resize'
    controls.push({x:x+dx*radius,y:dy<0?top:dy?bottom:mid,dx,dy,cursor})
  }
  const row=top>=38||bottom+38>viewHeight?top-23:bottom+23
  controls.push({x,y:row,cursor:'grab',move:true})
  return controls
}

export function handleAt(controls,x,y){
  let nearest,distance=Infinity
  for(const h of controls){
    const d=(x-h.x)**2+(y-h.y)**2
    if(d<distance&&d<=(h.move?15:12)**2){distance=d;nearest=h}
  }
  return nearest
}

export function drawHandles(ctx,controls){
  ctx.save()
  ctx.lineWidth=1.6
  for(const h of controls){
    ctx.beginPath()
    if(h.move)ctx.arc(h.x,h.y,11,0,Math.PI*2)
    else ctx.roundRect(h.x-4.5,h.y-4.5,9,9,2)
    ctx.fillStyle=h.move?'#142335':'#ffcf91'
    ctx.strokeStyle=h.move?'#ffbf72':'#142335'
    ctx.fill();ctx.stroke()
    if(h.move){
      ctx.fillStyle='#fff'
      for(const i of [-1,0,1])for(const j of [-1,1]){
        ctx.beginPath();ctx.arc(h.x+4.5*i,h.y+2.5*j,1.25,0,Math.PI*2);ctx.fill()
      }
    }
  }
  ctx.restore()
}

// Keep the geographic anchor fixed. Project corner motion onto its diagonal
// so even a horizontal drag preserves the current (possibly custom) ratio.
export function resizeBanner(box,{dx,dy},deltaX,deltaY){
  const {span:w,height:h}=box
  const {minWidth,maxWidth,minHeight,maxHeight}=limits
  const a=dx*w/2,b=dy<0?3-box.above:dy?box.below-3:0
  const scale=1+(a*deltaX+b*deltaY)/(a*a+b*b)
  if(!dx)return {width:w,height:clamp(h*scale,minHeight,maxHeight)}
  if(!dy)return {width:clamp(w*scale,minWidth,maxWidth),height:h}
  const k=clamp(scale,Math.max(minWidth/w,minHeight/h),Math.min(maxWidth/w,maxHeight/h))
  return {width:clamp(w*k,minWidth,maxWidth),height:clamp(h*k,minHeight,maxHeight)}
}
