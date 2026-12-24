import {span,clamp} from './world.js'

// Test against the edited surface, including the fine road grade. Do this
// once for the camera, never for a recolor, hit test or change in PNG size.
export function terrainSight({land,cam},base,step){
  const eye=cam.position,spacing=step/4
  let ceiling=0
  for(let k=0;k<base.length;k++)if(base[k]>ceiling)ceiling=base[k]
  ceiling+=step
  return (x,z,h,footprint=0)=>{
    const dx=eye.x-x,dz=eye.z-z,dy=eye.y-h
    const stride=spacing/Math.hypot(dx,dz)
    for(let t=stride*Math.max(1,Math.ceil(footprint/spacing));t<1;t+=stride){
      const u=x+t*dx,v=z+t*dz,y=h+t*dy
      if(Math.max(Math.abs(u),Math.abs(v))>=span/2||dy>0&&y>ceiling)break
      if(land.elevation(u,v)>y)return true
    }
    return false
  }
}

export function routePlate(land,strokes,project,within,hidden,step){
  const rivers=[],roads=[],bridges=[],spacing=step/4
  // A straight editable stroke can cross an entire ridge between two
  // control points. Keep gaps in the polyline instead of joining over them.
  function line(samples,river=false){
    const points=[]
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],dx=b.x-a.x,dz=b.z-a.z
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(step*.6)))
      for(let j=i===1?0:1;j<=count;j++){
        const t=j/count,x=a.x+t*dx,z=a.z+t*dz,h=land.elevation(x,z)
        const p=project(x,z,h)
        if(within(p,160)&&hidden(x,z,h+.026))p.visible=false
        if(river){
          p.width=a.width+(b.width-a.width)*t
          p.dry=a.h+(b.h-a.h)*t>.001
        }
        points.push(p)
      }
    }
    return points
  }
  for(const channel of land.channels){
    const points=line(channel.samples,true)
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i]
      if((a.dry||b.dry)&&a.visible&&b.visible&&(within(a,120)||within(b,120)))
        rivers.push({a,b,size:clamp((a.width*a.scale+b.width*b.scale)*.34,2.3,40)})
    }
  }
  for(const {samples,kind,width:w} of strokes){
    const points=line(samples),p=points.find(a=>within(a,150))
    if(p)roads.push({points,kind,size:clamp(w*p.scale*.91,2.65,13)})
  }
  // Follow the spanning deck between the abutments, never the riverbed.
  // Keep its endpoints for plank spacing across gaps.
  for(const {x,z,angle,len} of land.bridges){
    const u=Math.sin(angle)*len/2,v=Math.cos(angle)*len/2
    const lo=land.elevation(x-u,z-v),hi=land.elevation(x+u,z+v)
    const deck=[],count=Math.max(1,Math.ceil(len/(step*.6)))
    for(let i=0;i<=count;i++){
      const t=i/count,X=x+u*(2*t-1),Z=z+v*(2*t-1),h=lo+(hi-lo)*t
      const p=project(X,Z,h)
      if(p.visible&&hidden(X,Z,h+.055))p.visible=false
      deck.push(p)
    }
    const span=[deck[0],deck.at(-1)]
    if(deck.some(p=>!p.visible))span.deck=deck
    bridges.push(span)
  }
  const lava=land.flows.map(flow=>{
    const points=[],source=flow[0]
    // Follow the molten surface over the caldera, including the longer
    // first segment from its center to the lip. Leave gaps behind ridges.
    for(let i=1;i<flow.length;i++){
      const a=flow[i-1],b=flow[i],dx=b.x-a.x,dz=b.z-a.z
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/spacing))
      for(let j=i===1?0:1;j<=count;j++){
        const x=a.x+dx*j/count,z=a.z+dz*j/count
        const h=Math.max(land.elevation(x,z),a.level??-Infinity)+.012
        const p=project(x,z,h)
        if(p.visible&&hidden(x,z,h))p.visible=false
        // The illustrator may fit the vent farther inland. Blend back
        // to true map positions by the foot of the cone.
        if(source.level!==undefined){
          const distance=Math.hypot(x-source.x,z-source.z)
          p.cone=clamp(Math.min((h-.36)/Math.max(.01,source.level-.36),1.5-distance))
          if(!points.length)p.vent=source.x+','+source.z
        }
        points.push(p)
      }
    }
    return points
  })
  return {rivers,roads,bridges,lava}
}
