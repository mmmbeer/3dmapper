// Compute crossings on the same sampled polylines used by the road atlas.
// A bridge joins two dry points along the road, not the tangent at a hit.
import {clamp,mix} from './world.js'

const bin=(x,z)=>128*Math.floor(x)+Math.floor(z)
const length=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
const lerp=(a,b,t)=>({x:mix(a.x,b.x,t),z:mix(a.z,b.z,t)})

function waterIndex(channels){
  const bins=new Map()
  for(const {samples} of channels)for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],dx=b.x-a.x,dz=b.z-a.z,sq=dx*dx+dz*dz
    if(!sq||a.h<=.001&&b.h<=.001)continue
    // Include both tinted banks in the clearance, using the painted width.
    const r=(a.width+b.width)*.25*1.39
    const edge={a,dx,dz,sq,r}
    for(let x=Math.floor(Math.min(a.x,b.x)-r);x<=Math.max(a.x,b.x)+r;x++)
    for(let z=Math.floor(Math.min(a.z,b.z)-r);z<=Math.max(a.z,b.z)+r;z++){
      const k=bin(x,z)
      if(!bins.has(k))bins.set(k,[])
      bins.get(k).push(edge)
    }
  }
  function crosses(a,b){
    const dx=b.x-a.x,dz=b.z-a.z,n=Math.ceil(length(a,b)/.04)
    for(let j=0;j<=n;j++){
      const k=bin(a.x+dx*j/n,a.z+dz*j/n)
      for(const e of bins.get(k)??[]){
        const det=dx*e.dz-dz*e.dx
        if(Math.abs(det)<1e-9)continue
        const x=e.a.x-a.x,z=e.a.z-a.z
        const u=(x*e.dz-z*e.dx)/det,v=(x*dz-z*dx)/det
        if(u>0&&u<1&&v>=-1e-7&&v<=1+1e-7)return true
      }
    }
    return false
  }
  function wet(x,z){
    for(const {a,dx,dz,sq,r} of bins.get(bin(x,z))??[]){
      const u=x-a.x,v=z-a.z,t=clamp((u*dx+v*dz)/sq)
      if((u-t*dx)**2+(v-t*dz)**2<=r*r)return true
    }
    return false
  }
  return {wet,crosses}
}

// Sample the center and shoulders. The short step resolves even the
// narrowest headwater. Include corners and the two original endpoints.
function track(road,wet){
  const out=[],{samples,width}=road
  let run=0
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],d=length(a,b)
    if(!d)continue
    // Bound work for imported maps with very long, dense strokes.
    const n=Math.min(Math.ceil(d/.03),Math.max(1,Math.floor(80000/samples.length)))
    const sx=(b.z-a.z)/d*width*.56,sz=(a.x-b.x)/d*width*.56
    for(let j=out.length?1:0;j<=n;j++){
      const t=j/n,{x,z}=lerp(a,b,t),center=wet(x,z)
      out.push({x,z,run:run+d*t,vertex:j===0||j===n,center,bank:center||wet(x+sx,z+sz)||wet(x-sx,z-sz)})
    }
    run+=d
  }
  return out
}

export function planBridges(network,channels,height){
  const bridges=[],strokes=[]
  if(!channels.length)return {bridges,network}
  const {wet,crosses}=waterIndex(channels)
  for(const road of network.strokes){
    const points=track(road,wet),{width,kind}=road
    const deckWidth=width*1.28+.035
    const landing=clamp(width*.38,.082,.11),gap=landing*2+.08
    // Discard probe points on dry stretches to preserve the road's
    // original joins and dash spacing outside the approaches.
    function segment(lo,hi){
      const samples=points.slice(lo,hi+1).filter((p,j)=>!j||lo+j===hi||p.vertex)
      strokes.push({...road,samples})
    }
    let start=0
    for(let i=0;i<points.length;i++){
      if(!points[i].bank)continue
      const first=i
      let crossed=false
      // Combine forks only when there is no room for two abutments
      // on the intervening strip of land.
      while(i<points.length&&points[i].bank){
        crossed||=points[i].center
        i++
        let next=i
        while(next<points.length&&!points[next].bank&&points[next].run-points[i-1].run<gap)next++
        if(points[next]?.bank&&points[next].run-points[i-1].run<gap)i=next
      }
      if(!crossed||!first||i===points.length)continue
      let left=first-1,right=i
      while(left>start&&points[first].run-points[left].run<landing)left--
      while(right+1<points.length&&points[right].run-points[i-1].run<landing)right++
      const a=points[left],b=points[right],len=length(a,b)
      if(len<.13||len>4.5||len<(b.run-a.run)*.52)continue
      const dry=p=>height(p.x,p.z)>.035&&!wet(p.x,p.z)
      if(!dry(a)||!dry(b))continue
      // A road grazing a bank or doubling back on the same side does
      // not warrant a bridge. Check that the chord itself crosses water.
      if(!crosses(a,b))continue
      const {x,z}=lerp(a,b,.5),angle=Math.atan2(b.x-a.x,b.z-a.z)
      const duplicate=bridges.some(v=>Math.hypot(v.x-x,v.z-z)<deckWidth*.6&&Math.abs(Math.cos(v.angle-angle))>.94)
      if(!duplicate)bridges.push({x,z,angle,width:deckWidth,len,kind})
      // Stop the painted road at each ramp. Keep the original route for
      // edits, connectivity, snap targets and pathfinding.
      if(left>start)segment(start,left)
      start=right
    }
    if(!start)strokes.push(road)
    else if(start<points.length-1)segment(start,points.length-1)
  }
  return {bridges,network:{...network,strokes}}
}

export function onBridge(bridges,x,z,margin=0){
  return bridges.some(b=>{
    const dx=x-b.x,dz=z-b.z,s=Math.sin(b.angle),c=Math.cos(b.angle)
    return Math.abs(dx*s+dz*c)<=b.len*.5+margin&&Math.abs(dx*c-dz*s)<=b.width*.5+margin
  })
}
