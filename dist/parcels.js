import {barren as sterile} from './biomes.js'
import {segmentAt,woods} from './segments.js'
import {landform,wooded} from './layers.js'
import {distance,closest} from './landmarks.js'
import {mix,hex,key,noise,clamp} from './world.js'

export const between=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)]

export {inside} from './outlines.js'

// Store the near edge forward and its matching far samples in reverse.
// Every furrow, preview and orchard uses the same ruled surface.
export function fieldPoint(poly,u,v){
  const last=poly.length-1,n=poly.length/2-1,t=clamp(u)*n,i=Math.min(n-1,Math.floor(t))
  return between(between(poly[i],poly[i+1],t-i),between(poly[last-i],poly[last-i-1],t-i),v)
}
export function sliceField(poly,from,to,near,far){
  const a=[],b=[],n=Math.max(2,Math.ceil((poly.length/2-1)*(to-from)))
  for(let i=0;i<=n;i++){
    const u=mix(from,to,i/n)
    a.push(fieldPoint(poly,u,near))
    b.push(fieldPoint(poly,u,far))
  }
  return a.concat(b.reverse())
}

const excluded=new Set([3,5,6,7,15,16,17,18,19,20])
// Reserve the wooded biome before scenery is populated. Soften only the
// meadow side of the treeline, leaving the forest itself intact.
export function farmland(w,automatic=false){
  const cache=new Map()
  return ([x,z])=>{
    const [q,r]=hex(x,z),idKey=q*1024+r
    let cell=cache.get(idKey)
    if(!cell){
      const k=key(q,r)
      const f=w.features?.[k]
      const local=f?.volcano||f?.relief===3
      const id=local?w.cells[k]:landform(w,k)
      const edges=[],xCenter=Math.sqrt(3)*(q+r/2),zCenter=r*1.5
      for(const [a,b] of [[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]]){
        if(wooded(w,key(q+a,r+b),xCenter+.9*(a+b/2),zCenter+.9*b*.8660254))edges.push([a+b/2,b*.8660254])
      }
      const blocked=woods(f)|f?.peaks|f?.pools
      const barren=automatic&&(id===9||id===4&&!f?.pools)
      cell={local,blocked,open:!barren&&!sterile(w.cells?.[k])&&w.cells?.[k]!==5&&w.cells?.[k]!==26&&!excluded.has(id)&&(!!f||!wooded(w,k)),edges,x:xCenter,z:zCenter}
      cache.set(idKey,cell)
    }
    if(cell.blocked&(1<<segmentAt(x-cell.x,z-cell.z)))return false
    if(!cell.open||cell.local&&Math.hypot(x-cell.x,z-cell.z)<.72)return false
    for(const [u,v] of cell.edges){
      const gap=.8660254-(x-cell.x)*u-(z-cell.z)*v
      if(gap<.15&&gap<.034+.11*noise(x*4,z*4,w.seed+725))return false
    }
    return true
  }
}

// Cache local segments once. Exact distances retain the shoulders of
// diagonal roads, even where the small terrain texture aliases a bend.
export function verge(lines,roads,p,reach){
  const edges=[]
  function add(a,b,pad){
    const max=reach+pad
    if(p[0]<Math.min(a[0],b[0])-max||p[0]>Math.max(a[0],b[0])+max||
      p[1]<Math.min(a[1],b[1])-max||p[1]>Math.max(a[1],b[1])+max||
      distance(p,closest(p,a,b))>max)return
    const dx=b[0]-a[0],dz=b[1]-a[1]
    edges.push({x:a[0],z:a[1],dx,dz,len:dx*dx+dz*dz||1,rr:pad*pad,
      left:Math.min(a[0],b[0])-pad,right:Math.max(a[0],b[0])+pad,
      top:Math.min(a[1],b[1])-pad,bottom:Math.max(a[1],b[1])+pad})
  }
  for(const line of lines)for(let j=1;j<line.length;j++)add(line[j-1],line[j],.041)
  for(const road of roads)for(let j=1;j<road.samples.length;j++){
    const a=road.samples[j-1],b=road.samples[j]
    add([a.x,a.z],[b.x,b.z],road.width*.7+.024)
  }
  // A large outline may include hundreds of path segments. Only check
  // those in the current half-unit cell during the terrain sweep.
  const bins=new Map(),key=(x,z)=>x*512+z
  if(edges.length>36)for(const e of edges){
    for(let i=Math.floor(e.left*2);i<=e.right*2;i++)for(let j=Math.floor(e.top*2);j<=e.bottom*2;j++){
      const k=key(i,j)
      if(!bins.has(k))bins.set(k,[])
      bins.get(k).push(e)
    }
  }
  return ([x,z])=>{
    const nearby=bins.size?bins.get(key(Math.floor(x*2),Math.floor(z*2))):edges
    if(!nearby)return true
    for(const e of nearby){
      if(x<e.left||x>e.right||z<e.top||z>e.bottom)continue
      const t=clamp(((x-e.x)*e.dx+(z-e.z)*e.dz)/e.len)
      if((x-e.x-t*e.dx)**2+(z-e.z-t*e.dz)**2<e.rr)return false
    }
    return true
  }
}

