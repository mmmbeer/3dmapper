import {drawingLine} from './terrain-lines.js'
import {traceLine,commitLine} from './line-tool.js'
import {landscapes} from './landscape-brushes.js'
import {drawnRoad,resurface,styles} from './roads.js'
import {distance} from './landmarks.js'
import {hex,brush,key,center,reroll} from './world.js'
import {editCell,paintCell,rerollFeature} from './layers.js'
import {toast} from './editor-dom.js'
import {spacing as farmSpacing} from './rural.js'
import {placement} from './placement.js'
import {intersectsSite} from './outlines.js'
import {segmentDistance} from './picking.js'
import {radiusOf,siteFloor} from './biomes.js'
import {applyTown} from './expansion.js'

export function createStroke(session,mode,view,overlay,store,canvas,select){
  function solveStroke(request,count,end,final,solve){
    const drag=session.drag
    const id=drag.request=(drag.request??0)+1
    drag.previewAt=performance.now()
    function accept(points){
      if(session.drag!==drag||drag.request!==id)return
      drag.previewCount=count
      drag.previewEnd=end
      drag.path.points=points??[]
    }
    if(final||drag.reused||!view.land.preview?.(request,points=>{
      if(session.drag!==drag||drag.request!==id)return
      accept(points)
      overlay.cursor(drag.last)
    }))accept(solve())
  }
  function planRoad(p,final=false){
    if(!session.drag.start){
      session.drag.start=view.land.network.snap(p)||p
      session.drag.samples=[session.drag.start]
      session.drag.path={type:'Road',fine:true,kind:mode.roadKind,width:mode.widths.Road,points:session.drag.samples}
      if(mode.routing)session.drag.path.routed=true
      else session.drag.path.linear=true
      return
    }
    if(!final)session.drag.samples.push(p)
    if(!mode.routing){
      if(final)session.drag.path.points=drawnRoad(session.drag.samples,p,view.land.network.snap(p)||p)
      return
    }
    if(!final&&performance.now()-session.drag.previewAt<65)return
    if(final&&session.drag.previewCount===session.drag.samples.length&&distance(p,session.drag.previewEnd)===0)return
    const target=view.land.network.snap(p)||p
    // Snapped endpoints on the same road normally mean a retrace. Allow
    // a deliberately drawn detour that leaves and rejoins that same road.
    session.drag.reused=view.land.network.sameRoad(session.drag.start,target)&&
      session.drag.samples.every(v=>view.land.network.nearest(v,.45))
    const guide=session.drag.samples.slice()
    if(guide.length>1&&distance(guide.at(-1),p)<.065)guide.pop()
    guide.push(target)
    solveStroke({kind:'road',guide,style:mode.roadKind},session.drag.samples.length,p,final,
      ()=>session.drag.reused?[]:view.land.roads().guidedRoute(guide,mode.roadKind))
  }
  function planValley(final=false){
    if(!final&&performance.now()-session.drag.previewAt<65)return
    if(session.drag.previewCount===session.drag.riverGuide.length)return
    const guide=session.drag.riverGuide
    solveStroke({kind:'valley',guide:guide.slice()},guide.length,null,final,()=>view.land.follow(guide))
  }
  function stroke(p){
    if(!p)return
    if(mode.regionMode())return
    const prev=session.drag.last||p
    const spacing=mode.segmentMode()?0:mode.tool==='Road' ? (mode.routing ? .065 : .012) : .09
    if(session.drag.last&&distance(p,prev)<spacing)return
    session.drag.last=p
    if(drawingLine(mode)){
      traceLine(session.drag,mode,session.map,p)
    }else if(mode.groundBrush()){
      paint(p,prev)
    }else if(mode.tool==='Road'){
      if(mode.resurfacing){
        if(!('targetRoad' in session.drag))session.drag.targetRoad=overlay.roadAt(p)
        return
      }
      planRoad(p)
      return
    }else if(mode.tool==='River'){
      if(mode.spring){
        if(session.drag.placed)return
        session.drag.placed=true
        const points=view.land.trace(p,mode.widths.River)
        if(!points){toast('Choose a spring on higher ground away from water.');return}
        session.drag.path={type:mode.tool,width:mode.widths.River,linear:true,points}
        return
      }
      if(mode.valley){
        session.drag.path??={type:mode.tool,width:mode.widths.River,linear:true,points:[]}
        session.drag.riverGuide??=[]
        session.drag.riverGuide.push(p)
        planValley()
        return
      }
      if(!session.drag.path)session.drag.path={type:mode.tool,width:mode.widths[mode.tool],points:[]}
      session.drag.path.points.push(p)
      return // Preview on the overlay until release.
    }else if(mode.farming()){
      const step=farmSpacing[mode.ruralKind]
      const start=session.drag.stamp??p
      const len=distance(start,p)
      if(session.drag.stamp&&len<step)return
      const n=session.drag.stamp?Math.floor(len/step):1
      for(let i=1;i<=n;i++){
        const t=len?i*step/len:1
        const q=[start[0]+(p[0]-start[0])*t,start[1]+(p[1]-start[1])*t]
        session.drag.stamp=q
        const plot=overlay.proposeFarm(q)
        if(plot.reason){
          if(!session.drag.moved)toast(plot.reason+'.')
          continue
        }
        ;(session.drag.plots??=[]).push(plot)
      }
      return
    }else if(mode.tool==='Places'){
      if(session.drag.placed)return
      session.drag.placed=true
      const {old,site,repeat,reason}=placement(session.map,view.land,p,mode.settlement,mode.walls,mode.carveValley,mode.levelTerrain)
      if(reason){toast(reason+'.');return}
      if(old)session.map.villages[session.map.villages.indexOf(old)]=site
      else session.map.villages.push(site)
      if(old)toast(repeat?mode.settlement+' regenerated.':mode.settlement+' updated'+(mode.walls?' with walls.':'.'))
    }else if(mode.tool==='Erase'){
      erase(p,prev)
    }
  }
  // Keep picking against the stroke's original mesh. Accumulate all
  // samples and rebuild the selected layer only after pointer release.
  function erase(p,prev){
    const removed=session.drag.removed??=new Set()
    if(mode.erasing==='Farmland'){
      const plot=overlay.ruralHit(p)
      if(plot)removed.add(plot.item)
    }else if(mode.erasing==='Paths'){
      for(const path of overlay.pathHits(p))removed.add(path)
    }else{
      for(const v of session.map.villages){
        if(removed.has(v))continue
        if(v[5]?intersectsSite([prev,p],v,.04):segmentDistance(v,prev,p)<=radiusOf(v))removed.add(v)
      }
    }
  }
  function applyErasure(removed){
    const layer={Paths:'paths',Places:'villages',Farmland:'rural'}[mode.erasing]
    const map=session.map
    map[layer]=map[layer].filter(item=>!removed.has(item))
    if(layer==='rural'&&!map.rural.length)delete map.rural
  }

  function paint(p,prev){
    const small=mode.segmentMode(),seen=session.drag.stamps??=new Set()
    const changes=[],id=mode.brushId(),n=Math.max(1,Math.ceil(distance(prev,p)*(small?28:2.5)))
    for(let i=1;i<=n;i++){
      const point=[prev[0]+(p[0]-prev[0])*i/n,prev[1]+(p[1]-prev[1])*i/n]
      const [q,r]=hex(...point)
      for(const [a,b] of brush(q,r,small?0:mode.radius,session.map)){
        const k=key(a,b),index=small?overlay.segmentIndex(point,q,r):undefined
        const stamp=small?k+':'+index:k
        if(seen.has(stamp))continue
        seen.add(stamp)
        // Explicit water over a derived island keeps it submerged on reload.
        const submerge=id===7&&view.land.hasIslet(a,b)
        const edit=editCell(session.map,k,id,mode.removing(),mode.brushLayer(),index,mode.peakLevel,mode.flowLimit,mode.landscapeLevels)
        if(edit.reason)continue
        if(id===22&&!mode.removing()&&!edit.same)edit.f.erupted=Date.now()
        const old=session.map.cells[k]??7
        const depthOnly=[7,18,19].includes(old)&&[7,18,19].includes(id)&&
          !session.map.features?.[k]&&!session.map.variants?.[k]&&!edit.reset
        if(!paintCell(session.map,k,edit,submerge)){
          if(mode.tool==='Terrain'&&!mode.removing()&&edit.same){
            if(mode.brushLayer()==='Features'||id===51){
              ;(session.drag.repeats??=[]).push({cell:[a,b],id,index})
            }else if(!mode.radius&&!session.drag.firstCell)session.drag.repeats=[{cell:[a,b]}]
          }
          session.drag.firstCell=true
          continue
        }
        session.drag.firstCell=true
        session.drag.bedOnly=!!edit.bedOnly&&session.drag.bedOnly!==false
        session.drag.depthOnly=depthOnly&&session.drag.depthOnly!==false
        changes.push([a,b])
      }
    }
    if(!changes.length)return
    const drag=session.drag
    ;(drag.dirty??=[]).push(...changes)
    clearTimeout(drag.sceneryTimer)
    if(drag.frame!=null)return
    drag.frame=requestAnimationFrame(()=>{
      drag.frame=null
      if(session.drag!==drag)return
      flushGround(drag,true)
      if(drag.regenerated)return
      // Regenerate the expensive vegetation preview only on a pause.
      drag.sceneryTimer=setTimeout(()=>{
        if(session.drag!==drag)return
        if(view.land.background){
          view.land.paths(session.map.paths)
          drag.regenerated=true
        }else view.land.scenery()
        view.redraw(true)
      },180)
    })
  }
  function flushGround(drag,live=false){
    const changes=drag.dirty
    if(!changes?.length)return
    drag.dirty=[]
    if(drag.bedOnly&&view.land.paintBed?.(session.map)){
      drag.regenerated=true
      if(live)view.redraw(true)
      return
    }
    if(drag.depthOnly&&view.land.paintDepth?.(session.map,changes)){
      drag.regenerated=true
      if(live)view.redraw(true)
      return
    }
    drag.depthOnly=false
    drag.regenerated=false
    // A nearby unpainted settlement may have to be removed before saving
    // the stroke. Only that edit requires an immediate elevation sample.
    const affected=v=>!v[5]&&changes.some(c=>distance(center(...c),v)<2.7)
    const check=!landscapes[mode.brushId()]&&!mode.clearingForest()&&!mode.segmentMode()&&session.map.villages.some(affected)
    const redraw=()=>view.redraw()
    if(view.land.background&&check){
      const elevation=view.land.settlementGround(session.map)
      session.map.villages=session.map.villages.filter(v=>!affected(v)||elevation(v[0],v[1])>=siteFloor)
    }
    if((!check||view.land.background)&&view.land.brushGround?.(session.map,live?redraw:null))return
    view.land.ground(session.map,changes)
    if(check)session.map.villages=session.map.villages.filter(v=>!affected(v)||view.land.elevation(v[0],v[1])>=siteFloor)
    if(live)redraw()
  }
  function commitRegion(drag){
    const item=overlay.regionItem()
    const sample=drag.preview??(item?overlay.regionSample(item):{reason:'Drag around a larger area'})
    if(sample.reason)toast(sample.reason+'.')
    else if(sample.site){
      applyTown(session.map,sample)
      toast(overlay.regionLabel(sample))
    }else{
      ;(session.map.rural??=[]).push(sample.item)
      toast('Planted '+overlay.regionLabel(sample)+'.')
    }
  }
  function rerollCells(drag){
    const cells=[]
    for(const {cell,id,index} of drag.repeats){
      const k=key(...cell)
      if(id)rerollFeature(session.map,k,id,index)
      else{
        reroll(session.map,k)
        const f=session.map.features?.[k]
        if(f?.volcano)f.erupted=Date.now()
      }
      cells.push(cell)
    }
    if(drag.repeats.every(({cell,id})=>id&&id!==51&&session.map.features?.[key(...cell)]?.bed)&&view.land.paintBed?.(session.map)){
      drag.regenerated=true
      return
    }
    if(!view.land.brushGround?.(session.map))view.land.ground(session.map,cells)
  }
  function moveMarker(drag){
    const p=drag.destination,id=drag.marker.id
    if(view.land.movable(p,id)){
      if(distance(p,drag.marker.home)<.05){if(session.map.moves)delete session.map.moves[id]}
      else (session.map.moves??={})[id]=p
    }else toast('Choose open land away from routes and buildings.')
  }
  function applySurface(drag){
    if(!drag.targetRoad)toast('Click a road to change its surface.')
    else if(resurface(session.map.paths,drag.targetRoad,mode.roadKind))toast('Applied '+styles[mode.roadKind].name+'.')
    else toast('Road already uses this surface.')
  }
  function commitRoute(drag){
    if(drag.start)planRoad(drag.last,true)
    if(drag.riverGuide)planValley(true)
    if(drag.reused)toast('Already part of this road.')
    else if(drag.riverGuide?.length>1&&drag.path.points.length<2)toast('No valley connects these points. Try another outlet or use Draw.')
    else if(drag.path.points.length<2)toast(drag.start&&mode.routing?'Drag between two points on connected land.':'Drag to draw a '+mode.tool.toLowerCase()+'.')
    else store.appendPaths([drag.path])
  }
  function refreshScene(drag){
    const current=store.snapshot()
    if(current===drag.before)return
    if(mode.farming()||mode.moving()||mode.tool==='Erase'&&mode.erasing==='Farmland'){
      view.land.refreshPlaces()
    }else if(!drag.regenerated){
      view.land.paths(session.map.paths)
      view.land.scenery()
    }
    view.redraw(true)
    store.commit(drag.before,current)
  }
  function commitStroke(drag){
    if(drag.line||drag.lineTarget){
      const reason=commitLine(drag,session.map,view.land)
      if(reason){toast(reason);return}
      const line=drag.lineTarget??session.map.terrainLines.at(-1)
      if(view.land.paintBedLine?.(session.map,line))drag.regenerated=true
      else if(!view.land.brushGround?.(session.map))view.land.ground(session.map)
    }
    flushGround(drag)
    if(drag.removed?.size)applyErasure(drag.removed)
    if(drag.plots?.length)(session.map.rural??=[]).push(...drag.plots.map(plot=>plot.item))
    if(mode.regionMode()&&drag.samples)commitRegion(drag)
    if(drag.repeats&&!drag.moved&&store.snapshot()===drag.before)rerollCells(drag)
    if(drag.marker&&drag.moved)moveMarker(drag)
    if('targetRoad' in drag)applySurface(drag)
    if(drag.path)commitRoute(drag)
    refreshScene(drag)
  }
  function finish(cancel=false){
    const {drag}=session
    if(!drag)return
    if(drag.labelDrag)return session.labels.finish(cancel)
    clearTimeout(drag.previewTimer)
    clearTimeout(drag.sceneryTimer)
    if(drag.frame!=null)cancelAnimationFrame(drag.frame)
    if(drag.before){
      if(!cancel)commitStroke(drag)
      else if(store.snapshot()!==drag.before)store.restore(JSON.parse(drag.before))
    }
    const refresh=mode.moving()&&session.drag.marker
    session.drag=null;overlay.clear();canvas.style.cursor=mode.tool==='Move'||mode.moving()?'grab':'crosshair'
    if(refresh)select('Places')
  }
  return {stroke,finish}
}
