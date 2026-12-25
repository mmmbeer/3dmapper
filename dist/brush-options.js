import {landscapeIds,landscapes,intensities} from './landscape-brushes.js'
import {bergKinds,bergCounts,defaultBerg} from './icebergs.js'
import {tile,peak} from './tiles.js'
import {peakLevels,crestHeight,featureScale} from './peak-levels.js'

function mountain(level,feature){
  const ratio=i=>feature?featureScale(i):crestHeight(2.13,i)
  const height=64*ratio(level)/ratio(4)
  const relief=level===0?peak(26,56,24)+peak(62,57,33)+peak(43,63,42,true):
    peak(44,63,height,level>=3)
  return '<path fill="#70984b" d="M5 61 44 50 83 61 44 72Z"/>'+relief
}

function volcano(n){
  const channels=['M40 21Q26 33 26 42T12 60','M47 21Q57 32 55 42T69 61',
    'M43 22Q37 35 42 42T36 67','M50 21Q63 29 65 39T79 55']
  return '<path fill="#96837b" d="M3 58 32 17H56L85 58 43 71Z"/>'+
    '<path fill="#644f51" d="M43 22 56 17 85 58 43 71Z"/>'+
    '<ellipse fill="#ffb349" cx="44" cy="19" rx="13" ry="5"/>'+
    channels.slice(0,n||3).map((d,i)=>`<path fill="none" stroke="#ff7336" stroke-linecap="round" stroke-width="${6-i}" d="${d}"/>`).join('')
}

const choices={
  53:{title:'Kelp forest · density',names:intensities.Density,note:'Paint open water. Kelp grows from the seabed and thins in deeper water.'},
  3:{title:'Peak height',field:'peakLevel',names:peakLevels,draw:mountain},
  22:{title:'Lava flows',field:'flowLimit',names:['Natural','1','2','3','4'],draw:volcano,
    note:'Maximum outlets. Each flow needs a clear downhill path.'}
}

for(const id of landscapeIds){
  const [,name,,setting]=landscapes[id]
  choices[id]={title:name+' · '+setting.toLowerCase(),names:intensities[setting]}
}
choices[42].note='Paint reed beds on suitable land or open water.'
choices[54].note='Place on hills or mountains. The entrance faces downhill.'
const counts={
  55:{field:'crystalCount',label:'Spires'},
  56:{field:'floatingCount',label:'Rocks'}
}
const valueOf=(id,mode)=>(landscapes[id]||+id===53)?(mode.landscapeLevels[id]??2)-1:mode[choices[id].field]

export function optionTrigger(id,mode){
  if(+id===51){
    if(mode.removeFeature)return ''
    const {kind,count}=mode.landscapeLevels[51]??defaultBerg
    return `data-options="51" aria-controls="brushOptions" aria-expanded="false" aria-description="${bergKinds[kind]}, ${count} per hex. Press Down for options."`
  }
  const option=choices[id]
  if(!option||mode.category==='Features'&&mode.removeFeature)return ''
  const count=counts[id]?', '+(mode.segmentBrush?'one per segment':(mode.landscapeLevels[counts[id].field]||'random')+' per hex'):''
  const value=option.names[valueOf(id,mode)]+count
  return `data-options="${id}" aria-controls="brushOptions" aria-expanded="false" aria-description="${option.title}, ${value}. Hover, hold or press Down for options."`
}

export function optionPanel(id,mode){
  if(+id===51){
    const {kind,count}=mode.landscapeLevels[51]??defaultBerg
    return `<div class="brushHeading"><strong>Icebergs</strong><button aria-label="Close options" data-dismiss>×</button></div>
      <div class="brushChoices" role="group" aria-label="Iceberg shape">${bergKinds.map((name,i)=>
        `<button data-value="${i}" data-shape aria-pressed="${kind===i}">${tile(51,true,{kind:i,count:i?1:3})}<span>${name}</span></button>`).join('')}</div>
      <div class="brushChoices" role="group" aria-label="Icebergs per hex">${bergCounts.map(n=>
        `<button data-value="${n}" aria-pressed="${count===n}">${n} per hex</button>`).join('')}</div>
      <small>Paint open water. Click again to rearrange. Crowded shores may fit fewer.</small>`
  }
  const {title,names,draw,note}=choices[id]
  const count=counts[id]
  const picker=!count?'':mode.segmentBrush?'<small>One per segment.</small>':
    `<small>${count.label} per hex</small>
    <div class="brushChoices" role="group" aria-label="${count.label} per hex">${['Random',1,2,3,4].map((label,n)=>
      `<button data-count data-value="${n}" aria-pressed="${(mode.landscapeLevels[count.field]??0)===n}">${label}</button>`).join('')}</div>
    <small>Repaint to rearrange. Crowded hexes may fit fewer.</small>`
  const picture=i=>draw?`<svg aria-hidden="true" class="tile" viewBox="0 -6 88 82">${draw(i,mode.category==='Features')}</svg>`:tile(id,true,i+1)
  return `<div class="brushHeading"><strong>${title}</strong><button aria-label="Close options" data-dismiss>×</button></div>
    <div class="brushChoices" role="group" aria-label="${title}">${names.map((name,i)=>
      `<button data-value="${i}" aria-pressed="${valueOf(id,mode)===i}">${picture(i)}<span>${name}</span></button>`).join('')}</div>
    ${picker}${note?`<small>${note}</small>`:''}`
}

