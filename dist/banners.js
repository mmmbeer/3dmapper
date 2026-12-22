export const fonts={
  Fraunces:'600 17px Fraunces, Georgia, serif',
  Inter:'600 15px Inter, sans-serif',
  Georgia:'bold 16px Georgia, serif',
  'Times Italic':'italic bold 18px "Times New Roman", serif',
  Trebuchet:'bold 16px "Trebuchet MS", sans-serif',
  Courier:'bold 16px "Courier New", monospace',
  Palatino:'17px "Palatino Linotype", Palatino, serif'
}
export const banners=['Ribbon','Plaque','Pennant','Scroll']
export const colors=['#20354d','#186454','#4a6d37','#7c3843','#674279','#265d9a',
  '#198d96','#dd8153','#f6c261','#efe3bf','#f3f6fa','#232228']
export const isColor=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)
export const labelLimit=500
export function validLabel(l){
  return !!l&&Object.keys(l).length===6&&[l.x,l.z].every(v=>Number.isFinite(v)&&Math.abs(v)<=30)&&
    typeof l.text==='string'&&l.text.trim().length>0&&l.text.length<=48&&!/[\r\n]/.test(l.text)&&
    typeof l.font==='string'&&Object.hasOwn(fonts,l.font)&&banners.includes(l.banner)&&isColor(l.color)
}
export function ink(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(x=>{
    const s=parseInt(x,16)/255
    return s<=.04045?s/12.92:((s+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b>.179?'#080f18':'#ffffff'
}

// Draw the same artwork in the picker, viewport and exported image.
// Text is always rendered as plain canvas text, including imported names.
export function drawBanner(ctx,label,x,y,maxWidth=310,selected=false){
  ctx.save()
  ctx.translate(x,y)
  ctx.font=fonts[label.font]
  const {text,color,banner}=label,fg=ink(color)
  const width=Math.min(ctx.measureText(text).width,maxWidth-54)
  const w=Math.max(24,width/2+13)
  const ribbon=banner==='Ribbon',scroll=banner==='Scroll'
  const extent=w+(ribbon?14:scroll?5:0)
  function path(points,fill,stroke){
    ctx.beginPath()
    for(const p of points)ctx.lineTo(...p)
    ctx.closePath()
    ctx.fillStyle=fill;ctx.fill()
    if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}
  }
  ctx.lineWidth=1.2
  ctx.lineJoin='round'
  const edge='#111924bb'
  ctx.shadowColor='#07151eb0';ctx.shadowBlur=5;ctx.shadowOffsetY=2
  if(ribbon){
    for(const side of [-1,1]){
      ctx.save();ctx.scale(side,1)
      const tail=[[w-10,-8],[w+14,-8],[w+7,5],[w+14,18],[w-10,18]]
      path(tail,color,edge);path(tail,'#0003')
      path([[w-10,18],[w-10,13],[w,13]],'#0007')
      ctx.restore()
    }
  }
  const polygon=banner==='Plaque'?
    [[-w+6,-15],[w-6,-15],[w,-9],[w,9],[w-6,15],[-w+6,15],[-w,9],[-w,-9]]:
    banner==='Pennant'?[[-w,-14],[w,-14],[w-8,0],[w,14],[-w,14],[-w+8,0]]:
    [[-w,-14],[w,-14],[w,14],[-w,14]]
  path(polygon,color,edge)
  ctx.shadowColor='transparent'
  ctx.strokeStyle=fg+'75';ctx.lineWidth=1
  if(banner==='Plaque'){
    ctx.save();ctx.scale((w-3)/w,.8);path(polygon,'transparent',fg+'91');ctx.restore()
  }else for(const side of [-1,1]){
    ctx.beginPath();ctx.moveTo(-w+5,side*11);ctx.lineTo(w-5,side*11);ctx.stroke()
    if(scroll){
      const left=side*w-4
      ctx.fillStyle=color
      ctx.beginPath();ctx.roundRect(left,-17,8,34,3);ctx.fill();ctx.stroke()
      ctx.fillStyle='#0004';ctx.fillRect(left+4,-15,3,30)
      ctx.fillStyle='#fff6';ctx.fillRect(left+1,-15,2,30)
    }
  }
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=fg
  ctx.fillText(text,0,1,width)
  if(selected){
    ctx.strokeStyle='#ffbf72';ctx.lineWidth=2
    ctx.beginPath();ctx.roundRect(-extent-4,-21,2*extent+8,43,7);ctx.stroke()
  }
  ctx.restore()
  return {x,y,radius:extent+3}
}
