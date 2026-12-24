import {letteringScale} from './banners.js'
// Cache a simplified world-space drawing once per dialog. All projection
// uses the new camera, including locations outside the original image.
import {contours,framing} from './regional-map.js'
import {drawGrid,hexLines,drawScale,ruler} from './print-scale.js'
import {schemes} from './map-colors.js'
import {mix} from './landscape-symbols.js'
import {clamp} from './world.js'

export function prepareDraft(map,land,shared={}){
  const {fields,n,roads}=shared.data??land.cartography()
  const point=(x,z,h)=>({x,z,h,visible:true})
  const onGround=({x,z})=>point(x,z,land.elevation(x,z))
  const coast=shared.coast??contours(n,fields.depthBelow,0,point)
  const lakes=shared.lakes??land.lakes.flatMap(l=>contours(n,fields.base,l.surface,point,l.surface,l.cells))
  // Use the full shoreline and a coarser inland mesh. Drop alternate
  // vertices on long contours before projecting them in the drag loop.
  const step=n%2===0?2:1,count=n/step
  function sample(key){
    const data=new Float32Array((count+1)**2)
    for(let j=0;j<=count;j++)for(let i=0;i<=count;i++){
      const k=(j*(n+1)+i)*step
      data[j*(count+1)+i]=fields[key][k]
    }
    return data
  }
  function band(data,threshold,height){
    return contours(count,data,threshold,point,height).map(ring=>
      ring.length<12?ring:ring.filter((_,i)=>!(i%2)))
  }
  const base=sample('base')
  const features=[
    [band(sample('arid'),.38,0),'sand'],
    [band(sample('treeCover'),.28,0),'forest'],
    [band(base,.78,.65),'hill'],
    [band(base,1.28,1.2),'stone'],
    [band(base,1.86,1.8),'snow'],
    [band(sample('snowfield'),100,0),'snow']
  ]
  const line=({samples})=>samples.filter((_,i)=>i%3===0||i===samples.length-1).map(onGround)
  const rivers=land.channels.map(({samples})=>line({samples:samples.filter(p=>p.h>.001)}))
  const places=map.villages.map(([x,z,type])=>({...onGround({x,z}),type}))
  const labels=(map.labels??[]).map(l=>({...l,...onGround(l)}))
  return {coast,lakes,features,rivers,roads:roads.map(line),places,labels}
}

function palette(options){
  if(!options.colors)return schemes.park.colors
  if(options.style!=='ink')return options.colors
  const {paper,ink}=options.colors
  const tint=t=>mix(paper,ink,t)
  return {paper,ink,coast:ink,sea:tint(.11),land:paper,forest:tint(.39),sand:tint(.13),
    hill:tint(.21),stone:tint(.52),snow:paper,river:ink,lake:tint(.17),road:ink,label:ink,roof:ink,grid:ink}
}

export function drawDraft(canvas,cache,shot,map,options){
  const {width,height,project}=framing(shot)
  const ratio=Math.min(.55,shot.W/width,shot.H/height)
  const w=Math.round(width*ratio),h=Math.round(height*ratio)
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const c=canvas.getContext('2d'),p=palette(options)
  c.save()
  c.setTransform(w/width,0,0,h/height,0,0)
  c.lineJoin=c.lineCap='round'
  c.fillStyle=p.sea;c.fillRect(0,0,width,height)
  const at=a=>project(a.x,a.z,a.h)
  function paths(lines,closed){
    c.beginPath()
    for(const points of lines){
      let start=true
      for(const a of points){
        const q=at(a)
        if(!closed&&!q.visible){start=true;continue}
        if(start)c.moveTo(q.x,q.y)
        else c.lineTo(q.x,q.y)
        start=false
      }
      if(closed)c.closePath()
    }
  }
  function stroke(color,size){c.strokeStyle=color;c.lineWidth=size;c.stroke()}
  paths(cache.coast,true)
  stroke(p.coast,4)
  c.fillStyle=mix(p.land,p.grass??p.land,.28);c.fill('evenodd')
  c.save();c.clip('evenodd')
  for(const [rings,key] of cache.features){
    if(!rings.length)continue
    paths(rings,true);c.fillStyle=p[key]+'be';c.fill('evenodd')
    if(key==='stone'||key==='hill')stroke(p.ink+'60',1.4)
  }
  paths(cache.lakes,true);c.fillStyle=p.lake;c.fill('evenodd')
  paths(cache.rivers,false);stroke(p.river,3.8)
  c.restore()
  paths(cache.roads,false)
  stroke(p.paper,4.6);c.setLineDash([7,5]);stroke(p.road,3);c.setLineDash([])
  // Skip sub-pixel hexes when a low-angle view covers a huge sea.
  const {corners}=shot
  if(options.grid&&corners.every(a=>Math.abs(a.x)<100&&Math.abs(a.z)<100))
    drawGrid(c,{grid:hexLines(project,width,height,corners)},p)
  if(cache.places.length){
    c.save()
    paths(cache.coast,true);c.clip('evenodd')
    if(cache.lakes.length){
      paths(cache.lakes,true);c.rect(0,0,width,height);c.clip('evenodd')
    }
    for(const place of cache.places){
      const q=at(place)
      if(!q.visible)continue
      c.beginPath();c.arc(q.x,q.y,clamp(q.scale*.23,5,place.type==='City'?16:10),0,Math.PI*2)
      c.fillStyle=p.roof;c.fill();stroke(p.paper,2.5)
    }
    c.restore()
  }
  if(options.labels){
    c.font='600 23px Fraunces,Georgia,serif'
    c.textBaseline='middle';c.textAlign='center'
    c.fillStyle=p.label;c.strokeStyle=p.paper;c.lineWidth=6
    for(const label of cache.labels){
      const q=at(label)
      if(!q.visible||q.x<0||q.y<0||q.x>width||q.y>height)continue
      const k=letteringScale(c,label)
      c.save();c.scale(k,k)
      c.strokeText(label.text,q.x/k,q.y/k,430);c.fillText(label.text,q.x/k,q.y/k,430)
      c.restore()
    }
  }
  if(options.frame){
    c.lineWidth=3;c.strokeStyle=p.frame??p.ink;c.strokeRect(10,10,width-20,height-20)
  }
  c.textBaseline='alphabetic'
  if(options.scale)drawScale(c,{width,height,ruler:ruler(shot,map,width,height)},p,options.frame)
  c.restore()
}

// Pointer events can arrive faster than the display. Keep only the latest
// requested frame and never queue a full paint until a gesture ends.
export function draftQueue(sketch,finish,clock=globalThis){
  let pending=null,timer=null,previous=-Infinity,dirty=false
  function cancel(){
    if(pending!==null)clock.cancelAnimationFrame(pending)
    if(timer!==null)clock.clearTimeout(timer)
    pending=timer=null
  }
  function tick(now){
    if(now-previous<1000/24){pending=clock.requestAnimationFrame(tick);return}
    pending=null;previous=now;sketch()
  }
  function settle(){
    cancel()
    if(!dirty)return
    dirty=false;finish()
  }
  function change(continuous){
    dirty=true
    if(pending===null)pending=clock.requestAnimationFrame(tick)
    if(timer!==null)clock.clearTimeout(timer)
    timer=continuous?null:clock.setTimeout(settle,160)
  }
  return {change,settle,clear(){cancel();dirty=false}}
}
