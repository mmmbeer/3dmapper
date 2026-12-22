// Mesh triangles may straddle both sides of a narrow stream. After a scale
// change a new summit can lift just one corner and reverse the current.
// Project the slope of each segment onto its actual terrain vertices.
// Coincident endpoints and tributaries therefore share the same grade.
function weights(p,step,stride){
  const u=(p.x+32)/step,v=(p.z+32)/step
  const i=Math.floor(u),j=Math.floor(v),k=i+j*stride,a=u-i,b=v-j
  return a+b<=1?[[k,1-a-b],[k+1,a],[k+stride,b]]:
    [[k+1,1-b],[k+stride,1-a],[k+stride+1,a+b-1]]
}

export function gradeChannels(channels,base,heights,n){
  const constraints=[],step=64/n
  for(const {samples,delta} of channels){
    if(delta)continue
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i]
      if(Math.min(a.h,b.h)<.12)continue
      const diff=new Map(weights(b,step,n+1))
      for(const [k,w] of weights(a,step,n+1))diff.set(k,(diff.get(k)??0)-w)
      const terms=[]
      for(const [k,w] of diff){
        const h=base[k]
        if(Math.abs(w)<1e-7)continue
        // Do not drain a lake, bury a shore or excavate an entire mountain
        // under a hand-drawn crossing. Allow more relief on high ground.
        const low=Math.min(heights[k],Math.max(.095,h-Math.min(.73,.1+.31*h)))
        const high=h+Math.min(.26,Math.max(0,h-.19)*.19)
        terms.push({k,w,low,high})
      }
      constraints.push(terms)
    }
  }
  // Alternating traversal keeps either stroke direction equivalent. Avoid
  // global mesh passes and bound work even for an obstructed channel.
  for(let pass=0;pass<48;pass++){
    let changed=false
    for(let i=0;i<constraints.length;i++){
      const terms=constraints[pass%2?constraints.length-i-1:i]
      let rise=0,norm=0
      for(const {k,w,low,high} of terms){
        rise+=heights[k]*w
        if(w>0?heights[k]>low:heights[k]<high)norm+=w*w
      }
      if(rise<.0001||norm<1e-6)continue
      const correction=rise/norm
      for(const {k,w,low,high} of terms){
        heights[k]=Math.max(low,Math.min(high,heights[k]-correction*w))
      }
      changed=true
    }
    if(!changed)break
  }
}