export function bindBrushOptions(panel,mode,select){
  const menu=document.getElementById('brushOptions')
  let trigger,enter,leave,hold,press,held
  function cancelPress(){
    clearTimeout(hold)
    press=null
  }
  function close(){
    clearTimeout(enter)
    clearTimeout(leave)
    cancelPress()
    trigger?.setAttribute('aria-expanded','false')
    trigger=null
    menu.hidden=true
  }
  function open(button,keyboard=false){
    if(!button.isConnected||!button.closest('#options'))return
    close()
    trigger=button
    button.setAttribute('aria-expanded','true')
    menu.innerHTML=optionPanel(button.dataset.options,mode)
    menu.hidden=false
    const tile=button.getBoundingClientRect()
    const bar=panel.getBoundingClientRect()
    const mobile=matchMedia('(max-width:770px),(max-height:555px)').matches
    const x=mobile?bar.left:bar.right+12
    const y=mobile?bar.top-menu.offsetHeight-12:tile.top+(tile.height-menu.offsetHeight)/2
    const top=document.querySelector('header').getBoundingClientRect().bottom+8
    menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px'
    menu.style.top=Math.max(top,Math.min(y,innerHeight-menu.offsetHeight-10))+'px'
    if(keyboard)menu.querySelector('[aria-pressed=true]').focus()
  }
  function delayClose(){
    clearTimeout(enter)
    clearTimeout(leave)
    if(trigger&&!menu.contains(document.activeElement))leave=setTimeout(close,380)
  }
  panel.addEventListener('pointerover',e=>{
    const b=e.target.closest('[data-options]')
    if(!b||b.contains(e.relatedTarget)||e.pointerType!=='mouse'||e.buttons)return
    clearTimeout(leave)
    clearTimeout(enter)
    if(trigger!==b)enter=setTimeout(()=>open(b),240)
  })
  panel.addEventListener('pointerout',e=>{
    const b=e.target.closest('[data-options]')
    if(b&&!b.contains(e.relatedTarget)&&e.pointerType==='mouse')delayClose()
  })
  menu.onpointerenter=()=>{clearTimeout(enter);clearTimeout(leave)}
  menu.onpointerleave=e=>{if(e.pointerType==='mouse')delayClose()}
  document.addEventListener('pointerdown',e=>{
    held=null
    if(menu.contains(e.target))return
    const b=e.target.closest('[data-options]')
    if(!b||b!==trigger)close()
    if(!b||e.button!==0)return
    press=[e.clientX,e.clientY]
    hold=setTimeout(()=>{held=b;open(b)},420)
  },true)
  document.addEventListener('pointermove',e=>{
    if(press&&Math.hypot(e.clientX-press[0],e.clientY-press[1])>9)cancelPress()
  })
  document.addEventListener('pointercancel',cancelPress)
  document.addEventListener('pointerup',cancelPress)
  panel.addEventListener('contextmenu',e=>{if(e.target.closest('[data-options]'))e.preventDefault()})
  panel.addEventListener('click',e=>{
    if(held?.contains(e.target)){e.stopImmediatePropagation();held=null}
  },true)
  panel.addEventListener('keydown',e=>{
    const b=e.target.closest('[data-options]')
    if(b&&['ArrowRight','ArrowDown','Enter',' '].includes(e.key)){
      e.preventDefault();e.stopPropagation()
      open(b,true)
    }
  })
  menu.onkeydown=e=>{
    const buttons=[...menu.querySelectorAll('[data-value]')]
    if(!e.key.startsWith('Arrow'))return
    e.preventDefault();e.stopPropagation()
    const dir=['ArrowRight','ArrowDown'].includes(e.key)?1:-1
    buttons[(buttons.indexOf(e.target)+dir+buttons.length)%buttons.length].focus()
  }
  menu.onclick=e=>{
    const b=e.target.closest('button')
    if(!b||!trigger)return
    const id=Number(trigger.dataset.options)
    if(b.hasAttribute('data-dismiss')){trigger.focus({preventScroll:true});close();return}
    mode.biome=id
    if(id===51){
      const shape=b.hasAttribute('data-shape')
      mode.landscapeLevels[51]={...(mode.landscapeLevels[51]??defaultBerg),[shape?'kind':'count']:Number(b.dataset.value)}
      select('Terrain')
      const button=panel.querySelector('[data-options="51"]')
      if(shape)open(button,!e.detail)
      else if(!e.detail)button.focus({preventScroll:true})
      return
    }
    if(counts[id]&&b.hasAttribute('data-count'))mode.landscapeLevels[counts[id].field]=Number(b.dataset.value)
    else if(landscapes[id]||id===53)mode.landscapeLevels[id]=Number(b.dataset.value)+1
    else mode[choices[id].field]=Number(b.dataset.value)
    select('Terrain')
    if(counts[id]&&!mode.segmentBrush&&!b.hasAttribute('data-count')){
      open(panel.querySelector('[data-options="'+id+'"]'))
      if(!e.detail)menu.querySelector('[data-count][aria-pressed=true]').focus()
      return
    }
    if(!e.detail)panel.querySelector('[data-options="'+id+'"]')?.focus({preventScroll:true})
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&trigger){
      if(menu.contains(document.activeElement))trigger.focus({preventScroll:true})
      close()
    }
  })
  document.addEventListener('focusin',e=>{
    if(trigger&&e.target!==trigger&&!menu.contains(e.target))close()
  })
  panel.addEventListener('scroll',close,true)
  window.addEventListener('resize',close)
  window.addEventListener('blur',close)
  return {close,open}
}
