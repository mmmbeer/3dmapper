import {span,clamp} from './world.js'

// Each terrain triangle is bounded by its highest vertex. Include the
// finer graded-road mesh, whose surface may rise above all four corners.
// Build this once per dialog, never from a previous camera's visibility.
export function sightBounds(land,base,n){
  let ceiling=0
  for(let k=0;k<base.length;k++)if(base[k]>ceiling)ceiling=base[k]
  ceiling+=span/n
  const field=land.snapshot?.()
  if(!field?.getY)return {ceiling}
  const cells=new Float32Array(n*n)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*(n+1)+i
    cells[j*n+i]=Math.max(base[k],base[k+1],base[k+n+1],base[k+n+2],
      field.getY(k),field.getY(k+1),field.getY(k+n+1),field.getY(k+n+2))
  }
  const patch=field.surface?.patch
  if(field.surface&&!patch)return {ceiling}
  if(patch){
    const {cache,xyz,div}=patch
    const count=(div+1)**2
    for(const [id,start] of cache){
      let max=cells[id]
      for(let i=start;i<start+count;i++)max=Math.max(max,xyz[i*3+1])
      cells[id]=max
    }
  }
  for(const height of cells)ceiling=Math.max(ceiling,height+1e-6)
  return {ceiling,cells,n}
}

export function terrainSight({land,cam},base,step,bounds){
  const eye=cam.position,spacing=step/4
  const {ceiling,cells,n}=bounds??sightBounds({},base,Math.round(span/step))
  return (x,z,h,footprint=0)=>{
    const dx=eye.x-x,dz=eye.z-z,dy=eye.y-h
    const stride=spacing/Math.hypot(dx,dz)
    for(let t=stride*Math.max(1,Math.ceil(footprint/spacing));t<1;t+=stride){
      const u=x+t*dx,v=z+t*dz,y=h+t*dy
      if(Math.max(Math.abs(u),Math.abs(v))>=span/2||dy>0&&y>ceiling)break
      // Never coarsen the ray or change its sampling phase. Only skip
      // interpolation when even the highest possible point is below it.
      if(cells&&y>cells[Math.floor((v+32)/step)*n+Math.floor((u+32)/step)]+1e-6)continue
      if(land.elevation(u,v)>y)return true
    }
    return false
  }
}

export function routePlate(land,strokes,project,within,hidden,step,cache={}){
  const rivers=[],roads=[],bridges=[],spacing=step/4
  // A straight editable stroke can cross an entire ridge between two
  // control points. Keep gaps in the polyline instead of joining over them.
  function sampleLine(samples,river=false){
    const points=[]
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],dx=b.x-a.x,dz=b.z-a.z
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(step*.6)))
      for(let j=i===1?0:1;j<=count;j++){
        const t=j/count,x=a.x+t*dx,z=a.z+t*dz,h=land.elevation(x,z)
        const p={x,z,h}
        if(river){
          p.width=a.width+(b.width-a.width)*t
          p.dry=a.h+(b.h-a.h)*t>.001
        }
        points.push(p)
      }
    }
    return points
  }
  function line(samples){
    return samples.map(({x,z,h,width,dry})=>{
      const p=project(x,z,h)
      if(within(p,160)&&hidden(x,z,h+.026))p.visible=false
      if(width!==undefined){p.width=width;p.dry=dry}
      return p
    })
  }
  cache.channels??=land.channels.map(channel=>sampleLine(channel.samples,true))
  cache.roads??=strokes.map(({samples,kind,width})=>({samples:sampleLine(samples),kind,width}))
  for(const samples of cache.channels){
    const points=line(samples)
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i]
      if((a.dry||b.dry)&&a.visible&&b.visible&&(within(a,120)||within(b,120)))
        rivers.push({a,b,size:clamp((a.width*a.scale+b.width*b.scale)*.34,2.3,40)})
    }
  }
  for(const {samples,kind,width:w} of cache.roads){
    const points=line(samples),p=points.find(a=>within(a,150))
    if(p)roads.push({points,kind,size:clamp(w*p.scale*.91,2.65,13)})
  }
  // Follow the spanning deck between the abutments, never the riverbed.
  // Keep its endpoints for plank spacing across gaps.
  cache.decks??=land.bridges.map(({x,z,angle,len})=>{
    const u=Math.sin(angle)*len/2,v=Math.cos(angle)*len/2
    const lo=land.elevation(x-u,z-v),hi=land.elevation(x+u,z+v)
    const deck=[],count=Math.max(1,Math.ceil(len/(step*.6)))
    for(let i=0;i<=count;i++){
      const t=i/count,X=x+u*(2*t-1),Z=z+v*(2*t-1),h=lo+(hi-lo)*t
      deck.push({x:X,z:Z,h})
    }
    return deck
  })
  for(const samples of cache.decks){
    const deck=samples.map(({x,z,h})=>{
      const p=project(x,z,h)
      if(p.visible&&hidden(x,z,h+.055))p.visible=false
      return p
    })
    const span=[deck[0],deck.at(-1)]
    if(deck.some(p=>!p.visible))span.deck=deck
    bridges.push(span)
  }
  cache.flows??=land.flows.map(flow=>{
    const points=[],source=flow[0]
    // Follow the molten surface over the caldera, including the longer
    // first segment from its center to the lip. Leave gaps behind ridges.
    for(let i=1;i<flow.length;i++){
      const a=flow[i-1],b=flow[i],dx=b.x-a.x,dz=b.z-a.z
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/spacing))
      for(let j=i===1?0:1;j<=count;j++){
        const x=a.x+dx*j/count,z=a.z+dz*j/count
        const h=Math.max(land.elevation(x,z),a.level??-Infinity)+.012
        const p={x,z,h}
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
  const lava=cache.flows.map(flow=>flow.map(({x,z,h,cone,vent})=>{
    const p=project(x,z,h)
    if(p.visible&&hidden(x,z,h))p.visible=false
    if(cone!==undefined)p.cone=cone
    if(vent)p.vent=vent
    return p
  }))
  return {rivers,roads,bridges,lava}
}
