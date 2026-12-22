// Store the direction toward land, signed distance to the sea edge and
// rock fraction. Use the interpolated waterline, even on steep cliffs where
// the first submerged sample can be almost as deep as the open ocean.
export function shoreline(sea,depth,rock,n){
  const stride=n+1,step=64/n,reach=2.4
  const field=new Int16Array(sea.length*4)
  // Open sea outside the finite propagation radius has a constant
  // distance, no gradient and no rock. Include one extra gradient sample
  // beyond the outermost cell reachable from a diagonal coastal edge.
  let left=n,right=0,top=n,bottom=0
  for(let i=0;i<sea.length;i++){
    field[4*i+2]=32767
    if(sea[i])continue
    const x=i%stride,z=Math.floor(i/stride)
    left=Math.min(left,x);right=Math.max(right,x)
    top=Math.min(top,z);bottom=Math.max(bottom,z)
  }
  if(left>right)return field
  const pad=Math.ceil(reach/step)+2
  const x0=Math.max(0,left-pad),x1=Math.min(n,right+pad)
  const z0=Math.max(0,top-pad),z1=Math.min(n,bottom+pad)
  const distance=new Float32Array(sea.length).fill(reach)
  const material=new Uint8Array(sea.length)
  const diagonal=Math.SQRT2*step
  function visit(i,j,length){
    if(sea[i]!==sea[j]){
      const a=Math.abs(depth[i]),b=Math.abs(depth[j])
      const d=length*(a+b>0?a/(a+b):.5)
      if(d<distance[i]){
        distance[i]=d
        material[i]=rock?.[sea[i]?j:i]??0
      }
    }else if(distance[j]+length<distance[i]){
      distance[i]=distance[j]+length
      material[i]=material[j]
    }
  }
  // Two chamfer sweeps approximate distances in linear time. Seed both
  // sides before propagation so a coast on either side can win a tie.
  function edge(i,j){
    if(sea[i]===sea[j])return
    visit(i,j,step)
    visit(j,i,step)
  }
  for(let z=z0;z<=z1;z++)for(let x=x0,i=z*stride+x0;x<=x1;x++,i++){
    if(x)edge(i,i-1)
    if(z)edge(i,i-stride)
  }
  for(const dir of [1,-1]){
    const first=dir>0?x0:x1
    for(let row=0;row<=z1-z0;row++){
      const z=dir>0?z0+row:z1-row
      for(let col=0,i=z*stride+first;col<=x1-x0;col++,i+=dir){
        if(col)visit(i,i-dir,step)
        if(!row)continue
        const prev=i-dir*stride
        visit(i,prev,step)
        if(col)visit(i,prev-dir,diagonal)
        if(col<x1-x0)visit(i,prev+dir,diagonal)
      }
    }
  }
  for(let i=0;i<distance.length;i++)if(!sea[i])distance[i]*=-1
  for(let z=z0;z<=z1;z++)for(let x=x0,i=z*stride+x0;x<=x1;x++,i++){
    const left=x?i-1:i,right=x<n?i+1:i,up=z?i-stride:i,down=z<n?i+stride:i
    const dx=distance[left]-distance[right],dz=distance[up]-distance[down]
    const scale=32767/Math.max(2*step,Math.sqrt(dx*dx+dz*dz))
    field[4*i]=Math.round(dx*scale)
    field[4*i+1]=Math.round(dz*scale)
    field[4*i+2]=Math.round(distance[i]*(32767/reach))
    const hardness=(4*material[i]+material[left]+material[right]+material[up]+material[down])/8
    field[4*i+3]=Math.round(hardness*32767/255)
  }
  return field
}

// Only depth samples on opposite sides of a sea edge seed the chamfer
// sweeps. Inland heights do not change that field. Keep one copy in the
// worker so cancelled edits cannot invalidate the renderer's wave data.
export function waveCache(exposureFor){
  let mask,rock,depth,shore,exposure
  function matches(sea){
    if(!mask||mask.length!==sea.length)return false
    for(let i=0;i<sea.length;i++)if(mask[i]!==sea[i])return false
    return true
  }
  function sameCoast(sea,n,ground){
    const stride=n+1
    for(let i=0;i<sea.length;i++){
      if(rock[i]!==ground.shoreRock[i])return false
      if(depth[i]===ground.shoreDepth[i])continue
      // Both cardinal and diagonal visits interpolate the crossing.
      for(let j=i-stride;j<=i+stride;j+=stride){
        if(j<0||j>=sea.length)continue
        if(sea[j]!==sea[i]||i%stride&&sea[j-1]!==sea[i]||i%stride<n&&sea[j+1]!==sea[i])return false
      }
    }
    return true
  }
  return (sea,n,ground)=>{
    const same=matches(sea)
    if(!same)exposure=exposureFor(sea,n)
    if(!same||!sameCoast(sea,n,ground)){
      mask=sea
      rock=ground.shoreRock.slice()
      depth=ground.shoreDepth.slice()
      shore=shoreline(sea,depth,rock,n)
    }
    return {shore,exposure}
  }
}
