import {$} from './editor-dom.js'
import {groups,roles} from './map-colors.js'

export const featureMenu=`<div class="featureRow">
  <button type="button" role="combobox" aria-labelledby="featureLabel featureName" id="colorFeature"
    aria-expanded="false" aria-controls="featureList" aria-haspopup="listbox">
    <i class="featureDot" aria-hidden="true"></i><span id="featureName"></span>
  </button>
  <button type="button" id="pickRegion" title="Pick a color region from the preview"
    aria-label="Pick a color region from the preview" aria-pressed="false" aria-controls="proof colorFeature">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M14 6l3-3a2.83 2.83 0 0 1 4 4l-3 3m-6-6 8 8M13 7 4 16l-1 5 5-1 9-9M6 15h7"/>
    </svg>Pick
  </button>
  <div id="featureList" role="listbox" aria-labelledby="featureLabel" hidden></div>
</div>`

// A select-only combobox keeps focus on its button. The floating list sits
// outside the scrolling bounds of the options panel, even on short screens.
export function bindFeatureMenu(state,select,pick){
  const button=$('colorFeature'),list=$('featureList'),tool=$('pickRegion')
  const sheet=$('printSheet'),dialog=$('dialog'),hint=$('pickHint')
  const controller=new AbortController(),{signal}=controller
  let rows=[],active=0,armed=false,search='',lastKey=0

  function setArmed(on){
    armed=on
    tool.setAttribute('aria-pressed',on)
    sheet.classList.toggle('picking',on)
    hint.hidden=!on
  }
  function close(){
    list.hidden=true
    button.setAttribute('aria-expanded','false')
    button.removeAttribute('aria-activedescendant')
    search=''
  }
  function highlight(i){
    rows[active]?.classList.remove('active')
    active=i
    const row=rows[i]
    row.classList.add('active')
    button.setAttribute('aria-activedescendant',row.id)
    const y=row.getBoundingClientRect().top-list.getBoundingClientRect().top
    if(y<32)list.scrollTop+=y-32
    else if(y+row.offsetHeight>list.clientHeight-4)list.scrollTop+=y+row.offsetHeight-list.clientHeight+4
  }
  function open(){
    setArmed(false)
    const box=button.getBoundingClientRect()
    const above=box.top-12,below=innerHeight-box.bottom-12
    const up=below<330&&above>below
    Object.assign(list.style,{
      width:button.parentElement.getBoundingClientRect().width+'px',left:box.left+'px',
      maxHeight:Math.min(410,up?above:below)+'px',
      top:up?'auto':box.bottom+5+'px',bottom:up?innerHeight-box.top+5+'px':'auto'
    })
    list.hidden=false
    button.setAttribute('aria-expanded','true')
    highlight(rows.findIndex(row=>row.dataset.key===button.value))
  }
  function choose(key){
    close()
    setArmed(false)
    select(key)
    button.focus({preventScroll:true})
    button.scrollIntoView({block:'nearest'})
  }
  button.onclick=()=>list.hidden?open():close()
  button.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey)return
    const k=e.key
    if(k==='Tab'){close();return}
    if(k==='Enter'||k===' '){
      e.preventDefault()
      if(list.hidden)open()
      else choose(rows[active].dataset.key)
      return
    }
    const letter=k.length===1&&/^[a-z]$/i.test(k)
    if(!letter&&!['ArrowDown','ArrowUp','Home','End'].includes(k))return
    e.preventDefault()
    if(list.hidden)open()
    if(letter){
      const now=Date.now()
      search=(now-lastKey<650?search:'')+k.toLowerCase()
      lastKey=now
      const i=rows.findIndex(row=>row.textContent.toLowerCase().startsWith(search))
      if(i>=0)highlight(i)
    }else if(k==='Home'||k==='End')highlight(k==='Home'?0:rows.length-1)
    else highlight(Math.max(0,Math.min(rows.length-1,active+(k==='ArrowDown'?1:-1))))
  }
  list.onclick=e=>{
    const row=e.target.closest('[role=option]')
    if(row)choose(row.dataset.key)
  }
  tool.onclick=()=>{
    close()
    setArmed(!armed)
    if(armed)sheet.scrollIntoView({block:'nearest'})
  }
  sheet.addEventListener('pointerdown',e=>{
    if(!armed)return
    e.stopImmediatePropagation()
    e.preventDefault()
    if(e.button!==0){setArmed(false);return}
    const box=sheet.getBoundingClientRect()
    const key=pick({x:(e.clientX-box.left)/box.width,y:(e.clientY-box.top)/box.height})
    if(key&&Object.hasOwn(state.colors,key))choose(key)
  },{capture:true,signal})
  dialog.addEventListener('pointerdown',e=>{
    if(!list.hidden&&!list.contains(e.target)&&!button.contains(e.target))close()
    if(armed&&!tool.contains(e.target)&&!sheet.contains(e.target))setArmed(false)
  },{capture:true,signal})
  dialog.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||(!armed&&list.hidden))return
    e.preventDefault()
    close();setArmed(false)
  },{signal})
  dialog.addEventListener('cancel',e=>{
    if(!armed&&list.hidden)return
    e.preventDefault()
    close();setArmed(false)
  },{signal})
  dialog.addEventListener('close',()=>controller.abort(),{once:true})
  window.addEventListener('resize',close,{signal})
  button.closest('.printOptions').addEventListener('scroll',close,{signal})
  function build(){
    close();setArmed(false)
    const sections=state.style==='ink'?{'Page and lettering':{paper:'Paper',ink:'Ink'}}:groups
    list.innerHTML=Object.entries(sections).map(([title,entries])=>
      `<div role="group" aria-label="${title}"><div class="featureGroup" aria-hidden="true">${title}</div>${
        Object.entries(entries).map(([key,name])=>`<div role="option" data-key="${key}" id="feature-${key}">
          <i class="featureDot" aria-hidden="true"></i>${name}</div>`).join('')}</div>`).join('')
    rows=[...list.querySelectorAll('[role=option]')]
  }
  function refresh(){
    const key=button.value,colors=state.colors
    $('featureName').textContent=state.style==='ink'&&key==='ink'?'Ink':roles[key]
    button.style.setProperty('--swatch',colors[key])
    for(const row of rows){
      const role=row.dataset.key
      row.style.setProperty('--swatch',colors[role])
      row.title=colors[role].toUpperCase()
      row.setAttribute('aria-selected',role===key)
    }
  }
  return {build,refresh}
}
