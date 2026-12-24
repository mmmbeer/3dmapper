import {cutsSeabed,lineTypes,lineRadius,lineHit,lineLength,samples,validLines} from './terrain-lines.js'
import {simplifyStroke} from './road-geometry.js'

const ink={canyon:'#ffba75',pass:'#bcf293',scarp:'#ffe2a3',fjord:'#73e5ff'}
const profiles={
  canyon:'<path fill="#a75a40" d="M4 28 32 14 47 18 42 46 61 52 64 24 96 34 96 48 51 67 4 46Z"/><path fill="#643e36" d="M42 46 50 15 59 16 61 52 48 57Z"/><path fill="#edac74" d="M4 28 44 10 50 15 33 31 42 40ZM59 16 70 12 96 25 96 34 64 38Z"/><path stroke="#f9c392" stroke-width="3" fill="none" d="M5 37 36 48M64 46 94 40"/>',
  pass:'<path fill="#97ab69" d="M3 45 48 19 96 41 50 64Z"/><path fill="#8e827b" d="M4 44 28 7 46 42 28 52ZM54 40 73 10 97 43 74 51Z"/><path fill="#565365" d="M28 7 28 52 46 42ZM73 10 74 51 97 43Z"/><path fill="#fff4dd" d="M19 21 28 7 36 23 29 19 26 23ZM66 22 73 10 82 22 74 19Z"/><path fill="none" stroke="#ffe4a5" stroke-width="4" d="M36 57Q57 48 50 39T55 23"/>',
  scarp:'<path fill="#87aa62" d="M4 31 47 9 96 31 96 44 49 66 4 46Z"/><path fill="#84604b" d="M4 28 36 36 62 23 96 30 96 45 64 39 39 53 4 46Z"/><path fill="#c4ce82" d="M4 28 47 9 96 30 62 23 36 36Z"/><path fill="#b48c69" d="M36 36 62 23 64 39 39 53Z"/>',
  fjord:'<path fill="#459ec8" d="M3 43 48 16 97 39 58 67Z"/><path fill="#7f9090" d="M5 44 23 10 44 19 33 37 46 48 29 55ZM56 40 71 8 95 28 96 45 76 56Z"/><path fill="#474c64" d="M23 10 44 19 33 37 46 48 29 55ZM71 8 76 56 56 40Z"/><path stroke="#abe7f1" stroke-width="3" fill="none" d="M41 54 53 50 43 39 52 27M54 57 65 53"/>'
}

export function linePanel(mode){
  const {kind,width,strength,flip}=mode.line
  const group=(label,key,values,active)=>`<div class="lineSetting"><small>${label}</small>
    <div class="switcher" role="group" aria-label="${label}">${values.map((name,i)=>
      `<button aria-label="${label} ${name}" data-line="${key}" data-level="${i+1}" aria-pressed="${active===i+1}">${name}</button>`).join('')}</div></div>`
  const action=group('Terrain line','action',['Draw','Remove'],mode.removeLine?2:1)
  if(mode.removeLine)return action+'<small class="lineHint">Select a line to remove the entire stroke.</small>'
  const tiles=Object.entries(lineTypes).map(([id,name])=>
    `<button data-line="kind" data-kind="${id}" aria-pressed="${id===kind}"><svg class="tile" viewBox="0 0 100 72" aria-hidden="true">${profiles[id]}</svg><span>${name}</span></button>`).join('')
  const hint={fjord:'Drag between open sea and land in either direction.',scarp:'On land or underwater, choose the low side relative to your stroke.',pass:'Drag across a ridge to cut a gentler route.',canyon:'Drag over land or water to cut a canyon. Roads can bridge it on land.'}
  return action+'<div class="samples lineTiles">'+tiles+'</div>'+
    group('Width','width',['Narrow','Medium','Wide'],width)+
    (kind==='scarp'?group('Height','strength',['Low','Medium','High'],strength):group('Depth','strength',['Shallow','Medium','Deep'],strength))+
    (kind==='scarp'?group('Low side','flip',['Left','Right'],flip?1:2):'')+
    '<small class="lineHint">'+hint[kind]+'</small>'
}

export function traceLine(drag,mode,w,p){
  if(mode.removeLine){
    drag.lineTarget??=lineHit(w.terrainLines,p)
    return
  }
  const line=drag.line??={...mode.line,points:[]}
  if(line.points.length<4096)line.points.push(p)
}

export function commitLine(drag,w,land){
  if(drag.lineTarget){
    w.terrainLines=w.terrainLines.filter(l=>l!==drag.lineTarget)
    if(!w.terrainLines.length)delete w.terrainLines
    return
  }
  if(!drag.line)return 'Choose a terrain line to remove.'
  const {kind,points,...settings}=drag.line
  const guide=simplifyStroke(points,.055)
  if(guide.length<2||guide.every(p=>lineLength(p,guide[0])<.24))return 'Drag farther to draw a terrain line.'
  // Round turns without spline overshoot on narrow headlands.
  const curve=[guide[0]]
  for(let i=1;i<guide.length-1;i++){
    const p=guide[i]
    for(const q of [guide[i-1],guide[i+1]]){
      const t=Math.min(.28,.24/lineLength(p,q))
      curve.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])])
    }
  }
  curve.push(guide.at(-1))
  const line={kind,...settings,points:curve}
  const next=[...w.terrainLines??[],line]
  if(!validLines(next))return 'Terrain line limit reached. Try a shorter stroke.'
  if(kind==='fjord'){
    const {ocean}=land.atmosphereSites
    if(!ocean(...curve[0])&&!ocean(...curve.at(-1)))return 'Start or end the fjord in open sea.'
  }
  if(!cutsSeabed(line)&&!samples(curve).some(p=>land.elevation(...p)>.025))return 'Draw across land.'
  w.terrainLines=next
}

export function showLine(pen,project,mode,drag,w,p,mouse,badge){
  const remove=mode.removeLine
  const picked=drag?.lineTarget??(remove&&p?lineHit(w.terrainLines,p):null)
  const draw=(line,color,alpha)=>{
    const ps=line.points
    if(!ps.length)return
    const r=lineRadius(line),[x,z]=ps.at(-1)
    const size=Math.max(5,lineLength(project(x-r,z),project(x+r,z)))
    pen.lineCap=pen.lineJoin='round'
    pen.beginPath()
    for(const v of ps)pen.lineTo(...project(...v))
    if(ps.length===1)pen.lineTo(...project(x+.001,z))
    pen.strokeStyle=color;pen.lineWidth=size;pen.globalAlpha=alpha;pen.stroke()
    pen.globalAlpha=1;pen.lineWidth=2;pen.stroke()
    if(line.kind==='scarp'&&!remove){
      let last=ps[0]
      for(const q of ps){
        const len=lineLength(q,last)
        if(len<.26)continue
        const k=(line.flip?-1:1)*r*.68/len
        pen.beginPath();pen.moveTo(...project(...q))
        pen.lineTo(...project(q[0]-(q[1]-last[1])*k,q[1]+(q[0]-last[0])*k));pen.stroke()
        last=q
      }
    }
  }
  pen.save()
  if(remove){
    for(const l of w.terrainLines??[])if(l!==picked)draw(l,'#ffe6aa',.09)
    if(picked)draw(picked,'#ff8266',.4)
  }else if(p||drag?.line)draw(drag?.line??{...mode.line,points:[p]},ink[mode.line.kind],.3)
  pen.restore()
  if(mouse)badge(mouse,remove?(picked?'Remove '+lineTypes[picked.kind].toLowerCase():'Choose a terrain line'):'Draw '+lineTypes[mode.line.kind].toLowerCase())
}
