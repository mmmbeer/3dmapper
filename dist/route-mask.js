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
export function maskSampler(pixels){
  if(!pixels)return {near:()=>false,river:()=>false}
  const {data,width,height,left,top,scale}=pixels
  function pixel(x,z){
    const i=Math.floor((x+32)*scale)-left,j=Math.floor((z+32)*scale)-top
    return i<0||i>=width||j<0||j>=height?-4:4*(j*width+i)
  }
  return {
    pixels,
    near:(x,z)=>data[pixel(x,z)+3]>15,
    river(x,z){
      const i=pixel(x,z)
      return data[i+3]>20&&data[i+2]>data[i]
    }
  }
}
