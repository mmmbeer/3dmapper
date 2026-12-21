// A painted extension replaces the touched sites in a single history edit.
// Keep the seed descriptions of the old quarters, never their meshes.
import {radiusOf} from './biomes.js'
import {closest,distance,ring} from './landmarks.js'
import {inside,intersectsSite,inSite} from './outlines.js'
const snap=.15
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]]
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
const area=p=>p.reduce((s,b,i)=>s+cross(p.at(i-1),b),0)/2
const key=p=>p.map(n=>Math.round(n*1e7)).join(',')
function edges(poly){
  return poly.map((b,i)=>({a:poly.at(i-1),b,cuts:[0,1]})).filter(e=>distance(e.a,e.b)>1e-8)
}
function split(e,f){
  const u=sub(e.b,e.a),v=sub(f.b,f.a),d=sub(f.a,e.a),den=cross(u,v)
  if(Math.abs(den)>1e-12){
    const t=cross(d,v)/den,s=cross(d,u)/den
    if(t>=0&&t<=1&&s>=0&&s<=1){e.cuts.push(t);f.cuts.push(s)}
    return
  }
  if(Math.abs(cross(d,u))>1e-10)return
  // Collinear overlapping sides, including an exactly abutting rectangle.
  for(const [a,b] of [[e,f],[f,e]]){
    const i=Math.abs(a.b[0]-a.a[0])>Math.abs(a.b[1]-a.a[1])?0:1
    for(const p of [b.a,b.b]){
      const t=(p[i]-a.a[i])/(a.b[i]-a.a[i])
      if(t>0&&t<1)a.cuts.push(t)
    }
  }
}

// Where two facades almost touch, close only the gap along their shared
// run. A corner contact needs a short neck wide enough for one street.
function joins(poly,other){
  const links=[]
  let best=snap+1e-6,pair
  for(const e of edges(poly))for(const f of edges(other)){
    const pairs=[]
    for(const p of [e.a,e.b])pairs.push([p,closest(p,f.a,f.b)])
    for(const q of [f.a,f.b])pairs.push([closest(q,e.a,e.b),q])
    const near=pairs.filter(([p,q])=>distance(p,q)<=snap+1e-6)
    for(const [p,q] of near){
      const d=distance(p,q)
      if(d<best){best=d;pair=[p,q]}
    }
    if(near.length<2)continue
    near.sort((a,b)=>distance(e.a,a[0])-distance(e.a,b[0]))
    const [a,b]=near[0],[c,d]=near.at(-1)
    if(distance(a,c)>.04&&distance(b,d)>.04&&Math.abs(area([a,b,d,c]))>1e-8)links.push([a,b,d,c])
  }
  return {links,pair}
}

// Split intersecting edges, then trace only edges with occupied land on
// exactly one side. This removes former borders without convexifying bays.
function perimeter(shapes){
  const lines=shapes.flatMap(s=>s.flatMap(edges))
  for(let i=0;i<lines.length;i++)for(let j=0;j<i;j++)split(lines[i],lines[j])
  const filled=p=>shapes.some(([outer,...holes])=>inside(p,outer)&&!holes.some(h=>inside(p,h)))
  const next=new Map()
  for(const {a,b,cuts} of lines){
    cuts.sort((s,t)=>s-t)
    for(let i=1;i<cuts.length;i++){
      let p=mix(a,b,cuts[i-1]),q=mix(a,b,cuts[i])
      const len=distance(p,q)
      if(len<1e-7)continue
      const [x,y]=mix(p,q,.5),u=(q[1]-p[1])*1e-6/len,v=(p[0]-q[0])*1e-6/len
      const left=filled([x-u,y-v]),right=filled([x+u,y+v])
      if(left===right)continue
      if(right)[p,q]=[q,p]
      if(!next.has(key(p)))next.set(key(p),new Map())
      next.get(key(p)).set(key(q),p)
    }
  }
  const rings=[]
  while(next.size){
    const start=next.keys().next().value,loop=[]
    let k=start
    do{
      const edges=next.get(k)
      if(!edges)return
      const [to,p]=edges.entries().next().value
      edges.delete(to)
      if(!edges.size)next.delete(k)
      loop.push(p);k=to
    }while(k!==start)
    const simple=loop.filter((p,i)=>distance(p,closest(p,loop.at(i-1),loop[(i+1)%loop.length]))>1e-7)
    if(simple.length>=3&&Math.abs(area(simple))>1e-7)rings.push(simple)
  }
  const outer=rings.filter(r=>area(r)>0)
  if(outer.length!==1)return
  return {outline:outer[0],holes:rings.filter(r=>area(r)<0)}
}

// Keep recent growth steps so each expansion starts with the previous
// streets. Bound replay on maps edited many times, retaining the footprint
// and deterministic seed of the oldest quarter at the cutoff.
function history(site,depth){
  if(!site[6])return site
  const {cores,holes,valley}=site[6]
  return [...site.slice(0,6),{holes,...(valley?{valley}:{}),cores:depth?cores.map(v=>history(v,depth-1)):[]}]
}

export function expansion(map,outline){
  const joined=map.villages.filter(v=>intersectsSite(outline,v,snap))
  if(!joined.length)return {outline,joined}
  const shapes=[[outline]],cores=[],contacts=[]
  for(const v of joined){
    const old=v[5]??ring(v,radiusOf(v),32)
    shapes.push([old,...v[6]?.holes??[]])
    cores.push(v)
    const {links,pair}=joins(outline,old)
    for(const link of links)shapes.push([link])
    if(pair)contacts.push(mix(...pair,.5))
  }
  let merged=perimeter(shapes)
  if(!merged&&contacts.length){
    for(const p of contacts)shapes.push([ring(p,.2,16)])
    merged=perimeter(shapes)
  }
  if(!merged)return {reason:'Paint a wider overlap to connect the two areas'}
  if(merged.outline.length>1024||cores.length>64||merged.holes.flat().length>1024)
    return {reason:'Settlement outline is too complex. Try a simpler boundary'}
  if(joined.length===1&&outline.every(p=>inSite(joined[0],p))&&
    Math.abs(area(merged.outline)-Math.abs(area(shapes[1][0])))<1e-7&&!joined[0][6]?.holes.length)
    return {reason:'Extend the outline beyond the settlement to grow it'}
  return {...merged,cores:cores.map(v=>history(v,5)),joined}
}

export function applyTown(map,{site,joined=[]}){
  if(!joined.length){map.villages.push(site);return}
  const first=map.villages.indexOf(joined[0])
  map.villages=map.villages.filter(v=>!joined.includes(v))
  map.villages.splice(first,0,site)
}
