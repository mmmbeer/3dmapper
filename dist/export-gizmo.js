import {$} from './editor-dom.js'

// Three and the editor both use Y up. X points east and Z points south.
// Leave enough separation to grab each handle even directly over a pole.
export function handles(yaw,pitch){
  const c=Math.cos(yaw),s=Math.sin(yaw),k=Math.max(.75,Math.sin(pitch))
  const X=[44*c,44*s*k],Z=[-44*s,44*c*k]
  const height=43+2*Math.cos(pitch)
  let Y=[0,-height]
  const near=([x,y])=>Math.hypot(x,y+height)<32
  const overlap=[X,Z].find(near)
  if(overlap){
    const [x,y]=overlap
    const a=Math.atan2(Math.abs(x),-y)
    const r=Math.hypot(x,y)
    const angle=Math.acos((r*r+height*height-32*32)/(2*r*height))-a
    Y=[(x>0?-1:1)*height*Math.sin(angle),-height*Math.cos(angle)]
  }
  return {X,Y,Z}
}

const axes=['X','Y','Z']
const tips={
  X:'Drag to rotate · Click for the view from the east',
  Y:'Drag up or down to tilt · Click for top down',
  Z:'Drag to rotate · Click for the view from the south'
}
export const gizmo=`
  <div id="axisGizmo" role="group" aria-label="Export camera" hidden>
    <svg viewBox="-76 -76 152 152" aria-hidden="true">
      <circle r="72" fill="#0a192bee" stroke="#ffffff38"/>
      <circle r="64" fill="none" stroke="#c9d9e581" stroke-width="4" stroke-dasharray="1.4 6.9776"/>
      <circle r="56" fill="#14293c" stroke="#6d8da787"/>
      <path id="axisNorth" d="M-5 -59 L0 -71 L5 -59 Z" fill="#ffc073"/>
      ${axes.map(a=>`<line class="axis${a}" id="arm${a}" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>`).join('')}
    </svg>
    <button type="button" id="axisRing" title="Drag around the ring to rotate" aria-label="Rotate view. Use left and right arrows"></button>
    ${axes.map(a=>`<button type="button" class="axisTip axis${a}" id="axis${a}" title="${tips[a]}" aria-label="${a} axis. ${tips[a]}">${a}</button>`).join('')}
    <button type="button" id="axisPan" aria-label="Pan view. Drag or use arrow keys" title="Drag to pan">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>
      </svg>
    </button>
  </div>`

export function bindGizmo(camera,actions){
  const host=$('axisGizmo')
  let active
  const ringAngle=(x,y)=>Math.atan2(y,x)
  const turn=(x,y)=>Math.atan2(Math.sin(x-y),Math.cos(x-y))
  for(const key of [...axes,'Pan','Ring']){
    const handle=$('axis'+key)
    handle.onpointerdown=e=>{
      if(!actions.enabled()||active||e.button!==0)return
      e.preventDefault();e.stopPropagation()
      const box=host.getBoundingClientRect()
      const cx=box.left+box.width/2,cy=box.top+box.height/2
      const x=e.clientX-cx,y=e.clientY-cy
      const kind=key==='Ring'&&Math.hypot(x,y)<box.width*.36?'Orbit':key
      active={id:e.pointerId,kind,cx,cy,x,y,moved:false}
      handle.setPointerCapture(e.pointerId)
    }
    handle.onpointermove=e=>{
      if(!active||active.id!==e.pointerId||!actions.enabled())return
      const {cx,cy,kind}=active,x=e.clientX-cx,y=e.clientY-cy
      const dx=x-active.x,dy=y-active.y
      if(!active.moved&&Math.hypot(dx,dy)<3)return
      if(kind==='Pan')actions.pan(dx,dy)
      else if(kind==='Y')actions.orbit(0,-dy*.012)
      else if(kind==='Orbit')actions.orbit(-dx*.011,dy*.011)
      else if(Math.hypot(x,y)>10)actions.orbit(turn(ringAngle(x,y),ringAngle(active.x,active.y)),0)
      else return
      active.moved=true;active.x=x;active.y=y
    }
    handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=e=>{
      if(!active||active.id!==e.pointerId)return
      const {moved}=active
      active=null
      if(moved)actions.end()
      else if(e.type==='pointerup'&&axes.includes(key))actions.snap(key)
    }
    // Native keyboard and assistive activation has no pointer release.
    handle.onclick=e=>{if(e.detail===0&&axes.includes(key))actions.snap(key)}
    handle.onkeydown=e=>{
      if(!actions.enabled()||!e.key.startsWith('Arrow'))return
      e.preventDefault()
      const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')
      const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')
      if(key==='Pan')actions.pan(dx*22,dy*22,true)
      else actions.orbit(dx*Math.PI/24,-dy*Math.PI/36,true)
    }
  }
  return ()=>{
    host.hidden=false
    const coords=handles(camera.bearing,camera.tilt*Math.PI/180)
    for(const a of axes){
      const [x,y]=coords[a],tip=$('axis'+a),arm=$('arm'+a)
      arm.setAttribute('x2',x);arm.setAttribute('y2',y)
      tip.style.left=50+x*100/152+'%';tip.style.top=50+y*100/152+'%'
    }
    $('axisNorth').setAttribute('transform','rotate('+camera.bearing*180/Math.PI+')')
  }
}
