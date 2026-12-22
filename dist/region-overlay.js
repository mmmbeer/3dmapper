import {regionGesture} from './gesture.js'
import {proposeTown} from './town-region.js'
import {ruralLimit} from './world.js'
import {sketch} from './preview.js'
import {distance} from './landmarks.js'

export function regionOverlay(session,mode,view,pen,{project,projector,badge,outline}){
  function regionItem(){
    const hits=session.drag.hits??=new WeakMap()
    return regionGesture(session.drag.samples,mode.towns()?mode.settlement:mode.ruralKind,point=>{
      if(!hits.has(point))hits.set(point,view.hit(...point))
      return hits.get(point)
    },mode.towns())
  }
  function tracePointer(x,y){
    const samples=session.drag.samples
    if(samples.length&&distance(samples.at(-1),[x,y])<1.5)return
    samples.push([x,y])
    session.drag.preview=null
  }
  function drawRegion(){
    const item=regionItem(),path=item?.[3]
    const outlinePoints=path?path.map(q=>project(...q)):session.drag.samples
    pen.save()
    pen.beginPath()
    for(const q of outlinePoints)pen.lineTo(...q)
    pen.fillStyle=mode.towns()?'#ff9c6244':mode.ruralKind==='Field'?'#ffb94844':'#7ace5a50'
    pen.fill('evenodd')
    pen.lineWidth=2.5;pen.strokeStyle='#fff6d6';pen.lineJoin='round'
    pen.stroke()
    pen.setLineDash([6,5]);pen.beginPath();pen.moveTo(...outlinePoints.at(-1));pen.lineTo(...outlinePoints[0]);pen.stroke()
    pen.beginPath();pen.arc(...outlinePoints[0],5,0,2*Math.PI);pen.fillStyle='#ffb059';pen.fill()
    pen.restore()
    const end=session.drag.samples.at(-1)
    clearTimeout(session.drag.previewTimer)
    if(!item){badge(end,'Trace around the area');return}
    badge(end,mode.towns()?'Release to build a '+mode.settlement.toLowerCase():'Release to plant '+(mode.ruralKind==='Field'?'fields':'orchards'))
    const current=session.drag
    session.drag.previewTimer=setTimeout(()=>{
      if(current!==session.drag)return
      const request=mode.towns()
        ?{kind:'district',item,options:[mode.settlement,mode.walls,mode.carveValley,mode.levelTerrain]}
        :{kind:'fields',item}
      if(!view.land.preview?.(request,accept))accept(regionSample(item))
    },180)
    function accept(sample){
      if(current!==session.drag||end!==current.samples.at(-1))return
      current.preview=sample
      if(sample.reason){badge(end,'',sample.reason);return}
      const [x,z]=path[0]
      sketch(pen,sample.plan??sample,projector(sample.plan),distance(project(x,z),project(x+1,z)))
      outline(sample.site?.[5]??path,'#b0ffd4')
      badge(end,regionLabel(sample))
    }
  }
  function regionLabel({fields,farms,plan,site,joined}){
    if(plan)return (joined.length?'Expanded ':'')+site[2]+' · '+plan.lots.length+' buildings'+(site[6]?.valley?' · Valley':site[6]?.level?' · Level':'')+(site[3]?' · Walled':'')
    const noun=mode.ruralKind.toLowerCase()
    return fields.length+' '+noun+(fields.length===1?'':'s')+(farms.length?' · '+farms.length+' farmhouse'+(farms.length===1?'':'s'):'')
  }
  function regionSample(item){
    if(mode.towns())return proposeTown(session.map,view.land,item[3],mode.settlement,mode.walls,mode.carveValley,mode.levelTerrain)
    if((session.map.rural?.length??0)>=ruralLimit)return {reason:'Farm brush limit reached'}
    return view.land.previewRegion(item)
  }
  return {drawRegion,tracePointer,regionItem,regionSample,regionLabel}
}
