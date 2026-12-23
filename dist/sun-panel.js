import {$} from './editor-dom.js'
import {defaultSun,durations,sunPosition} from './sun.js'

const clockText=m=>[Math.floor(m/60),Math.floor(m%60)].map(n=>String(n).padStart(2,'0')).join(':')
const compass=['N','NE','E','SE','S','SW','W','NW']
const angle=(a)=>Math.round(a)%360+'° '+compass[Math.round(a/45)%8]
const presets=[['Dawn',400],['Morning',480],['Noon',720],['Dusk',1040],['Night',1320]]
export const sunPanel=`
  <div class="switcher" id="sunMode" role="group" aria-label="Sun mode">
    <button type="button" data-mode="time">Time of day</button>
    <button type="button" data-mode="cycle">Cycle</button>
    <button type="button" data-mode="manual">Position</button>
  </div>
  <div id="sunTime">
    <label for="sunHour"><span id="timeCaption">Time of day</span><input type="time" id="sunHour" required></label>
    <input type="range" id="sunRange" min="0" max="1439" aria-label="Map time">
    <div id="sunPresets">${presets.map(([name,m])=>`<button type="button" data-minute="${m}">${name}</button>`).join('')}</div>
    <div id="sunCycle">
      <label>Full day lasts<select id="sunDuration">${durations.map(d=>`<option value="${d}">${d} min</option>`).join('')}</select></label>
      <button type="button" id="sunPause">Pause at <span></span></button>
    </div>
    <small id="sunInfo"></small>
  </div>
  <div id="sunManual">
    <div class="sunSky" aria-hidden="true">
      <svg viewBox="-64 -64 128 128" id="sunDial">
        <circle r="48" fill="#213f58" stroke="#7fa0b7"/>
        <circle r="24" fill="none" stroke="#80a1b8" stroke-dasharray="2 4"/>
        <path d="M-48 0H48M0 -48V48" stroke="#80a1b8" opacity=".5"/>
        <g fill="#dfeaf5" font-size="11" text-anchor="middle"><text y="-52">N</text><text x="57" y="4">E</text><text y="61">S</text><text x="-57" y="4">W</text></g>
        <line id="sunRay" stroke="#ffc566" stroke-width="1.5"/>
        <circle id="sunDot" r="6" fill="#ffb45e" stroke="#ffe9a5" stroke-width="2"/>
      </svg>
    </div>
    <div>
      <label for="sunBearing">Direction <output id="sunAz" for="sunBearing"></output><input type="range" id="sunBearing" min="0" max="359"></label>
      <label for="sunHeight">Elevation <output id="sunEl" for="sunHeight"></output><input type="range" id="sunHeight" min="0" max="90"></label>
    </div>
    <small>Drag the sun toward the center for shorter shadows or toward the horizon for longer shadows.</small>
  </div>`

export function bindSun(map,sky){
  const initial=map.sun??defaultSun
  let mode=initial.mode,minute=initial.minute??defaultSun.minute
  let {bearing,height}=sunPosition(initial)
  let edited=false,live=mode==='cycle'?sky?.minute??minute:minute
  const hour=$('sunHour'),range=$('sunRange'),duration=$('sunDuration')
  const az=$('sunBearing'),el=$('sunHeight'),dial=$('sunDial')
  duration.value=initial.duration??5
  function value(){
    if(mode==='manual')return {mode,bearing,height}
    if(mode==='cycle')return {mode,minute,duration:Number(duration.value)}
    return {mode,minute}
  }
  function status(m){
    live=m
    const {night,bearing,height}=sunPosition({minute:m})
    $('sunPause').lastElementChild.textContent=clockText(m)
    const horizon=height<.1
    $('sunInfo').textContent=mode==='cycle'?'Sunrise at 06:00 in the east. Sunset at 18:00 in the west.':
      horizon?(m<720?'Sunrise · East':'Sunset · West'):
      (night?'Moonlight':'Sunlight')+' · '+angle(bearing)+' · '+Math.round(height)+'° above the horizon'
  }
  function draw(change=true){
    for(const button of $('sunMode').children)button.setAttribute('aria-pressed',button.dataset.mode===mode)
    const manual=mode==='manual',cycle=mode==='cycle'
    $('sunManual').hidden=!manual
    $('sunTime').hidden=hour.disabled=manual
    $('sunCycle').hidden=!cycle
    $('sunPause').hidden=!sky
    $('timeCaption').textContent=cycle?'Start time':'Time of day'
    hour.value=clockText(minute)
    range.value=minute
    range.setAttribute('aria-valuetext',hour.value)
    az.value=bearing=Math.round(bearing)%360
    el.value=height=Math.round(height)
    $('sunAz').textContent=angle(bearing)
    $('sunEl').textContent=height+'°'
    for(const slider of [az,el])slider.style.setProperty('--value',100*slider.value/slider.max+'%')
    const r=48*(1-height/90),a=bearing*Math.PI/180
    for(const [key,v] of [['x',Math.sin(a)*r],['y',-Math.cos(a)*r]]){
      $('sunDot').setAttribute('c'+key,v)
      $('sunRay').setAttribute(key+'2',v)
    }
    if(!manual)status(change?minute:live)
    if(change){
      edited=true
      sky?.show(value(),status)
    }
  }
  function choose(next){
    if(next===mode)return
    if(mode==='cycle')minute=Math.floor(live)
    if(next==='manual')({bearing,height}=sunPosition({minute}))
    mode=next
    draw()
  }
  for(const button of $('sunMode').children)button.onclick=()=>choose(button.dataset.mode)
  for(const button of $('sunPresets').children)button.onclick=()=>{minute=Number(button.dataset.minute);draw()}
  $('sunPause').onclick=()=>choose('time')
  hour.onchange=()=>{if(hour.validity.valid){minute=hour.valueAsNumber/60000;draw()}}
  range.oninput=()=>{minute=range.valueAsNumber;draw()}
  duration.onchange=()=>draw()
  az.oninput=el.oninput=()=>{bearing=az.valueAsNumber;height=el.valueAsNumber;draw()}
  function place(e){
    const rect=dial.getBoundingClientRect()
    const x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2
    const d=Math.hypot(x,y)
    if(d>1)bearing=(Math.atan2(x,-y)*180/Math.PI+360)%360
    height=Math.max(6,90*(1-d/(rect.width*48/128)))
    draw()
  }
  dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);place(e)}
  dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))place(e)}
  $('sunPanel').addEventListener('invalid',()=>$('sunTab').click(),true)
  draw(false)
  if(sky){
    sky.watch(status)
    $('dialog').addEventListener('close',()=>{
      sky.watch(null)
      if(edited)sky.show(null)
    },{once:true})
  }
  return target=>{
    if(!edited)return
    if(mode==='time'&&minute===defaultSun.minute)delete target.sun
    else target.sun=value()
  }
}
