import {maskGeometry,settlementBounds} from './ink-bounds.js'
import {trace,stroke} from './map-pen.js'

// A symbol stands upright at its map position. Only ink farther from the
// viewer than that position should be cut out by the symbol's silhouette.
export function routeMasks({width,height}){
  const cell=64,cols=Math.ceil(width/cell),rows=Math.ceil(height/cell)
  const bins=new Map(),vents=new Map()
  const sections=new WeakMap()
  let complete=false,inverse,reaches
  function finish(){
    complete=true
    // Only intersecting silhouettes survive in the prepared stroke lists.
    bins.clear();vents.clear()
  }
  function visit(left,top,right,bottom,fn){
    const x0=Math.max(0,Math.floor(left/cell)),x1=Math.min(cols-1,Math.floor(right/cell))
    const y0=Math.max(0,Math.floor(top/cell)),y1=Math.min(rows-1,Math.floor(bottom/cell))
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)fn(y*cols+x)
  }
  // Capture the artist's local transform, including any mirroring, while
  // drawing the symbol. No pixel readback or second full-size canvas.
  function add(c,{x,y,size,rise,front,vent,ridge},outline,lip){
    if(complete)return
    if(vent&&lip)vents.set(vent,lip)
    if(front===undefined)return
    const w=size*(rise?1.2:1.1),h=(rise||size)*1.25
    const mask={width,height,left:x-w,right:x+w,top:y-h,bottom:y+size*(ridge?.8:.2),front,outline,transform:c.getTransform()}
    visit(mask.left,mask.top,mask.right,mask.bottom,key=>{
      if(!bins.has(key))bins.set(key,[])
      bins.get(key).push(mask)
    })
  }
  function behind(a,b,pad){
    const left=Math.min(a.x,b.x)-pad,right=Math.max(a.x,b.x)+pad
    const top=Math.min(a.y,b.y)-pad,bottom=Math.max(a.y,b.y)+pad
    const masks=new Set()
    visit(left,top,right,bottom,key=>{
      for(const m of bins.get(key)??[]){
        if(m.right<left||m.left>right||m.bottom<top||m.top>bottom)continue
        if(m.front>Math.min(a.front,b.front))masks.add(m)
      }
    })
    // A single sample interval can cross the plane of a symbol. Split
    // there, converting world-space fractions to perspective screen space.
    const cuts=[...new Set([...masks].map(m=>m.front).filter(d=>d<Math.max(a.front,b.front)))]
    cuts.sort((u,v)=>(u-v)*Math.sign(b.front-a.front))
    const parts=[]
    let start=a
    function part(end){
      const depth=(start.front+end.front)/2
      parts.push({a:start,b:end,cover:[...masks].filter(m=>m.front>depth)})
      start=end
    }
    for(const front of cuts){
      const t=(front-a.front)/(b.front-a.front)
      const u=t*a.scale/((1-t)*b.scale+t*a.scale)
      part({x:a.x+u*(b.x-a.x),y:a.y+u*(b.y-a.y),front,visible:true})
    }
    part(b)
    return parts
  }
  function runs(points,pad){
    const parts=[]
    let run,distance=0
    for(let i=1;i<points.length;i++){
      const p=points[i-1],q=points[i]
      if(!p.visible||!q.visible){run=null;distance=0;continue}
      for(const {a,b,cover} of behind(p,q,pad)){
        if(!run||run.cover.length!==cover.length||cover.some(m=>!run.cover.includes(m))){
          run={points:[a],cover,distance}
          parts.push(run)
        }
        run.points.push(b)
        distance+=Math.hypot(b.x-a.x,b.y-a.y)
      }
    }
    return parts
  }
  // Keep the original depth splits and dash offsets. Prune unrelated
  // silhouettes only after splitting, so round caps stay in place.
  function trim(c,cover,bounds){
    if(!cover.length)return cover
    return cover.filter(mask=>{
      if(!mask.transform?.inverse)return true
      inverse??=c.getTransform().inverse()
      mask.box??=maskGeometry(mask,inverse.multiply(mask.transform))
      const b=mask.box
      return b.x0<=bounds.x1&&b.x1>=bounds.x0&&b.y0<=bounds.y1&&b.y1>=bounds.y0
    })
  }
  function nearby(c,cover,points,pad){
    if(!cover.length)return cover
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
    for(const {x,y} of points){
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
    }
    const d=pad+2
    return trim(c,cover,{x0:x0-d,x1:x1+d,y0:y0-d,y1:y1+d})
  }
  function settlement(c,seat,style){
    const {x,y,scale,place}=seat,anchor={x,y,front:place.front}
    return trim(c,behind(anchor,anchor,place.size*scale*2.1)[0].cover,settlementBounds(seat,style))
  }
  function rivers(c,segments){
    if(reaches)return reaches
    reaches=[]
    for(const {a,b,size} of segments){
      const pad=size/2+1.2
      for(const part of behind(a,b,pad)){
        part.cover=nearby(c,part.cover,[part.a,part.b],pad)
        part.size=size
        reaches.push(part)
      }
    }
    return reaches
  }
  function prepared(c,points,pad,flow=false){
    const cached=sections.get(points)
    if(cached&&cached.pad===pad&&cached.flow===flow)return cached.parts
    const parts=runs(flow?alignFlow(points):points,pad)
    for(const run of parts)run.cover=nearby(c,run.cover,run.points,pad)
    sections.set(points,{pad,flow,parts})
    return parts
  }
  function clip(c,masks){
    // Each inverse clip is separate. Combining them with even-odd fill
    // would expose a hidden road wherever two silhouettes overlap.
    for(const mask of masks){
      if(mask.transform?.inverse&&!mask.box){
        inverse??=c.getTransform().inverse()
        mask.box=maskGeometry(mask,inverse.multiply(mask.transform))
      }
      if(mask.path){c.clip(mask.path,'evenodd');continue}
      c.beginPath()
      c.rect(0,0,width,height)
      if(typeof mask.outline==='function'){
        c.save();c.setTransform(mask.transform);mask.outline(c);c.restore()
      }else{
        const points=mask.plate??mask.outline
        c.moveTo(points[0],points[1])
        for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
      }
      c.clip('evenodd')
    }
  }
  // Paint each band across all runs before the next one. Otherwise a
  // round cap on the casing covers the center at each change of depth.
  function paint(c,points,bands,flow=false){
    const sections=prepared(c,points,bands[0][1]/2,flow)
    for(const [color,width,dash] of bands)for(const run of sections){
      c.save();clip(c,run.cover)
      c.beginPath();trace(c,run.points)
      if(dash){
        c.setLineDash(dash)
        c.lineDashOffset=run.distance
      }
      stroke(c,color,width)
      c.restore()
    }
  }
  function alignFlow(points){
    const source=points[0],lip=vents.get(source?.vent)
    // Start at the fitted crater, preserving the downhill drop from
    // the original source even when the summit moved below its rim.
    if(lip)points=points.map(p=>p.cone?{...p,
      x:p.x+(lip.x-p.x)*p.cone,
      y:p.y+(lip.y-source.y)*p.cone}:p)
    return points
  }
  const lava=(c,points,bands)=>paint(c,points,bands,true)
  return {add,behind,runs,clip,paint,lava,prepared,rivers,settlement,finish}
}
