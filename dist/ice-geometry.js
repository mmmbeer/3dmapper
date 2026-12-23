import * as T from './lib/three.module.min.js'

// A submerged skirt, blue band at the waterline, fractured sides and a
// white crown. Each profile shares one mesh across all painted hexes.
export function bergShape(kind){
  const pos=[],rgb=[]
  const point=(a,r,y,offset)=>[Math.cos(a)*r+offset,y,Math.sin(a)*r]
  function triangle(a,b,c,tint){
    const color=new T.Color(tint)
    pos.push(...a,...b,...c)
    for(let i=0;i<3;i++)rgb.push(color.r,color.g,color.b)
  }
  const n=kind===1?8:9
  let previous
  const profile=[
    null,[[.84,.86,0],[.78,1,.04]],[[.7,.42,.09],[.26,.86,.22]],
    [[.79,.56,-.04],[.48,.89,-.09]],[[.94,.84,0],[.88,.99,0]]
  ][kind]
  // The submerged shoulder is wider than the crown. Depth is measured
  // in radii under water so low floes have a visible keel too.
  const layers=[[.72,-1,0],[1.23,-.52,-.03],[1.15,-.21,.01],[1,0,0],...profile]
  for(const [j,[radius,y,offset]] of layers.entries()){
    const ring=[]
    for(let i=0;i<n;i++){
      const a=i*Math.PI*2/n
      const r=radius*(.91+.085*Math.sin(41*i+kind))
      const v=y+(y<=0?0:Math.cos(i*21+kind)*(kind===2?.14:kind===3?.075:.035))
      ring.push(point(a,r,v,offset))
    }
    if(previous)for(let i=0;i<n;i++){
      const b=(i+1)%n
      const tint=j<=3?0x69d7ef:j===4?(i%3?0x72cde9:0x48b6d9):0xc5f2ff
      triangle(previous[i],ring[i],previous[b],tint)
      triangle(previous[b],ring[i],ring[b],j===4?0xabeaff:tint)
    }
    previous=ring
  }
  for(let i=0;i<n;i++)triangle(previous[i],[profile[1][2],kind===2?1.2:1,0],previous[(i+1)%n],0xf2feff)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.userData.waterline=n*6*3
  g.computeVertexNormals()
  return g
}
