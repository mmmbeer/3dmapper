import {radiusOf} from './biomes.js'
const clamp=t=>Math.max(0,Math.min(1,t))

// The far bank of a parcel can turn back on itself at a bend in a stream.
// Use even-odd containment and a true segment distance for the verge.
export function inside([x,z],poly,pad=0){
  let hit=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [a,b]=poly[j],[c,d]=poly[i]
    if((b>z)!==(d>z)&&x<a+(c-a)*(z-b)/(d-b))hit=!hit
    if(x<Math.min(a,c)-pad||x>Math.max(a,c)+pad||z<Math.min(b,d)-pad||z>Math.max(b,d)+pad)continue
    const u=c-a,v=d-b,t=clamp(((x-a)*u+(z-b)*v)/(u*u+v*v||1))
    if((x-a-u*t)**2+(z-b-v*t)**2<=pad*pad+1e-16)return true
  }
  return hit
}

// Saved outlines are immutable for the lifetime of a site.
const boxes=new WeakMap()
function bounds(poly){
  if(!boxes.has(poly)){
    const x=poly.map(p=>p[0]),z=poly.map(p=>p[1])
    boxes.set(poly,[Math.min(...x),Math.max(...x),Math.min(...z),Math.max(...z)])
  }
  return boxes.get(poly)
}
export function inSite(v,p,pad=0){
  if(v[5]){
    const [a,b,c,d]=bounds(v[5])
    return p[0]>=a-pad&&p[0]<=b+pad&&p[1]>=c-pad&&p[1]<=d+pad&&inside(p,v[5],pad)&&
      !v[6]?.holes.some(h=>inside(p,h)&&(!pad||!h.some((q,i)=>inside(p,[h.at(i-1),q],pad))))
  }
  return Math.hypot(v[0]-p[0],v[1]-p[1])<radiusOf(v)+pad
}
export function intersectsSite(poly,v,pad=.08){
  if(!v[5])return inside(v,poly,radiusOf(v)+pad)
  if(poly.some(p=>inSite(v,p,pad)))return true
  // Two long thin shapes can cross without containing any vertices.
  const side=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
  return [v[5],...v[6]?.holes??[]].some(other=>{
    if(other.some(p=>inside(p,poly,pad)))return true
    return poly.some((b,i)=>{
      const a=poly.at(i-1)
      return other.some((d,j)=>{
        const c=other.at(j-1)
        return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0
      })
    })
  })
}
