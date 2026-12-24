import {limits} from './label-handles.js'
export const fonts={
  Fraunces:'600 17px Fraunces, Georgia, serif',
  Inter:'600 15px Inter, sans-serif',
  Georgia:'bold 16px Georgia, serif',
  'Times Italic':'italic bold 18px "Times New Roman", serif',
  Trebuchet:'bold 16px "Trebuchet MS", sans-serif',
  Courier:'bold 16px "Courier New", monospace',
  Palatino:'17px "Palatino Linotype", Palatino, serif'
}
export const colors=['#20354d','#186454','#4a6d37','#7c3843','#674279','#265d9a',
  '#198d96','#dd8153','#f6c261','#efe3bf','#f3f6fa','#232228']
export const isColor=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)
export const labelLimit=500
export function validLabel(l){
  if(!l)return false
  const {minWidth,maxWidth,minHeight,maxHeight}=limits
  const sized=Object.hasOwn(l,'width')||Object.hasOwn(l,'height')
  if(sized&&!(Number.isFinite(l.width)&&l.width>=minWidth&&l.width<=maxWidth&&
    Number.isFinite(l.height)&&l.height>=minHeight&&l.height<=maxHeight))return false
  return Object.keys(l).length===(sized?8:6)&&[l.x,l.z].every(v=>Number.isFinite(v)&&Math.abs(v)<=30)&&
    typeof l.text==='string'&&l.text.trim().length>0&&l.text.length<=48&&!/[\r\n]/.test(l.text)&&
    typeof l.font==='string'&&Object.hasOwn(fonts,l.font)&&banners.includes(styleOf(l.banner))&&isColor(l.color)
}
export function ink(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(x=>{
    const s=parseInt(x,16)/255
    return s<=.04045?s/12.92:((s+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b>.179?'#080f18':'#ffffff'
}

// The sheet is drawn at 3x. Scale the flat center only, keeping each fold
// at its designed aspect ratio. Values are the cap width and the heights
// above and below the center of the text, in CSS pixels.
const styles={
  Crown:[35,17,26],
  Atlas:[22,21,21],
  Imperial:[35,18,18],
  Grove:[35,20,21],
  Baroque:[35,17,26],
  Harvest:[21,17,17]
}
export const banners=Object.keys(styles)
const legacy={Ribbon:'Crown',Plaque:'Harvest',Pennant:'Baroque',Scroll:'Atlas',
  Hanging:'Grove',Standard:'Imperial','Left arrow':'Atlas','Right arrow':'Atlas'}
export const styleOf=name=>typeof name==='string'&&Object.hasOwn(legacy,name)?legacy[name]:name

const sheet=typeof document!=='undefined'&&typeof Image!=='undefined'?new Image():null
let ready=false
async function loadArt(){
  if(!sheet)return
  sheet.src=new URL('./banner-art.png?v=67',import.meta.url).href
  try{
    await sheet.decode()
    ready=true
  }catch(error){console.warn('Banner artwork unavailable',error)}
}
export const artReady=loadArt()
const cache=new Map()
const page=648,row=222
function sprite(style,color,width){
  if(!ready)return
  const key=style+color+width
  if(cache.has(key))return cache.get(key)
  const [cap]=styles[style],slice=cap*3,edge=cap*2
  const canvas=document.createElement('canvas')
  canvas.width=width*2;canvas.height=148
  const ctx=canvas.getContext('2d')
  ctx.imageSmoothingQuality='high'
  function strip(index){
    const y=index*row,w=canvas.width
    ctx.drawImage(sheet,0,y,slice,row,0,0,edge,148)
    ctx.drawImage(sheet,slice,y,page-2*slice,row,edge,0,w-2*edge,148)
    ctx.drawImage(sheet,page-slice,y,slice,row,w-edge,0,edge,148)
  }
  // Dye the full silhouette, including the ends. The second pass adds only
  // neutral light and shade, clipped to the same antialiased outer edge.
  const index=banners.indexOf(style)
  strip(index+banners.length)
  ctx.globalCompositeOperation='source-in'
  ctx.fillStyle=color;ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.globalCompositeOperation='source-atop'
  strip(index)
  if(cache.size>=96)cache.delete(cache.keys().next().value)
  cache.set(key,canvas)
  return canvas
}

// Measure at the typeface's original size, then scale both text axes equally.
// Even long names and italic overhangs stay clear of the decorative ends.
function layout(ctx,label,maxWidth,editing){
  const {text,font}=label,style=styleOf(label.banner)
  const [cap,above,below]=styles[style]
  ctx.font=fonts[font]
  ctx.textAlign='center';ctx.textBaseline='middle'
  const m=ctx.measureText(text||'Type here')
  const extent=Math.max(m.width,2*(m.actualBoundingBoxLeft??0),2*(m.actualBoundingBoxRight??0),1)
  const tall=Math.max(1,(m.actualBoundingBoxAscent??0)-1,(m.actualBoundingBoxDescent??0)+1)
  const natural=Math.max(1,Math.min(Math.max(editing&&!text?96:50,Math.ceil(m.width)+8),maxWidth-cap*2))
  const span=label.width??(natural+2*cap),height=label.height??(above+below)
  const sy=height/(above+below)
  // Assemble the entire tinted banner before applying its shadow. Extend
  // the center strip for wide signs, bounding the cached bitmap size.
  const artWidth=Math.max(natural+2*cap,Math.min(620,Math.round(span/sy)))
  const sx=span/artWidth,width=span-2*cap*sx
  const fit=Math.min(sy,sy*12/tall,(width-4*sx)/extent)
  return {style,artWidth,natural,span,height,above:above*sy,below:below*sy,sy,width,fit,extent,tall}
}

// Illustrated exports substitute their own lettering for the banner. Apply
// the same relative change in type size while keeping that style's default.
export function letteringScale(ctx,label){
  if(!label.width)return 1
  ctx.save()
  const {fit,natural,extent,tall}=layout(ctx,label,310,false)
  ctx.restore()
  return fit/Math.min(1,12/tall,(natural-4)/extent)
}

export function drawBanner(ctx,label,x,y,maxWidth=310,selected=false,editing=false){
  const {text,color,font}=label
  ctx.save()
  ctx.translate(x,y)
  const {style,artWidth,span,height,above,below,sy,width,fit}=layout(ctx,label,maxWidth,editing)
  const image=sprite(style,color,artWidth)
  ctx.imageSmoothingQuality='high'
  ctx.shadowColor='#031018a8';ctx.shadowBlur=4;ctx.shadowOffsetY=2
  if(image)ctx.drawImage(image,-span/2,-30*sy,span,74*sy)
  ctx.shadowColor='transparent'
  if(!editing){
    ctx.save()
    ctx.scale(fit,fit)
    ctx.fillStyle=ink(color)
    if(!image){
      ctx.strokeStyle=ctx.fillStyle==='#ffffff'?'#142335':'#fff5d6'
      ctx.lineWidth=3;ctx.strokeText(text,0,1)
    }
    ctx.fillText(text,0,1)
    ctx.restore()
  }
  if(selected){
    ctx.strokeStyle='#ffbf72';ctx.lineWidth=1.5
    ctx.beginPath();ctx.roundRect(-span/2-3,-above-3,span+6,height+6,4);ctx.stroke()
  }
  ctx.restore()
  const inputFont=editing&&fonts[font].replace(/(\d+)px/,(_,px)=>px*fit+'px')
  return {x,y,radius:span/2+3,width,span,height,above:above+3,below:below+3,inputFont,fit}
}
