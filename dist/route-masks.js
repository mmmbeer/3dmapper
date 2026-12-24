import {trace,stroke} from './map-pen.js'

// A symbol stands upright at its map position. Only ink farther from the
// viewer than that position should be cut out by the symbol's silhouette.
export function routeMasks({width,height}){
  const cell=64,cols=Math.ceil(width/cell),rows=Math.ceil(height/cell)
  const bins=new Map(),vents=new Map()
  function visit(left,top,right,bottom,fn){
    const x0=Math.max(0,Math.floor(left/cell)),x1=Math.min(cols-1,Math.floor(right/cell))
    const y0=Math.max(0,Math.floor(top/cell)),y1=Math.min(rows-1,Math.floor(bottom/cell))
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)fn(y*cols+x)
  }
  // Capture the artist's local transform, including any mirroring, while
  // drawing the symbol. No pixel readback or second full-size canvas.
  function add(c,{x,y,size,rise,front,vent,ridge},outline,lip){
    if(vent&&lip)vents.set(vent,lip)
    if(front===undefined)return
    const w=size*(rise?1.2:1.1),h=(rise||size)*1.25
    const mask={left:x-w,right:x+w,top:y-h,bottom:y+size*(ridge?.8:.2),front,outline,transform:c.getTransform()}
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
  function clip(c,masks){
    // Intersect separate inverse clips. One even-odd path for all the
    // symbols would expose routes wherever two mountains overlap.
    for(const mask of masks){
      const {outline,transform}=mask
      // Transform curved canopies and hills into the same coordinates
      // as the outer rectangle, just like the polygon silhouettes.
      if(typeof outline==='function'&&transform?.inverse){
        if(!mask.path){
          const local=new Path2D()
          outline(local)
          mask.path=new Path2D()
          mask.path.rect(0,0,width,height)
          mask.path.addPath(local,c.getTransform().inverse().multiply(transform))
        }
        c.clip(mask.path,'evenodd')
        continue
      }
      c.beginPath()
      c.rect(0,0,width,height)
      if(typeof outline==='function'){
        c.save();c.setTransform(transform);outline(c);c.restore()
      }else{
        // Keep the inverse rectangle and symbol in one coordinate system.
        // Switching the current transform mid-path can clip entire bridges
        // even when the symbol covers only the far bank.
        if(!mask.plate){
          const m=c.getTransform()?.inverse?.().multiply(transform)
          mask.plate=m?outline.map((_,i)=>{
            const x=outline[i-i%2],y=outline[i-i%2+1]
            return i%2?m.b*x+m.d*y+m.f:m.a*x+m.c*y+m.e
          }):outline
        }
        const points=mask.plate
        c.moveTo(points[0],points[1])
        for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
      }
      c.clip('evenodd')
    }
  }
  // Paint each band across all runs before the next one. Otherwise a
  // round cap on the casing covers the center at each change of depth.
  function paint(c,points,bands){
    const sections=runs(points,bands[0][1]/2)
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
  function lava(c,points,bands){
    const source=points[0],lip=vents.get(source?.vent)
    // Start at the fitted crater, preserving the downhill drop from
    // the original source even when the summit moved below its rim.
    if(lip)points=points.map(p=>p.cone?{...p,
      x:p.x+(lip.x-p.x)*p.cone,
      y:p.y+(lip.y-source.y)*p.cone}:p)
    paint(c,points,bands)
  }
  return {add,behind,runs,clip,paint,lava}
}
