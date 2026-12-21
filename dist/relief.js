// Compare opposing slopes rather than absolute altitude. A mountain pass
// has higher ground on two sides and falls away in the transverse direction.
const axes=[[1,0],[0,1],[.7071,.7071],[-.7071,.7071]]
export function reliefAt(height,x,z,h,radius){
  let valley=0,ridge=0,pass=0
  const sides=[]
  for(const [dx,dz] of axes){
    const a=height(x+dx*radius,z+dz*radius)-h
    const b=height(x-dx*radius,z-dz*radius)-h
    const up=Math.min(a,b),down=-Math.max(a,b)
    valley=Math.max(valley,up)
    ridge=Math.max(ridge,down)
    sides.push({up,down})
  }
  for(let i=0;i<4;i++)pass=Math.max(pass,Math.min(sides[i].up,sides[i^1].down))
  return {valley,ridge,pass}
}
