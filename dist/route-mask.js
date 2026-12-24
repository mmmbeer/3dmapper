// Only read the portion of the texture with painted routes. Sample in
// the original pixel grid so bank and bridge tests retain subpixel edges.
export function routeMask(ctx,size,scale,network,channels,lakes,field){
  let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity
  function include(x,z,r){
    minX=Math.min(minX,x-r)
    minZ=Math.min(minZ,z-r)
    maxX=Math.max(maxX,x+r)
    maxZ=Math.max(maxZ,z+r)
  }
  // The lake painter clips triangles incident to each submerged
  // vertex. A one-cell margin covers every adjacent triangle.
  for(const lake of lakes??[]){
    for(const k of lake.cells)include(...field.point(k),field.step+.07)
  }
  for(const road of network.strokes)for(const p of road.samples)include(p.x,p.z,road.width)
  for(const node of network.junctions)include(...node.p,node.width)
  // One full width covers the outer bank and caps at both ends.
  for(const {samples} of channels){
    let width=0
    for(const p of samples)width=Math.max(width,p.width)
    for(const p of samples)include(p.x,p.z,width)
  }
  const left=Math.max(0,Math.floor((minX+32)*scale)-2)
  const top=Math.max(0,Math.floor((minZ+32)*scale)-2)
  const width=Math.min(size,Math.ceil((maxX+32)*scale)+2)-left
  const height=Math.min(size,Math.ceil((maxZ+32)*scale)+2)-top
  if(width<=0||height<=0)return maskSampler()
  const image=ctx.getImageData(left,top,width,height)
  return {...maskSampler({data:image.data,width,height,left,top,scale}),image}
}
const nearAlpha=15
// Planting only depends on near(), not bank color. Compare small blocks
// in atlas coordinates so two distant changes leave the space between
// them alone. Pixels beyond either cropped image are transparent.
export function changedClearance(a,b,mark,box){
  if(a===b)return
  const scale=(a??b).scale,block=Math.max(1,Math.floor(scale/2))
  const left=box?.left??Math.min(a?.left??Infinity,b?.left??Infinity)
  const top=box?.top??Math.min(a?.top??Infinity,b?.top??Infinity)
  const right=box?left+box.width:Math.max(a?a.left+a.width:0,b?b.left+b.width:0)
  const bottom=box?top+box.height:Math.max(a?a.top+a.height:0,b?b.top+b.height:0)
  const aligned=a&&b&&a.width===b.width&&a.height===b.height&&a.left===b.left&&a.top===b.top
  function differs(x,y,endX,endY){
    if(aligned){
      for(let j=y;j<endY;j++){
        let p=((j-a.top)*a.width+x-a.left)*4+3
        for(let i=x;i<endX;i++,p+=4)if((a.data[p]>nearAlpha)!==(b.data[p]>nearAlpha))return true
      }
      return false
    }
    for(let j=y;j<endY;j++){
      const old=a&&j>=a.top&&j<a.top+a.height
      const next=b&&j>=b.top&&j<b.top+b.height
      const i0=old?(j-a.top)*a.width-a.left:0
      const i1=next?(j-b.top)*b.width-b.left:0
      for(let i=x;i<endX;i++){
        const before=!!old&&i>=a.left&&i<a.left+a.width&&a.data[(i0+i)*4+3]>nearAlpha
        const after=!!next&&i>=b.left&&i<b.left+b.width&&b.data[(i1+i)*4+3]>nearAlpha
        if(before!==after)return true
      }
    }
    return false
  }
  for(let y=top;y<bottom;y+=block)for(let x=left;x<right;x+=block){
    if(differs(x,y,Math.min(x+block,right),Math.min(y+block,bottom)))
      mark((x+block/2)/scale-32,(y+block/2)/scale-32,block/(2*scale))
  }
}
export function maskSampler(pixels){
  if(!pixels)return {near:()=>false,river:()=>false}
  const {data,width,height,left,top,scale}=pixels
  function pixel(x,z){
    const i=Math.floor((x+32)*scale)-left,j=Math.floor((z+32)*scale)-top
    return i<0||i>=width||j<0||j>=height?-4:4*(j*width+i)
  }
  return {
    pixels,
    near:(x,z)=>data[pixel(x,z)+3]>nearAlpha,
    river(x,z){
      const i=pixel(x,z)
      return data[i+3]>20&&data[i+2]>data[i]
    }
  }
}
