import {cutsSeabed,lineLength,lineRadius,samples} from './terrain-lines.js'
import {rand,clamp} from './world.js'
import {line,trace,stroke} from './map-pen.js'
import {mix} from './landscape-symbols.js'

// Follow both rims of a cut, but only the high edge of an escarpment.
// Keep the sea plane as the reference for the projected fjord coastline.
export function linePlate(world,project,land,within,hidden){
  const bands=[]
  for(const [id,l] of (world.terrainLines??[]).entries()){
    const {kind,strength}=l,r=lineRadius(l)
    const scarp=kind==='scarp',pass=kind==='pass',fjord=kind==='fjord'
    const marine=cutsSeabed(l)
    const pts=samples(l.points,.12)
    let length=0
    const taperStart=kind==='canyon'&&land.elevation(...pts[0])<=0
    const taperEnd=kind==='canyon'&&land.elevation(...pts.at(-1))<=0
    const run=pts.map((p,i)=>length+=i?lineLength(p,pts[i-1]):0)
    for(const sign of scarp?[l.flip?-1:1]:[-1,1]){
      let band
      for(let i=0;i<pts.length;i++){
        const [x,z]=pts[i],a=pts[Math.max(0,i-2)],b=pts[Math.min(pts.length-1,i+2)]
        const d=lineLength(a,b)
        if(d<1e-6){band=null;continue}
        const u=(a[1]-b[1])/d*sign*r,v=(b[0]-a[0])/d*sign*r
        const jitter=rand(i,sign,id+world.seed)
        const fade=clamp(Math.min(run[i],length-run[i])/(.82*r))
        const waviness=Math.sin(run[i]*5+sign*3+id)*.05+.12*(jitter-.5)
        const rim=(scarp?-.1:fjord?.89:pass?.77:.68)+waviness
        const base=scarp?.31:fjord?.54:pass?.38:.21
        const foot=rim+(base-rim)*(.08+.92*fade)*(.8+.3*jitter)
        const at=t=>{
          const X=clamp(x+u*t,-31.95,31.95),Z=clamp(z+v*t,-31.95,31.95)
          const h=land.elevation(X,Z)
          // A cut is a map footprint. Sampling the summit at one side
          // and the valley at the other stretches the wall over nearby
          // objects at low camera angles. Keep a small relief cue only.
          const plane=project(X,Z)
          const q=project(X,Z,fjord?0:clamp(h,0,.32))
          const lift=clamp(plane.y-q.y,0,12)
          return {...plane,y:plane.y-lift,h,X,Z}
        }
        // Round a submerged canyon's end before filling its deep center.
        const end=Math.min(taperStart?run[i]:Infinity,taperEnd?length-run[i]:Infinity)
        const width=Math.sqrt(1-clamp(1-end/(.76*r))**2)
        const top=at(rim*width),toe=at(foot*width)
        if((!marine&&top.h<.015)||!within(top,160)||!toe.visible){band=null;continue}
        if(!fjord&&top.h>0&&toe.h>0&&hidden?.(top.X,top.Z,top.h+.055)){
          band=null;continue
        }
        // A tight turn can reverse the inner bank. Finish this strip
        // before a fold instead of closing a polygon across the bend.
        const prev=band?.points.at(-1)
        if(prev){
          const dot=(top.x-prev.top.x)*(toe.x-prev.toe.x)+(top.y-prev.top.y)*(toe.y-prev.toe.y)
          if(dot<0&&Math.hypot(top.X-prev.top.X,top.Z-prev.top.Z)>.27)band=null
        }
        if(!band){
          band={kind,strength,land:false,water:false,points:[]}
          bands.push(band)
        }
        // Retain the entire rim through a coastline crossing. Clip the
        // two paint passes to opposite sides of the same shore contour.
        if(top.h>0||toe.h>0)band.land=true
        if(marine&&(top.h<=0||toe.h<=0))band.water=true
        // Hachures point downhill. End them before reaching the road
        // or river in the center. Shorten and break up the pass shoulders.
        const distance=Math.hypot(toe.x-top.x,toe.y-top.y)
        const limit=(pass?5:scarp?10:8)+strength*2
        const t=(.47+.46*jitter)*(.35+.65*fade)*Math.min(1,limit/Math.max(.01,distance))
        const tip={x:top.x+(toe.x-top.x)*t,y:top.y+(toe.y-top.y)*t}
        const center=kind==='canyon'?project(x,z,0):undefined
        band.points.push({top,toe,tip,jitter,center})
      }
    }
  }
  return bands.filter(b=>b.points.length>1)
}

