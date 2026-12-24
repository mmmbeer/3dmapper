import {lineLength,lineRadius,samples} from './terrain-lines.js'
import {rand,clamp} from './world.js'
import {line,trace,stroke} from './map-pen.js'
import {mix} from './landscape-symbols.js'

// Follow both rims of a cut, but only the high edge of an escarpment.
// Keep the sea plane as the reference for the projected fjord coastline.
export function linePlate(world,project,land,within){
  const bands=[]
  for(const [id,l] of (world.terrainLines??[]).entries()){
    const {kind,strength}=l,r=lineRadius(l)
    const scarp=kind==='scarp',pass=kind==='pass',fjord=kind==='fjord'
    const pts=samples(l.points,.12)
    let length=0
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
          return {...project(X,Z,fjord?0:h),h}
        }
        const top=at(rim),toe=at(foot)
        if(top.h<.015||!within(top,160)||!toe.visible){band=null;continue}
        if(!band){
          band={kind,strength,points:[]}
          bands.push(band)
        }
        // Hachures point downhill. End them before reaching the road
        // or river in the center. Shorten and break up the pass shoulders.
        const t=(.47+.46*jitter)*(.35+.65*fade)
        const tip={x:top.x+(toe.x-top.x)*t,y:top.y+(toe.y-top.y)*t}
        band.points.push({top,toe,tip,jitter})
      }
    }
  }
  return bands.filter(b=>b.points.length>1)
}

export function lineInk(c,bands,p,mono,probe){
  if(!bands?.length)return
  c.save()
  c.lineCap=c.lineJoin='round'
  for(const {kind,strength,points} of bands){
    const pass=kind==='pass',scarp=kind==='scarp',fjord=kind==='fjord'
    const ink=probe?p.stone:mono?p.ink:mix(p.ink,p.stone,.36)
    const face=probe?p.stone:mono?p.paper:mix(p.paper,pass?p.hill:p.stone,pass?.16:fjord?.28:.23+.05*strength)
    const rim=points.map(q=>q.top),floor=points.map(q=>q.toe).reverse()
    c.beginPath();trace(c,[...rim,...floor],true)
    c.fillStyle=face;c.fill()
    c.beginPath();trace(c,rim)
    if(pass)c.setLineDash([4,4])
    stroke(c,ink,pass?.9:scarp?1.8:1.32)
    c.setLineDash([])
    if(kind==='canyon'){
      c.beginPath();trace(c,floor);stroke(c,ink,.78)
    }
    for(let i=1;i<points.length;i++){
      const {top,tip,jitter}=points[i],prev=rim[i-1]
      if(pass&&i%2||fjord&&jitter<.17)continue
      const dx=top.x-prev.x,dy=top.y-prev.y
      const n=clamp(Math.round(Math.hypot(dx,dy)/(pass?9:6)),1,9)
      for(let j=0;j<n;j++){
        const t=j/n,q=points[i-1].tip
        const x=top.x-dx*t,y=top.y-dy*t
        const f=j?.48+.44*rand(j,i,39):1
        const X=x+(tip.x+(q.x-tip.x)*t-x)*f,Y=y+(tip.y+(q.y-tip.y)*t-y)*f
        line(c,[x,y,(x+X)*.5+jitter-.5,(y+Y)*.5-.42,X,Y],ink,scarp&&!j?1.28:.58+.34*jitter)
      }
    }
  }
  c.restore()
}
