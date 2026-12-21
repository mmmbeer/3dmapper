import {$} from './editor-dom.js'
import {distance} from './landmarks.js'
import {inside} from './farms.js'
import {ruralLimit,clamp,center,hex,brush,key} from './world.js'
import * as T from './lib/three.module.min.js'
import {roadWeight,riverWeight} from './scale.js'
import {pathPicker} from './picking.js'
import {regionGesture} from './gesture.js'
import {sketch} from './preview.js'
import {proposeTown} from './town-region.js'
import {segmentAt,segments} from './segments.js'
import {editCell} from './layers.js'
import {styles} from './roads.js'
import {ruralTile,placeTile,tile} from './tiles.js'
import {placement} from './placement.js'
import {settlementSizes,brushNames,surfaces,radiusOf} from './biomes.js'
import {inSite} from './outlines.js'

export function createOverlay(session,mode,view,canvas,pen){
  const hint=$('paintHint')
  let pendingHover
  function clear(){
    if(pendingHover){cancelAnimationFrame(pendingHover);pendingHover=null}
    hint.hidden=true
    pen.clearRect(0,0,view.W,view.H)
    if(view.land.pending)return
    if(mode.moving()&&!session.drag&&view.land.plan)markers(undefined,undefined,true)
    if(mode.tool==='Erase'&&mode.erasing==='Farmland'&&view.land.plan){
      for(const f of view.land.plan.rural){
        if(!f.reason){outline(f.poly,session.drag?.removed?.has(f.item)?'#ff775d':'#ffdf99');continue}
        const [x,y]=project(...f.p)
        pen.save()
        pen.fillStyle='#90302b'
        pen.beginPath();pen.arc(x,y,8,0,Math.PI*2);pen.fill()
        pen.fillStyle='#fff';pen.font='bold 14px Inter';pen.fillText('×',x-5,y+5)
        pen.restore()
      }
    }
  }
  function ruralHit(p){
    return view.land.plan.rural.find(f=>!session.drag?.removed?.has(f.item)&&(f.reason?distance(f.p,p)<.13:inside(p,f.poly,.025)))
  }
  function proposeFarm(p){
    if((session.map.rural?.length??0)+(session.drag?.plots?.length??0)>=ruralLimit)return {reason:'Farm brush limit reached'}
    return view.land.previewRural([...p,mode.ruralKind],session.drag?.plots)
  }
  function outline(points,color){
    pen.save()
    pen.lineWidth=2
    pen.beginPath()
    for(const q of points)pen.lineTo(...project(...q))
    pen.closePath()
    pen.strokeStyle=color;pen.stroke()
    pen.restore()
  }
  const labels={camp:'Camp',mill:'Windmill',inn:'Inn',post:'Trading post',stall:'Market',hut:'Fishing hut'}
  function pickMarker(mouse){
    let best,limit=22
    for(const l of view.land.plan.landmarks){
      const d=distance(mouse,project(...l.p))
      if(d<limit){limit=d;best=l}
    }
    return best
  }
  function markers(mouse,p,clean=false){
    if(!clean)pen.clearRect(0,0,view.W,view.H)
    const active=session.drag?.marker||mouse&&pickMarker(mouse)
    pen.save()
    pen.shadowBlur=0
    function mark([x,y],color,r){
      pen.beginPath();pen.arc(x,y,r,0,Math.PI*2)
      pen.fillStyle='#172331';pen.fill()
      pen.lineWidth=2;pen.strokeStyle=color;pen.stroke()
      pen.beginPath();pen.arc(x,y,r*.4,0,Math.PI*2);pen.fillStyle=color;pen.fill()
    }
    for(const l of view.land.plan.landmarks){
      if(l!==active)mark(project(...l.p),l.p!==l.home?'#7cf0c1':'#ffc276',7)
    }
    if(active){
      const destination=session.drag?.marker&&p&&session.drag.moved
      const pt=project(...(destination?p:active.p))
      const valid=!destination||view.land.movable(p,active.id)
      if(destination){
        pen.lineWidth=2;pen.setLineDash([5,4]);pen.strokeStyle='#fff'
        pen.beginPath();pen.moveTo(...project(...active.p));pen.lineTo(...pt);pen.stroke();pen.setLineDash([])
      }
      const color=valid?'#ffd48e':'#ff8067'
      mark(pt,color,10)
      const label=valid?labels[active.role]:'Choose open land'
      pen.font='600 14px Inter, sans-serif'
      const width=pen.measureText(label).width+22,left=clamp(pt[0]-width/2,5,view.W-width-5),top=pt[1]<51?pt[1]+16:pt[1]-47
      pen.fillStyle='#172331';pen.beginPath();pen.roundRect(left,top,width,28,7);pen.fill()
      pen.fillStyle=color;pen.fillText(label,left+11,top+19)
    }
    pen.restore()
    return active
  }
  function projector(plan){
    return plan?.previewHeight?(x,z)=>project(x,z,plan.previewHeight):project
  }
  const vector=new T.Vector3()
  function project(x,z,height){
    if(typeof height!=='function')height=view.land.elevation
    const v=vector.set(x,height(x,z)+.025,z).project(view.cam)
    return [(1+v.x)*view.W/2,(1-v.y)*view.H/2]
  }
  function strokeWeight(){
    return mode.tool==='Road'?roadWeight(mode.widths.Road):riverWeight(mode.widths.River)
  }
  function badge([x,y],label,reason,art='',pad=24){
    const text=reason||label
    if(hint.lastElementChild.textContent!==text||hint.art!==art){
      hint.lastElementChild.textContent=text
      hint.firstElementChild.innerHTML=art
      hint.art=art
    }
    hint.hidden=false
    hint.classList.toggle('blocked',!!reason)
    const w=hint.offsetWidth,h=hint.offsetHeight
    const palette=$('palette')
    const edge=palette.hidden||view.mobile.matches?5:palette.getBoundingClientRect().right+6
    const left=clamp(x-w/2,edge,view.W-w-5)
    let top=y-pad-h
    if(top<84)top=y+pad
    hint.style.left=left+'px'
    hint.style.top=clamp(top,4,view.H-h-5)+'px'
  }
  const pickPaths=pathPicker()
  const pathHits=p=>pickPaths(view.land,p,session.drag?.removed)

  function showErasure(){
    const removed=session.drag?.removed
    if(!removed?.size||mode.erasing==='Farmland')return
    pen.save()
    pen.strokeStyle='#ff775d'
    pen.lineWidth=3
    pen.lineJoin='round'
    pen.beginPath()
    for(const item of removed){
      if(mode.erasing==='Paths'){
        pen.moveTo(...project(...item.points[0]))
        for(const p of item.points)pen.lineTo(...project(...p))
      }else if(mode.erasing==='Places'){
        if(item[5]){
          pen.moveTo(...project(...item[5][0]))
          for(const p of item[5])pen.lineTo(...project(...p))
          pen.closePath()
        }
        else{
          const [x,y]=project(item[0],item[1])
          const r=distance([x,y],project(item[0]+radiusOf(item),item[1]))
          pen.moveTo(x+r,y)
          pen.arc(x,y,r,0,Math.PI*2)
        }
      }
    }
    pen.stroke()
    pen.restore()
  }
  function scheduleHover(x,y){
    if(mode.tool==='Move')return
    if(pendingHover)cancelAnimationFrame(pendingHover)
    pendingHover=requestAnimationFrame(()=>{
      pendingHover=null
      if(view.land.pending&&mode.tool!=='Terrain')return
      if(mode.moving())canvas.style.cursor=markers([x,y])?'grab':'default'
      else hover(x,y)
    })
  }
  function hover(x,y){
    const p=view.hit(x,y)
    if(!p){clear();badge([x,y],'','Outside the map');return}
    cursor(p,[x,y])
  }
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
      const sample=regionSample(item)
      current.preview=sample
      if(sample.reason){badge(end,'',sample.reason);return}
      const [x,z]=path[0]
      sketch(pen,sample.plan??sample,projector(sample.plan),distance(project(x,z),project(x+1,z)))
      outline(sample.site?.[5]??path,'#b0ffd4')
      badge(end,regionLabel(sample))
    },180)
  }
  function regionLabel({fields,farms,plan,site,joined}){
    if(plan)return (joined.length?'Expanded ':'')+site[2]+' · '+plan.lots.length+' buildings'+(site[6]?.valley?' · Valley':'')+(site[3]?' · Walled':'')
    const noun=mode.ruralKind.toLowerCase()
    return fields.length+' '+noun+(fields.length===1?'':'s')+(farms.length?' · '+farms.length+' farmhouse'+(farms.length===1?'':'s'):'')
  }
  function regionSample(item){
    if(mode.towns())return proposeTown(session.map,view.land,item[3],mode.settlement,mode.walls,mode.carveValley)
    if((session.map.rural?.length??0)>=ruralLimit)return {reason:'Farm brush limit reached'}
    return view.land.previewRegion(item)
  }
  function roadAt(p){
    const hit=view.land.network.nearest(p,.19)
    return hit&&hit.d<.07+hit.road.width*.6?hit.road:null
  }
  function segmentIndex(p,q,r){
    const [x,z]=center(q,r)
    return segmentAt(p[0]-x,p[1]-z)
  }
  function segmentCursor(p,mouse){
    const [q,r]=hex(...p),[x,z]=center(q,r)
    const index=segmentIndex(p,q,r)
    const edit=brush(q,r,0).length?editCell(session.map,key(q,r),mode.biome,mode.removeFeature,mode.category,index):{reason:'Outside the map'}
    const color=edit.reason||mode.removeFeature?'#ff947c':edit.same?'#ffce8e':'#afffc7'
    if(mouse){
      const verb=session.drag?.mode==='edit'&&!mode.removeFeature?'Painted':edit.same?'Already painted':(mode.removeFeature?'Remove ':'Add ')+mode.terrainName(mode.biome).toLowerCase()
      badge(mouse,verb+' · 1/7 hex',edit.reason,'',session.drag?.positioning?78:34)
    }
    pen.save()
    pen.lineJoin='round'
    // Follow the terrain between corners, including steep slopes.
    function trace(poly){
      pen.beginPath()
      let a=poly.at(-1)
      for(const b of poly){
        for(let i=1;i<=6;i++){
          const t=i/6
          pen.lineTo(...project(x+a[0]*(1-t)+b[0]*t,z+a[1]*(1-t)+b[1]*t))
        }
        a=b
      }
      pen.closePath()
    }
    pen.shadowColor='#132538';pen.shadowBlur=2
    pen.lineWidth=1;pen.strokeStyle='#f1fcff88'
    for(const poly of segments){trace(poly);pen.stroke()}
    trace(segments[index])
    pen.fillStyle=color+'66';pen.fill()
    pen.lineWidth=3.5;pen.strokeStyle='#14243899';pen.stroke()
    pen.lineWidth=2;pen.strokeStyle=color;pen.stroke()
    pen.restore()
  }
  function cursor(p,mouse){
    clear()
    pen.shadowBlur=0
    if(mode.tool==='Erase')showErasure()
    if(p&&mode.segmentMode()){segmentCursor(p,mouse);return}
    if(mode.regionMode()){
      if(session.drag?.samples)drawRegion()
      else if(mouse)badge(mouse,'Drag to outline '+(mode.towns()?mode.settlement.toLowerCase():mode.ruralKind==='Field'?'fields':'orchards'))
      return
    }
    let snapped
    if(mode.tool==='Road'&&mode.resurfacing){
      const road=session.drag?.targetRoad??(p&&roadAt(p))
      if(road&&p){
        pen.lineWidth=Math.max(3,distance(project(p[0],p[1]),project(p[0]+road.width,p[1])))
        pen.strokeStyle=styles[mode.roadKind].colors[2]
        pen.lineCap=pen.lineJoin='round'
        pen.globalAlpha=.8
        pen.beginPath()
        for(const v of road.samples)pen.lineTo(...project(v.x,v.z))
        pen.stroke()
        pen.globalAlpha=1
      }
      if(mouse)badge(mouse,road?'Apply '+styles[mode.roadKind].name:'Select a road')
      return
    }
    if(mode.tool==='Road'&&p){
      snapped=view.land.network.snap(p)
      if(snapped)p=snapped
    }
    if(session.drag?.path?.points.length>1){
      const [x,z]=session.drag.last
      const a=project(x,z),b=project(x+strokeWeight(),z)
      pen.lineWidth=Math.max(1,distance(a,b))
      pen.lineCap=pen.lineJoin='round'
      pen.strokeStyle=mode.tool==='Road'?styles[mode.roadKind].colors[2]:'#42bce0'
      pen.beginPath()
      for(const v of session.drag.path.points)pen.lineTo(...project(...v))
      if(mode.tool==='Road'){
        const w=pen.lineWidth,ink=pen.strokeStyle
        pen.lineWidth=w+3;pen.strokeStyle='#59341fab';pen.stroke()
        pen.lineWidth=w;pen.strokeStyle=ink
      }
      pen.stroke()
    }
    if(mode.tool==='Road'&&session.drag?.start){
      const [x,y]=project(...session.drag.start)
      pen.fillStyle='#ffb059';pen.strokeStyle='#352416';pen.lineWidth=2
      pen.beginPath();pen.arc(x,y,5,0,2*Math.PI);pen.fill();pen.stroke()
    }
    if(mouse&&describePoint(p,mouse,snapped))return
    drawBrush(p,mouse,snapped)
  }
  function drawBrush(p,mouse,snapped){
    if(snapped){
      const [x,y]=project(...p)
      pen.beginPath();pen.arc(x,y,8,0,2*Math.PI)
      pen.lineWidth=4;pen.strokeStyle='#182633';pen.stroke()
      pen.lineWidth=2;pen.strokeStyle='#ffcd78';pen.stroke()
      return
    }
    if(mode.tool==='Erase'&&mode.erasing==='Farmland'&&!mouse)return
    if(mode.farming()&&session.drag?.plots){
      for(const f of session.drag.plots)sketch(pen,f,project,distance(project(...f.p),project(f.p[0]+1,f.p[1])))
      return
    }
    if(!p||mode.tool==='Move')return
    pen.strokeStyle=mode.tool==='Erase'?'#ff8463':mouse?'#afffc7':'#fff5ce'
    pen.fillStyle=mode.tool==='Erase'?'#fe674950':mode.tool==='Terrain'?(mode.category==='Features'&&mode.removeFeature?'#ff8463':surfaces[mode.biome]?.tint??'#ff662a')+'99':'#fff4b941'
    pen.lineWidth=2;pen.shadowColor='#123a5599';pen.shadowBlur=3
    const isHex=mode.tool==='Terrain'||mode.tool==='Erase'&&mode.erasing==='Terrain'
    const tiles=isHex?brush(...hex(...p),mode.radius):[p]
    for(let t of tiles){
      if(mode.tool==='Terrain'&&mode.category==='Features'&&editCell(session.map,key(...t),mode.biome,mode.removeFeature).reason)continue
      pen.beginPath()
      const [x,z]=isHex?center(...t):t
      for(let j=0;j<36;j++){
        let a=Math.PI*(j/18-1/6)
        let r=isHex?Math.cos(Math.PI/6)/Math.cos((j%6-3)*Math.PI/18):
          mode.tool==='Places'?settlementSizes[mode.settlement]:mode.tool==='Erase'?.55:strokeWeight()/2
        pen.lineTo(...project(x+r*Math.cos(a),z+r*Math.sin(a)))
      }
      pen.closePath();pen.fill();pen.stroke()
    }
  }
  function describePoint(p,mouse,snapped){
    let reason,label,art='',pad=session.drag?.positioning?78:26,proposal,trace
    const [u,v]=p
    const scale=Math.max(distance(project(u-.5,v),project(u+.5,v)),distance(project(u,v-.5),project(u,v+.5)))
    if(mode.farming()){
      const plot=proposeFarm(p)
      if(!plot.reason){
        sketch(pen,plot,project,scale)
        outline(plot.poly,'#94ffbf')
        const link=plot.to==='town'?'Town path':plot.to?'Road access':'Standalone'
        badge(mouse,mode.ruralKind+' · '+link,null,scale<175?ruralTile(mode.ruralKind):'',pad+Math.min(120,scale*plot.r*.78))
        return true
      }
      reason=plot.reason
    }else if(mode.tool==='Places'){
      proposal=placement(session.map,view.land,p,mode.settlement,mode.walls,mode.carveValley)
      p=proposal.center
      reason=proposal.reason
      if(!reason){
        const port=proposal.plan.ports[0]
        const verb=proposal.repeat?'Regenerate':proposal.old?'Update':'Place'
        label=verb+' '+(mode.walls?'walled ':'')+mode.settlement.toLowerCase()+(proposal.site[6]?.valley?' · Valley':'')+(port?port.kind==='river'?' · Pier':' · Harbor':'')
        if(scale*settlementSizes[mode.settlement]<36)art=placeTile(mode.settlement)
        pad+=Math.min(142,scale*settlementSizes[mode.settlement]*.82)
      }
    }else if(mode.tool==='Terrain'||mode.tool==='Erase'&&mode.erasing==='Terrain'){
      const cells=brush(...hex(...p),mode.radius)
      const id=mode.tool==='Erase'?7:mode.biome
      const edits=cells.map(c=>editCell(session.map,key(...c),id,mode.removeFeature,mode.tool==='Terrain'?mode.category:'Coast'))
      const valid=edits.filter(e=>!e.reason)
      const same=edits.every((e,i)=>e.reason||e.same&&!(id===7&&view.land.hasIslet(...cells[i])))
      if(!cells.length)reason='Outside the map'
      else if(!valid.length)reason=edits[0].reason
      else if(same&&(mode.tool==='Erase'||mode.radius>0))reason=mode.tool==='Erase'?'No terrain here':'Already '+brushNames[id].toLowerCase()
      const verb=same?'Regenerate ':mode.category==='Features'?(mode.removeFeature?'Remove ':'Add '):'Paint '
      label=mode.tool==='Erase'?'Erase terrain':verb+mode.terrainName(id).toLowerCase()
      if(!reason&&mode.tool==='Terrain')art=tile(id,mode.category==='Features')
      pad+=Math.min(115,scale*.72)
    }else if(mode.tool==='River'&&mode.spring){
      trace=view.land.previewSpring(p,mode.widths.River)
      if(!trace)reason='Choose higher ground away from water'
      label='Place spring'
    }else if(mode.tool==='Road'||mode.tool==='River'){
      if(mode.tool==='Road'&&mode.routing&&!view.land.roads().accessible(p))reason='Start on connected land'
      label=mode.tool==='Road'?(snapped?'Join road':styles[mode.roadKind].name):'Draw river'
      const ink=mode.tool==='Road'?styles[mode.roadKind].colors[2]:'#42bce0'
      art='<svg viewBox="0 0 42 32"><path d="M3 24 C12 -2 29 35 39 7" fill="none" stroke="'+ink+'" stroke-width="'+clamp(strokeWeight()*47,2,11)+'" stroke-linecap="round"/></svg>'
    }else if(mode.tool==='Erase'){
      if(mode.erasing==='Farmland'){
        const f=ruralHit(p)
        if(f){
          if(f.item[3]){
            for(const plot of view.land.plan.rural)if(plot.item===f.item&&!plot.reason)outline(plot.poly,'#ff9973')
          }else if(!f.reason)outline(f.poly,'#ff9973')
          badge(mouse,'Erase '+f.item[2].toLowerCase()+(f.item[3]?' region':''))
          return true
        }
        reason='No painted farmland here'
      }else if(mode.erasing==='Places'){
        const town=session.map.villages.find(v=>inSite(v,p))
        if(town?.[5]){outline(town[5],'#ff9973');badge(mouse,'Erase '+town[2].toLowerCase()+' region');return true}
        if(town){label='Erase '+(town[2]??'Village').toLowerCase();p=town.slice(0,2)}
        else reason='No settlement here'
      }else{
        const hits=pathHits(p)
        if(!hits.size)reason='No road or river here'
        else label=hits.size===1?'Erase '+[...hits][0].type.toLowerCase():'Erase '+hits.size+' paths'
      }
    }
    badge(mouse,label,reason,art,pad)
    drawProposal(p,scale,proposal,trace,reason)
    return !!(reason||proposal||trace)
  }
  function drawProposal(p,scale,proposal,trace,reason){
    pen.save()
    if(trace){
      pen.lineCap=pen.lineJoin='round'
      pen.beginPath()
      for(const part of trace){
        pen.moveTo(...project(...part[0]))
        for(let i=1;i<part.length;i++)pen.lineTo(...project(...part[i]))
      }
      pen.lineWidth=Math.max(4,scale*strokeWeight()*.65)
      pen.strokeStyle='#184971';pen.stroke()
      pen.lineWidth-=2;pen.strokeStyle='#73e4ff';pen.stroke()
    }
    if(proposal?.plan)sketch(pen,proposal.plan,projector(proposal.plan),scale)
    pen.restore()
    if(reason||proposal||trace){
      const [a,b]=project(...p)
      pen.save()
      pen.beginPath()
      if(proposal?.old?.[5]){
        for(const q of proposal.old[5])pen.lineTo(...project(...q))
        pen.closePath()
      }else if(proposal){
        const r=settlementSizes[mode.settlement]
        for(let i=0;i<48;i++){
          const t=i*Math.PI/24
          pen.lineTo(...project(p[0]+r*Math.cos(t),p[1]+r*Math.sin(t)))
        }
        pen.closePath()
      }else pen.arc(a,b,9,0,Math.PI*2)
      pen.lineWidth=3.5;pen.strokeStyle='#162939bb';pen.stroke()
      pen.lineWidth=2;pen.strokeStyle=reason?'#ff947c':'#93ffbf';pen.stroke()
      if(reason){
        pen.fillStyle='#ef524842';pen.fill()
        pen.beginPath()
        for(const sign of [-1,1]){pen.moveTo(a-5,b-sign*5);pen.lineTo(a+5,b+sign*5)}
        pen.strokeStyle='#fff';pen.stroke()
      }
      pen.restore()
      return true
    }
  }
  return {clear,hover,cursor,pickMarker,markers,drawRegion,tracePointer,regionItem,regionSample,regionLabel,proposeFarm,ruralHit,pathHits,roadAt,segmentIndex,scheduleHover}
}
