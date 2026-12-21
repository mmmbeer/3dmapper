// Approximate wind fetch for three incoming wave directions. Carry energy
// downwind one grid row at a time, sampling between the two upwind cells.
// Land blocks each direction independently. Open map edges supply full swell.
export function waveExposure(sea,n){
  const stride=n+1,step=64/n
  const exposure=new Uint8Array(3*sea.length)
  const row=new Float32Array(stride)
  function sweep(channel,dx,recovery){
    const decay=Math.exp(-step*Math.hypot(1,dx)/recovery)
    const weight=Math.abs(dx),start=dx>0?0:n,inc=dx>0?1:-1
    row.fill(1)
    for(let z=0;z<=n;z++){
      let side=1
      for(let x=start;x>=0&&x<=n;x+=inc){
        const k=z*stride+x,above=row[x]
        const incoming=above+(side-above)*weight
        side=above
        row[x]=sea[k]?1-(1-incoming)*decay:0
        exposure[3*k+channel]=Math.round(255*row[x])
      }
    }
  }
  // Long swell needs a longer stretch of open sea than short wind waves.
  sweep(0,.41,7.5)
  sweep(1,-.36,4.6)
  sweep(2,.81,2.2)
  return exposure
}
