const visible=[]
// Split crossing faces at the waterline so a whole fin never flashes from
// below the reflections to above them. The streams copy the points immediately.
const left=[0,0,0],right=[0,0,0]
function cut(p,a,b){
  const t=a[1]/(a[1]-b[1])
  p[0]=a[0]+(b[0]-a[0])*t
  p[2]=a[2]+(b[2]-a[2])*t
}
function split(g,a,b,c,color,shade){
  cut(left,a,b)
  cut(right,a,c)
  const upper=a[1]>=0
  const tip=upper?g:g.underwater,base=upper?g.underwater:g
  tip.tri(a,left,right,color,Math.min(1,1+a[1]*.68),shade)
  base.quad(left,b,c,right,color,Math.min(1,1+(b[1]+c[1])*.68),shade)
}
export function drawFacets(g,facets,waterline=false){
  const cam=g.camera?.position??{x:0,y:100,z:0}
  // The cached map depth is read-only. Cull the far hull and draw the
  // remaining facets far to near, including the independently moving fins.
  visible.length=0
  for(const f of facets){
    const {a,b,c,closed}=f
    const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2],i=c[0]-a[0],j=c[1]-a[1],k=c[2]-a[2]
    const nx=v*k-w*j,ny=w*i-u*k,nz=u*j-v*i
    const dx=cam.x-a[0],dy=cam.y-a[1],dz=cam.z-a[2]
    const sign=nx*dx+ny*dy+nz*dz<0?-1:1
    if(closed&&sign<0)continue
    f.distance=(dx-(u+i)/3)**2+(dy-(v+j)/3)**2+(dz-(w+k)/3)**2
    f.shade=.76+.43*sign*(.38*nx+.87*ny+.31*nz)/Math.max(1e-8,Math.sqrt(nx*nx+ny*ny+nz*nz))
    visible.push(f)
  }
  visible.sort((a,b)=>b.distance-a.distance)
  for(const {a,b,c,color,shade} of visible){
    if(waterline&&g.underwater){
      const u=a[1]>=0,v=b[1]>=0,w=c[1]>=0
      if(u!==v||u!==w){
        if(v===w)split(g,a,b,c,color,shade)
        else if(u===w)split(g,b,c,a,color,shade)
        else split(g,c,a,b,color,shade)
        continue
      }
    }
    const height=(a[1]+b[1]+c[1])/3
    const layer=height<0?g.underwater??g:g
    layer.tri(a,b,c,color,Math.max(.23,1+Math.min(0,height)*2.05),shade)
  }
}
