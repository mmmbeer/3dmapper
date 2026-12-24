import {handles,handleAt,drawHandles,resizeBanner} from './label-handles.js'
import {Vector3} from './lib/three.module.min.js'
import {banners,artReady,styleOf,colors,fonts,drawBanner,isColor,labelLimit,ink} from './banners.js'
import {$,toast} from './editor-dom.js'

export function labelOptions(){
  return `<div class="labelEditor">
    <canvas width="440" height="148" id="labelPreview" aria-label="Banner preview"></canvas>
    <div class="bannerShapes" role="group" aria-label="Banner style">${banners.map(name=>`<button data-banner="${name}" title="${name}" aria-label="${name}"><canvas width="360" height="160" aria-hidden="true"></canvas></button>`).join('')}</div>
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
  const name=$('labelText'),remove=$('removeMapLabel'),toggle=$('toggleLabels')
  // Visibility is a view setting. Never change the map or history for it.
  function visibility(visible){
    if(session.drag)return
    end(true)
    layer.hidden=!visible
    toggle.title=visible?'Hide labels':'Show labels'
    toggle.setAttribute('aria-label',toggle.title)
    selection=null;draft.text='';boxes=[];controls=[];selectedBox=null;dirty=true
    remove.hidden=true
    if(mode.tool==='Label')refresh()
    else draw()
  }
  toggle.onclick=()=>visibility(layer.hidden)
  // Keep a pointer press on the same target even if the inline editor
  // would shrink back to the width of a short name on blur.
  remove.onpointerdown=e=>e.preventDefault()
  remove.onclick=deleteSelected
  function deleteSelected(){
    if(!selection&&!editing)return
    const item=selection
    editing=null
    name.hidden=true
    if(item&&session.map.labels?.includes(item)){
      const before=store.snapshot()
      session.map.labels=session.map.labels.filter(l=>l!==item)
      if(!session.map.labels.length)delete session.map.labels
      view.redraw()
      store.commit(before)
    }
    choose(null)
  }
  function positionRemove({x,y,radius,above,below},row){
    const top=y-above
    if(x+radius<0||x-radius>view.W||top>view.H||y+below<0)return
    const right=x+radius>view.W-14&&x-radius>=14?x-radius:x+radius
    remove.style.left=Math.max(14,Math.min(view.W-14,right))+'px'
    remove.style.top=Math.max(14,Math.min(view.H-14,row??top-4))+'px'
    remove.title=selection?'Remove label':'Cancel new label'
    remove.setAttribute('aria-label',remove.title)
    remove.hidden=false
  }
  let editing=null
  let selection=null,boxes=[],draft={text:'',color:'#efe3bf',font:'Fraunces',banner:banners[0]}
  function project({x,z}){
    v.set(x,view.land.elevation(x,z),z).project(view.cam)
    if(v.z< -1||v.z>1)return
    return [(1+v.x)*view.W/2,(1-v.y)*view.H/2]
  }
  let dirty=false,controls=[],selectedBox
  function showControls(box){
    selectedBox=box
    controls=handles(box,view.H)
    drawHandles(ctx,controls)
    if(!session.drag?.labelDrag)positionRemove(box,controls.at(-1).y)
  }
  function draw(target=ctx,exporting=false){
    if(layer.hidden&&!exporting)return
    if(!exporting){
      remove.hidden=true
      controls=[];selectedBox=null
      if(!boxes.length&&!session.map.labels?.length&&!editing&&!dirty)return
      dirty=!!editing
      const canvas=$('view')
      if(layer.width!==canvas.width||layer.height!==canvas.height){
        layer.width=canvas.width;layer.height=canvas.height
      }
      boxes=[]
      ctx.setTransform(layer.width/view.W,0,0,layer.height/view.H,0,0)
      ctx.clearRect(0,0,view.W,view.H)
    }
    const drag=session.drag?.labelDrag
    const labels=session.map.labels??[]
    const selected=!exporting&&mode.tool==='Label'&&selection
    // Paint the selected sign last so another sign cannot cover its grips.
    for(const l of selected?[...labels.filter(l=>l!==selected),selected]:labels){
      if(!exporting&&editing&&l===selection)continue
      const active=l===selected
      const at=project(!exporting&&drag?.item===l&&drag.to?drag.to:l)
      const label=active?{...l,color:draft.color,...drag?.size}:l
      const marginX=(label.width??310)/2+16,marginY=(label.height??43)+36
      if(!at||at[0]<-marginX||at[0]>view.W+marginX||at[1]<-marginY||at[1]>view.H+marginY)continue
      const box=drawBanner(target,label,...at,Math.min(310,view.W-12),active)
      if(active)showControls(box)
      if(!exporting)boxes.push({...box,item:l})
    }
    if(editing&&!exporting){
      const at=project(editing)
      if(!at){name.style.visibility='hidden';return}
      name.style.visibility='visible'
      const [x,y]=at
      const box=drawBanner(ctx,{...selection,...draft},x,y,Math.min(310,view.W-12),true,true)
      if(selection)showControls(box)
      else positionRemove(box)
      Object.assign(name.style,{left:x+'px',top:y+'px',width:box.width+'px',
        color:ink(draft.color),font:box.inputFont,height:26*box.fit+'px'})
    }
  }
  function exportImage(canvas,include=!layer.hidden){
    if(!include||!session.map.labels?.length)return canvas
    const image=document.createElement('canvas')
    image.width=canvas.width;image.height=canvas.height
    const pen=image.getContext('2d')
    pen.drawImage(canvas,0,0)
    pen.scale(image.width/view.W,image.height/view.H)
    draw(pen,true)
    return image
  }
  const pick=(x,y)=>handleAt(controls,x,y)?selection:boxes.findLast(b=>Math.abs(b.x-x)<=b.radius&&y>=b.y-b.above&&y<=b.y+b.below)?.item
  const cursor=(x,y)=>handleAt(controls,x,y)?.cursor??(pick(x,y)?'grab':null)
  function preview(){
    const pen=$('labelPreview').getContext('2d')
    pen.setTransform(2,0,0,2,0,0);pen.clearRect(0,0,220,74)
    drawBanner(pen,{...draft,text:draft.text.trim()||'Emerald Reach'},110,37,208)
    draw()
  }
  function thumbnails(){
    for(const b of document.querySelectorAll('[data-banner]')){
      const pen=b.querySelector('canvas').getContext('2d')
      pen.setTransform(2,0,0,2,0,0);pen.clearRect(0,0,180,80)
      const banner=b.dataset.banner
      drawBanner(pen,{...draft,text:banner,font:'Fraunces',banner},90,40,174)
    }
  }
  if(typeof document.fonts!=='undefined')Promise.all([artReady,document.fonts.ready]).then(()=>{
    if(mode.tool==='Label'){thumbnails();preview()}
    else draw()
  })
  function refresh(){
    $('labelFont').value=draft.font
    $('customColor').value=draft.color
    for(const b of document.querySelectorAll('[data-banner]'))b.setAttribute('aria-pressed',b.dataset.banner===draft.banner)
    status()
    swatches()
    thumbnails()
    preview()
  }
  function status(){
    $('deleteLabel').disabled=!selection
    $('addLabel').disabled=!selection&&!editing
    $('labelHint').textContent=layer.hidden?'Use the eye beside Undo to show labels before editing.':editing?'Enter to save. Esc to cancel.':selection?
      'Drag a corner to scale, an edge to stretch or the grip to move. Click the text to edit.':
      'Choose a style, click the map and type.'
  }
  function swatches(){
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
  }
  function choose(item){
    selection=item??null
    draft=item?{text:item.text,color:item.color.toLowerCase(),font:item.font,banner:styleOf(item.banner)}:{...draft,text:''}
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
    refresh()
  }
  function start(at){
    editing=at
    name.value=draft.text
    name.hidden=false
    status()
    draw()
    name.focus({preventScroll:true})
    name.select()
  }
  function end(save){
    if(!editing)return
    const at=editing,text=name.value.trim()
    editing=null
    name.hidden=true
    if(save&&text&&(!selection||selection.text!==text)){
      const before=store.snapshot()
      if(selection)selection.text=text
      else{
        selection={...draft,x:at.x,z:at.z,text}
        session.map.labels=[...(session.map.labels??[]),selection]
        view.redraw()
      }
      store.commit(before)
    }
    draft.text=selection?.text??''
    // Preserve the swatch under the pointer when a click commits a name.
    if(mode.tool==='Label'){status();preview()}
    else draw()
  }
  function bind(){
    if(mode.tool!=='Label'){
      end(false)
      selection=null;draft.text='';draw()
      return
    }
    if(selection&&!session.map.labels?.includes(selection)){editing=null;name.hidden=true;choose(null)}
    name.oninput=()=>{draft.text=name.value;preview()}
    name.onblur=()=>end(true)
    name.onkeydown=e=>{
      if(e.isComposing||!['Escape','Enter'].includes(e.key))return
      e.preventDefault()
      e.stopPropagation()
      end(e.key==='Enter')
      name.blur()
    }
    $('labelFont').onchange=e=>change({font:e.target.value})
    for(const b of document.querySelectorAll('[data-banner]'))b.onclick=()=>change({banner:b.dataset.banner})
    // Preview native picker movements locally. Commit only the final choice.
    $('customColor').oninput=e=>{
      draft.color=e.target.value.toLowerCase()
      thumbnails();preview()
    }
    $('customColor').onchange=e=>{
      const color=e.target.value.toLowerCase()
      try{
        localStorage.setItem(storageKey,JSON.stringify([...new Set([...palette(session.map),color])].filter(c=>!colors.includes(c))))
      }catch{toast('Unable to save the custom palette in this browser.')}
      change({color})
    }
    $('addLabel').onclick=()=>choose(null)
    $('deleteLabel').onclick=deleteSelected
    refresh()
  }
  function begin(x,y){
    if(layer.hidden){
      session.drag=null
      toast('Use the eye beside Undo to show labels.')
      return
    }
    const handle=handleAt(controls,x,y),item=pick(x,y),at=item&&project(item)
    if(item&&item!==selection)choose(item)
    session.drag.labelDrag={item,handle,box:selectedBox,x,y,dx:at?at[0]-x:0,dy:at?at[1]-y:0}
    $('view').style.cursor=handle&&!handle.move?handle.cursor:item?'grabbing':'crosshair'
  }
  function move(x,y){
    const drag=session.drag.labelDrag
    if(drag.handle&&!drag.handle.move){
      const dx=x-drag.x,dy=y-drag.y
      drag.size=resizeBanner(drag.box,drag.handle,dx,dy)
      draw()
      return
    }
    if(drag.item&&!session.drag.moved)return
    const p=view.hit(x+drag.dx,y+drag.dy)
    drag.to=p&&p.every(v=>Math.abs(v)<=30)?{x:p[0],z:p[1]}:null
    if(drag.item)draw()
  }
  function finish(cancel){
    const {labelDrag:{item,to,handle,size,box:handleBox},before,moved}=session.drag
    session.drag=null
    if(!cancel){
      if(handle&&!handle.move){
        if(size&&(size.width!==handleBox.span||size.height!==handleBox.height)){
          Object.assign(item,size)
          store.commit(before)
        }
      }
      else if(item&&!moved){if(!handle)start(item)}
      else if(!to)toast('Choose a point inside the map.')
      else if(item){
        Object.assign(item,to)
        session.map.labels=session.map.labels.slice()
        store.commit(before)
        view.redraw()
      }
      else if(session.map.labels?.length>=labelLimit)toast('Label limit reached.')
      else{choose(null);start(to)}
    }
    $('view').style.cursor='crosshair'
    draw()
  }
  function printLabels(canvas,{cam,W,H}){
    const pen=canvas.getContext('2d'),scale=Math.max(W,H)/Math.max(view.W,view.H)
    const width=W/scale,height=H/scale
    pen.save()
    pen.scale(canvas.width/width,canvas.height/height)
    for(const label of session.map.labels??[]){
      const {x,z}=label
      v.set(x,view.land.elevation(x,z),z).project(cam)
      if(v.z< -1||v.z>1)continue
      drawBanner(pen,label,(1+v.x)*width/2,(1-v.y)*height/2,Math.min(310,width-12),false)
    }
    pen.restore()
  }
  return {draw,bind,pick,cursor,begin,move,finish,exportImage,printLabels}
}
