import {center} from './world.js'
import {climateAt} from './climate.js'
import {isWater,surfaces} from './biomes.js'
import {landform} from './layers.js'

const zones=[
  ['equator','Equator','Rainforest',0],
  ['north','Arctic north','Tundra',4],
  ['south','Arctic south','Tundra',4]
]
const $=id=>document.getElementById(id)
const slider=(name,label,min,max,value)=>`<label class="latitude" for="${name}">${label}<output for="${name}"></output>
  <input type="range" id="${name}" min="${min}" max="${max}" value="${value}"></label>`
export function climatePanel(c={}){
  return `<div class="climate">
    <div class="overview"><canvas id="zoneMap" width="360" height="360" aria-label="Climate preview, north up"></canvas>
    <div><h3>Climate zones</h3><p>Blend rainforest near the equator and tundra near the poles. Count rows from the map center.</p></div></div>
    ${zones.map(([key,title,effect,value])=>`<div class="zone">
      <label><input id="enable-${key}" type="checkbox" ${c[key]!==undefined?'checked':''}>${title}<small>${effect}</small></label>
      <div id="sliders-${key}" hidden>${slider(key,key==='equator'?'Position':'Starts at',key==='equator'?-20:1,20,c[key]??value)}
      ${key==='equator'?slider('width','Range on each side',1,10,c.width??3):''}</div>
    </div>`).join('')}
  </div>`
}
export function readClimate(){
  const c={}
  for(const [key] of zones)if($('enable-'+key).checked)c[key]=Number($(key).value)
  if(c.equator!==undefined)c.width=Number($('width').value)
  return Object.keys(c).length?c:undefined
}
export function bindClimate(getWorld){
  const panel=$('zoneMap').closest('.climate')
  function update(){
    const climate=readClimate()
    for(const [key] of zones)$('sliders-'+key).hidden=!$('enable-'+key).checked
    for(const el of panel.querySelectorAll('input[type=range]')){
      const n=Number(el.value),north=el.id==='north'||n<0
      el.style.setProperty('--value',100*(n-el.min)/(el.max-el.min)+'%')
      el.previousElementSibling.textContent=el.id==='width'?n+(n===1?' row':' rows'):n===0?'Center':Math.abs(n)+(north?' N':' S')
    }
    const ctx=$('zoneMap').getContext('2d'),w={...getWorld(),climate}
    ctx.setTransform(6,0,0,6,180,180)
    ctx.fillStyle='#1b5274'
    ctx.fillRect(-30,-30,60,60)
    for(const k of Object.keys(w.cells)){
      const id=landform(w,k)
      if(isWater(id))continue
      const [x,z]=center(...k.split(',').map(Number))
      ctx.fillStyle=surfaces[id].tint
      ctx.fillRect(x-.9,z-.8,1.8,1.6)
    }
    if(climate){
      for(let x=-30;x<30;x+=2/3)for(let z=-30;z<30;z+=2/3){
        const {warm,cold}=climateAt(w,x,z)
        ctx.fillStyle=cold>warm?'#daefff':'#2ed08c'
        ctx.globalAlpha=.69*Math.max(cold,warm)
        ctx.fillRect(x,z,2/3,2/3)
      }
      ctx.globalAlpha=1
      for(const [zone] of zones)if(zone in climate){
        ctx.fillStyle=zone==='equator'?'#ffe39c':'#effbff'
        ctx.fillRect(-30,Math.max(-30,Math.min(29.6,climate[zone]*(zone==='north'?-1.5:1.5)-.2)),60,.4)
      }
    }
    ctx.fillStyle='#fff';ctx.font='bold 6px sans-serif'
    ctx.shadowColor='#152638';ctx.shadowBlur=5
    ctx.fillText('N',-28,-23)
    ctx.shadowBlur=0
  }
  panel.oninput=update
  update()
  return update
}