// Sweep across a frontage. March in both directions from each seed,
// stopping at the first obstacle. Only keep a connected run of strips.
// Erode sharp jumps before smoothing so interpolation cannot leap a bank.
export function growField(width,point,limits,free,height,centered=false){
  const n=2*Math.ceil(width/.036),step=width/n,slices=[]
  for(let i=0;i<=n;i++){
    const u=i/n,base=point(u,0)
    if(!free(base)){slices.push(null);continue}
    const y=height(...base)
    const extend=d=>{
      const m=Math.ceil(Math.abs(d)/.016)
      let prev=y
      for(let j=1;j<=m;j++){
        const q=point(u,d*j/m),h=height(...q)
        if(Math.abs(h-prev)>.011||Math.abs(h-y)>.116||!free(q,h))return d*Math.max(0,j-2)/m
        prev=h
      }
      return d
    }
    const [a,b]=limits(u),lo=extend(a),hi=extend(b)
    slices.push(hi-lo>=.087?{u,lo,hi}:null)
  }
  let run=[],best=[],area=0,biggest=0
  for(const s of slices){
    if(!s){run=[];area=0;continue}
    run.push(s)
    area+=step*(s.hi-s.lo)
    if(area>biggest&&(!centered||run[0].u<=.5&&s.u>=.5)){
      best=run;biggest=area
    }
  }
  if(best.length*step<.147||biggest<.034)return
  for(const list of [best,best.toReversed()]){
    for(let i=1;i<list.length;i++){
      list[i].lo=Math.max(list[i].lo,list[i-1].lo-1.65*step)
      list[i].hi=Math.min(list[i].hi,list[i-1].hi+1.65*step)
    }
  }
  const a=[],b=[]
  for(let i=0;i<best.length;i++){
    const s=best[i],l=best[i-1]??s,r=best[i+1]??s
    const lo=Math.max(s.lo,(l.lo+2*s.lo+r.lo)/4)
    const hi=Math.min(s.hi,(l.hi+2*s.hi+r.hi)/4)
    if(hi-lo<.054)return
    a.push(point(s.u,lo));b.push(point(s.u,hi))
  }
  const poly=a.concat(b.reverse())
  for(let j=0;j<poly.length;j++){
    const p=poly[j],q=poly[(j+1)%poly.length]
    if(!free(p)||!free(between(p,q,.5)))return
  }
  return poly
}

export function furrows({poly,rows,orchard,yard,building,drive,pasture}){
  if(pasture)return []
  const patch=rows??poly
  let width=0
  for(let i=1;i<patch.length/2;i++)width+=distance(patch[i-1],patch[i])
  const n=Math.min(28,Math.max(2,Math.round(width/(orchard?.092:.06))))
  const result=[]
  for(let i=0;i<n;i++){
    const u=(i+.5)/n
    const a=fieldPoint(patch,u,0),b=fieldPoint(patch,u,1)
    const inset=Math.min(.35,.026/distance(a,b))
    if(!yard){
      result.push([between(a,b,inset),between(a,b,1-inset)])
      continue
    }
    // Subtract the yard and driveway from the same rows used in the
    // terrain texture, 3D crops and placement preview.
    const len=distance(a,b),steps=Math.ceil(len/.012)
    let start,prev
    for(let j=0;j<=steps;j++){
      const q=between(a,b,mix(inset,1-inset,j/steps))
      const free=distance(q,building.p)>.093&&(!drive||distance(q,closest(q,...drive))>.025)
      if(free&&!start)start=q
      if(start&&(!free||j===steps)){
        const end=free?q:prev
        if(distance(start,end)>.026)result.push([start,end])
        start=null
      }
      prev=q
    }
  }
  return result
}
