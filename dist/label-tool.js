import {Vector3} from './lib/three.module.min.js'
import {banners,colors,fonts,drawBanner,isColor,labelLimit,ink} from './banners.js'
import {$,toast} from './editor-dom.js'

export function labelOptions(){
  return `<div class="labelEditor">
    <label>Label text<input type="text" maxlength="48" id="labelText" placeholder="Enter a name" autocomplete="off"></label>
    <canvas width="440" height="98" id="labelPreview" aria-label="Banner preview"></canvas>
    <div class="bannerShapes" role="group" aria-label="Banner style">${banners.map(name=>`<button data-banner="${name}">${name}</button>`).join('')}</div>
    <label>Font<select id="labelFont">${Object.keys(fonts).map(f=>`<option>${f}</option>`).join('')}</select></label>
    <div class="colorTitle">Banner color<label>Custom<input type="color" id="customColor"></label></div>
    <div class="swatches" role="group" aria-label="Banner colors"></div>
    <div class="labelActions"><button id="addLabel">New label</button><button id="deleteLabel">Delete</button></div>
    <small id="labelHint"></small>
  </div>`
}
const storageKey='hexgrove.banner.colors'
function palette(map){
  let saved=[]
  try{
    const values=JSON.parse(localStorage.getItem(storageKey))
    if(Array.isArray(values))saved=values.filter(isColor)
  }catch{}
  return [...new Set([...colors,...saved,...(map.labels??[]).map(l=>l.color.toLowerCase())])]
}
export function labelTool(session,mode,view,store){
  const layer=$('labels'),ctx=layer.getContext('2d'),v=new Vector3()
  let selection=null,boxes=[],draft={text:'',color:colors[0],font:'Fraunces',banner:'Ribbon'}
  function project({x,z}){
    v.set(x,view.land.elevation(x,z),z).project(view.cam)
    if(v.z< -1||v.z>1)return
    return [(1+v.x)*view.W/2,(1-v.y)*view.H/2]
  }
  function draw(target=ctx,exporting=false){
    if(!exporting){
      if(!boxes.length&&!session.map.labels?.length)return
      const canvas=$('view')
      if(layer.width!==canvas.width||layer.height!==canvas.height){
        layer.width=canvas.width;layer.height=canvas.height
      }
      boxes=[]
      ctx.setTransform(layer.width/view.W,0,0,layer.height/view.H,0,0)
      ctx.clearRect(0,0,view.W,view.H)
    }
    const drag=session.drag?.labelDrag
    for(const l of session.map.labels??[]){
      const active=!exporting&&mode.tool==='Label'&&l===selection
      const at=project(!exporting&&drag?.item===l&&drag.to?drag.to:l)
      if(!at||at[0]<-165||at[0]>view.W+165||at[1]<-25||at[1]>view.H+25)continue
      const box=drawBanner(target,active&&draft.text.trim()?draft:l,...at,Math.min(310,view.W-12),active)
      if(!exporting)boxes.push({...box,item:l})
    }
  }
  function exportImage(canvas){
    if(!session.map.labels?.length)return canvas
    const image=document.createElement('canvas')
    image.width=canvas.width;image.height=canvas.height
    const pen=image.getContext('2d')
    pen.drawImage(canvas,0,0)
    pen.scale(image.width/view.W,image.height/view.H)
    draw(pen,true)
    return image
  }
  const pick=(x,y)=>boxes.findLast(b=>Math.abs(b.x-x)<=b.radius&&Math.abs(b.y-y)<=19)?.item
  function preview(){
    const pen=$('labelPreview').getContext('2d')
    pen.setTransform(2,0,0,2,0,0);pen.clearRect(0,0,220,49)
    drawBanner(pen,{...draft,text:draft.text.trim()||'Emerald Reach'},110,24,210)
    draw()
  }
  function refresh(){
    $('labelText').value=draft.text
    $('labelFont').value=draft.font
    $('customColor').value=draft.color
    for(const b of document.querySelectorAll('[data-banner]'))b.setAttribute('aria-pressed',b.dataset.banner===draft.banner)
    $('deleteLabel').disabled=!selection
    $('addLabel').disabled=!selection&&!draft.text
    $('labelHint').textContent=selection?'Drag to move. Choose New label to place another.':'Enter a name and click the map. Select a banner to edit it.'
    const strip=document.querySelector('.swatches')
    strip.replaceChildren()
    const list=palette(session.map)
    if(!list.includes(draft.color))list.push(draft.color)
    for(const c of list){
      const b=document.createElement('button')
      b.style.background=c;b.style.color=ink(c);b.title=c
      b.setAttribute('aria-label',c);b.setAttribute('aria-pressed',c===draft.color)
      b.textContent=c===draft.color?'✓':''
      b.onclick=()=>change({color:c})
      strip.append(b)
    }
    preview()
  }
  function choose(item){
    selection=item??null
    draft=item?{text:item.text,color:item.color.toLowerCase(),font:item.font,banner:item.banner}:{...draft,text:''}
    refresh()
  }
  function change(patch){
    Object.assign(draft,patch)
    if(selection){
      draft.text=draft.text.trim()||selection.text
      const before=store.snapshot()
      Object.assign(selection,draft)
      store.commit(before)
    }
    // A text blur can occur between mousedown and click on a swatch.
    // Leave the color buttons in place until that click has fired.
    if('text' in patch){
      $('labelText').value=draft.text
      preview()
    }else refresh()
  }
  function bind(){
    if(mode.tool!=='Label'){if(selection){selection=null;draft.text='';draw()}return}
    if(selection&&!session.map.labels?.includes(selection))choose(null)
    const name=$('labelText')
    name.oninput=()=>{draft.text=name.value;$('addLabel').disabled=!selection&&!draft.text;preview()}
    name.onchange=()=>change({text:name.value.trim()})
    name.onkeydown=e=>{if(e.key==='Enter')name.blur()}
    $('labelFont').onchange=e=>change({font:e.target.value})
    for(const b of document.querySelectorAll('[data-banner]'))b.onclick=()=>change({banner:b.dataset.banner})
    $('customColor').onchange=e=>{
      const color=e.target.value.toLowerCase()
      try{
        localStorage.setItem(storageKey,JSON.stringify([...new Set([...palette(session.map),color])].filter(c=>!colors.includes(c))))
      }catch{toast('Unable to save the custom palette in this browser.')}
      change({color})
    }
    $('addLabel').onclick=()=>{choose(null);name.focus()}
    $('deleteLabel').onclick=()=>{
      if(!selection)return
      const before=store.snapshot()
      session.map.labels=session.map.labels.filter(l=>l!==selection)
      if(!session.map.labels.length)delete session.map.labels
      store.commit(before);choose(null)
    }
    refresh()
  }
  function begin(x,y){
    const item=pick(x,y),at=item&&project(item)
    if(item)choose(item)
    session.drag.labelDrag={item,dx:at?at[0]-x:0,dy:at?at[1]-y:0}
    $('view').style.cursor=item?'grabbing':'crosshair'
  }
  function move(x,y){
    const drag=session.drag.labelDrag
    const p=view.hit(x+drag.dx,y+drag.dy)
    drag.to=p&&p.every(v=>Math.abs(v)<=30)?{x:p[0],z:p[1]}:null
    if(drag.item)draw()
  }
  function finish(cancel){
    const {labelDrag:{item,to},before,moved}=session.drag
    session.drag=null
    if(!cancel&&(!item||moved)){
      if(!to)toast('Choose a point inside the map.')
      else if(item){Object.assign(item,to);store.commit(before)}
      else if(selection)choose(null)
      else if(!draft.text.trim()){$('labelText').focus();toast('Enter a label name first.')}
      else if(session.map.labels?.length>=labelLimit)toast('Label limit reached.')
      else{
        const label={...to,...draft,text:draft.text.trim()}
        ;(session.map.labels??=[]).push(label)
        store.commit(before);choose(label)
      }
    }
    $('view').style.cursor='crosshair'
    draw()
  }
  return {draw,bind,pick,begin,move,finish,exportImage}
}
