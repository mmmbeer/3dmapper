// Store the direction toward land, signed distance to the sea edge and
// rock fraction. Use the interpolated waterline, even on steep cliffs where
// the first submerged sample can be almost as deep as the open ocean.
export function shoreline(sea,depth,rock,n){
  const stride=n+1,step=64/n,reach=2.4
  const field=new Int16Array(sea.length*4)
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
  for(let z=0,i=0;z<=n;z++)for(let x=0;x<=n;x++,i++){
    if(x)edge(i,i-1)
    if(z)edge(i,i-stride)
  }
  for(const dir of [1,-1]){
    let i=dir>0?0:sea.length-1
    for(let z=0;z<=n;z++)for(let x=0;x<=n;x++,i+=dir){
      if(x)visit(i,i-dir,step)
      if(!z)continue
      const prev=i-dir*stride
      visit(i,prev,step)
      if(x)visit(i,prev-dir,diagonal)
      if(x<n)visit(i,prev+dir,diagonal)
    }
  }
  for(let i=0;i<distance.length;i++)if(!sea[i])distance[i]*=-1
  for(let z=0,i=0;z<=n;z++)for(let x=0;x<=n;x++,i++){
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
