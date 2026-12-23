import {$} from './editor-dom.js'
import {ink,isColor} from './banners.js'
import {groups,schemes,styles,roles,colorState} from './map-colors.js'

const schemeOptions=Object.entries(schemes).filter(([k])=>k!=='ink').map(([k,{name}])=>
  `<option value="${k}">${name}</option>`).join('')
const options=entries=>Object.entries(entries).map(([k,name])=>`<option value="${k}">${name}</option>`).join('')
const features=Object.entries(groups).map(([name,group])=>
  `<optgroup label="${name}">${options(group)}</optgroup>`).join('')

export const picker=`<div class="mapColors">
  <label for="regionalStyle">Map style</label>
  <select id="regionalStyle">${Object.entries(styles).map(([id,{name}])=>
    `<option value="${id}">${name.replaceAll('&','&amp;')}</option>`).join('')}</select>
  <div id="schemeField">
    <label for="regionalScheme">Color scheme</label>
    <select id="regionalScheme">${schemeOptions}</select>
  </div>
  <div class="editHeading">
    <label for="colorFeature">Edit color</label>
    <button type="button" id="resetFeature">Restore color</button>
  </div>
  <select id="colorFeature"></select>
  <div class="pickValue">
    <input type="color" aria-label="Custom color" id="featureColor" list="pickChoices">
    <datalist id="pickChoices"></datalist>
    <input type="text" aria-label="Hex color" id="featureHex" maxlength="7" autocomplete="off" spellcheck="false">
    <button type="button" id="resetColors">Reset palette</button>
  </div>
  <div class="chipTitle"><span>Palette</span><output id="colorInfo" for="colorFeature"></output></div>
  <div id="mapChips" role="group" aria-label="Apply a palette color"></div>
</div>`

export function bindColors(update){
  let store
  try{store=localStorage}catch{}
  const state=colorState(store)
  const style=$('regionalStyle'),scheme=$('regionalScheme'),feature=$('colorFeature')
  const custom=$('featureColor'),hex=$('featureHex'),chips=$('mapChips'),info=$('colorInfo')
  let lastFeature='paper'
  function controls(){
    style.value=state.style
    scheme.value=state.scheme
    const mono=state.style==='ink'
    $('schemeField').hidden=mono
    feature.innerHTML=mono?options({paper:'Paper',ink:'Ink'}):features
    feature.value=mono?'paper':lastFeature
    refresh()
  }
  function refresh(typing=false){
    const key=feature.value,current=state.colors[key]
    custom.value=current
    custom.setAttribute('aria-label','Custom color for '+roles[key])
    if(!typing)hex.value=current.toUpperCase()
    hex.removeAttribute('aria-invalid')
    $('resetFeature').disabled=state.defaults[key]===current
    $('resetColors').disabled=Object.keys(state.colors).every(k=>state.defaults[k]===state.colors[k])
    info.textContent='Apply to '+roles[key].toLowerCase()
    // Reuse existing buttons so keyboard focus stays on a chip after a pick.
    const colors=state.swatches,keys=Object.keys(state.colors)
    const choices=$('pickChoices')
    while(chips.children.length>colors.length)chips.lastElementChild.remove()
    while(choices.children.length>colors.length)choices.lastElementChild.remove()
    colors.forEach((value,i)=>{
      let btn=chips.children[i]
      if(!btn){
        btn=document.createElement('button')
        btn.type='button'
        btn.onfocus=btn.onmouseenter=()=>{info.textContent=btn.dataset.name}
        btn.onblur=btn.onmouseleave=()=>{info.textContent='Apply to '+roles[feature.value].toLowerCase()}
        btn.onclick=()=>apply(btn.value)
        chips.append(btn)
        choices.append(document.createElement('option'))
      }
      const used=keys.filter(k=>state.colors[k]===value).map(k=>roles[k])
      const original=keys.filter(k=>state.defaults[k]===value&&state.colors[k]!==value).map(k=>roles[k])
      const assignments=[used.join(', '),original.length?'Original '+original.join(', '):''].filter(Boolean).join(' · ')
      btn.value=choices.children[i].value=value
      btn.dataset.name=(used[0]||'Original '+original[0])+' · '+value.toUpperCase()
      btn.title=assignments+' · '+value.toUpperCase()
      btn.setAttribute('aria-label','Use '+value+' for '+roles[key]+' ('+assignments+')')
      btn.setAttribute('aria-pressed',value===current)
      btn.style.backgroundColor=value
      btn.style.color=ink(value)
    })
  }
  function apply(value,typing=false){
    state.change(feature.value,value)
    refresh(typing)
    update()
  }
  custom.oninput=()=>apply(custom.value)
  hex.oninput=()=>{
    const value='#'+hex.value.trim().replace(/^#/,'')
    if(isColor(value))apply(value,true)
    else hex.setAttribute('aria-invalid','true')
  }
  hex.onblur=()=>refresh()
  hex.onkeydown=e=>{
    if(e.key==='Enter'||e.key==='Escape'){
      e.preventDefault()
      hex.blur()
    }
  }
  feature.onchange=()=>{
    if(state.style!=='ink')lastFeature=feature.value
    refresh()
  }
  scheme.onchange=()=>{state.setScheme(scheme.value);refresh();update()}
  style.onchange=()=>{state.setStyle(style.value);controls();update()}
  $('resetFeature').onclick=()=>apply(state.defaults[feature.value])
  $('resetColors').onclick=()=>{state.reset();refresh();update()}
  controls()
  return ()=>({style:state.style,colors:state.colors,scheme:state.scheme})
}
