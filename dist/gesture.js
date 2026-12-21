import {distance,closest} from './landmarks.js'
import {traceRegion} from './regions.js'

// Collect the actual screen samples. A straight drag projected onto a
// hill or a river bed can look like a narrow, self-crossing polygon.
export function regionGesture(samples,kind,hit,town=false){
  const first=samples[0],last=samples.at(-1),span=distance(first,last)
  if(samples.length<2)return
  // A slightly bowed drag is still a rectangle. A deliberate corner
  // or a return stroke stays freehand, including concave outlines.
  const tolerance=Math.max(5,span*(town ? .14 : .048))
  const straight=span>=5&&samples.every(p=>distance(p,closest(p,first,last))<=tolerance)
  if(!straight)return traceRegion(samples.map(hit).filter(Boolean),kind)
  // A shallow drag paints a strip. Expand the narrow dimension equally
  // on both sides so a horizontal or vertical stroke still has frontage.
  const radius=town ? .38 : .245
  const corners=[first,[last[0],first[1]],last,[first[0],last[1]]].map(hit)
  if(corners.some(p=>!p))return
  const [a,b,c,d]=corners.map(p=>p.slice())
  const mid=(u,v)=>[(u[0]+v[0])/2,(u[1]+v[1])/2]
  function widen(u,v,other,sign){
    const len=distance(u,v)
    if(len>=radius*(town?2:1.45))return
    const m=mid(u,v),den=distance(m,other)||1
    const normal=[(other[1]-m[1])/den,-(other[0]-m[0])/den]
    const dot=normal[0]*(u[0]-v[0])+normal[1]*(u[1]-v[1])
    const k=radius*(len>.0001?Math.sign(dot)||sign:sign)
    for(let i=0;i<2;i++){u[i]=m[i]+normal[i]*k;v[i]=m[i]-normal[i]*k}
  }
  const horizontal=distance(a,b)>=distance(a,d)
  const [u,v,s,t]=horizontal?[a,d,b,c]:[a,b,d,c]
  const m=mid(u,v),n=mid(s,t)
  const length=distance(m,n)
  if(length<(town ? .015 : .12))return
  const sign=horizontal?1:-1
  widen(u,v,n,sign);widen(s,t,m,-sign)
  // Keep a short drag buildable at close zoom. The preview shows the
  // complete footprint before placement, including both end caps.
  if(town&&length<radius*2)for(let i=0;i<2;i++){
    const pad=(radius-length/2)*(n[i]-m[i])/length
    u[i]-=pad;v[i]-=pad;s[i]+=pad;t[i]+=pad
  }
  return [...a,kind,[a,b,c,d]]
}