export function seaLines(c,m,p,mono,probe){
  if(!m.terrainLines?.some(b=>b.water))return
  c.save()
  c.beginPath()
  c.rect(0,0,m.width,m.height)
  for(const ring of m.sea)trace(c,ring,true)
  c.clip('evenodd')
  lineInk(c,m.terrainLines,p,mono,probe,true)
  c.restore()
}

export function lineInk(c,bands,p,mono,probe,water=false){
  if(!bands?.length)return
  c.save()
  c.lineCap=c.lineJoin='round'
  for(const band of bands){
    if(water ? !band.water : band.land===false)continue
    const {kind,strength,points}=band
    const pass=kind==='pass',scarp=kind==='scarp',fjord=kind==='fjord'
    const ink=water?(probe?p.wave:mono?p.ink:mix(p.wave,p.ink,.32)):
      probe?p.stone:mono?p.ink:mix(p.ink,p.stone,.36)
    const face=water?(probe?p.deep:mono?p.ink:mix(p.sea,p.deep,.52+.13*strength)):
      probe?p.stone:mono?p.paper:mix(p.paper,pass?p.hill:p.stone,pass?.16:fjord?.28:.23+.05*strength)
    const rim=points.map(q=>q.top),floor=points.map(q=>q.toe).reverse()
    c.beginPath();trace(c,[...rim,...floor],true)
    if(water&&!probe)c.globalAlpha=mono?.08:.4
    c.fillStyle=face;c.fill()
    // Join both walls at the centerline with a deeper wash.
    if(water&&kind==='canyon'){
      c.beginPath();trace(c,[...floor,...points.map(q=>q.center)],true)
      if(!probe)c.globalAlpha=mono?.12:.62
      c.fillStyle=mono?p.ink:p.deep;c.fill()
    }
    if(water&&!probe)c.globalAlpha=mono?.63:.85
    c.beginPath();trace(c,rim)
    if(water)c.setLineDash([5,2.5])
    else if(pass)c.setLineDash([4,4])
    stroke(c,ink,pass?.9:scarp?1.8:1.32)
    c.setLineDash([])
    if(kind==='canyon'&&!water){
      c.beginPath();trace(c,floor);stroke(c,ink,.78)
    }
    for(let i=1;i<points.length;i++){
      const {top,tip,jitter}=points[i],prev=rim[i-1]
      if(pass&&(i+(band.start??0))%2||fjord&&jitter<.17)continue
      const dx=top.x-prev.x,dy=top.y-prev.y
      const n=clamp(Math.round(Math.hypot(dx,dy)/(pass?9:6)),1,9)
      for(let j=0;j<n;j++){
        const t=j/n,q=points[i-1].tip
        const x=top.x-dx*t,y=top.y-dy*t
        const f=j?.48+.44*rand(j,i,39):1
        const X=x+(tip.x+(q.x-tip.x)*t-x)*f,Y=y+(tip.y+(q.y-tip.y)*t-y)*f
        if(Math.hypot(X-x,Y-y)<1.2)continue
        line(c,[x,y,(x+X)*.5+jitter-.5,(y+Y)*.5-.42,X,Y],ink,scarp&&!j?1.18:.55+.32*jitter)
      }
    }
  }
  c.restore()
}

// A long cut can go from behind a mountain to the viewer's side of it.
// Share endpoints across short depth intervals so neither bank has gaps.
export function lineLayers(bands){
  const layers=[]
  for(const band of bands??[]){
    if(band.land===false)continue
    const {points}=band
    let start=0
    for(let i=1;i<points.length;i++){
      const a=points[start].top.front,b=points[i].top.front
      if(i<points.length-1&&Math.abs(b-a)<.4)continue
      layers.push({front:(a+b)/2,band:{...band,points:points.slice(start,i+1),start}})
      start=i
    }
  }
  return layers
}
