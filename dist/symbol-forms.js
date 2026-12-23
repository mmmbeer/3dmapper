// All dimensions are local to the symbol. Keep the origin on the ground
// and use the same outline for the paint, the pen and route clipping.
import {rand,clamp} from './world.js'
import {line,stroke} from './map-pen.js'

// Shared vertices on rock facets and ice faces must move together.
// Give each side a slightly different taper, without jittering the pen.
export function profile(s){
  const r=i=>rand(i,s,619)-.5
  const span=1+.22*r(0),height=1+.22*r(1),lean=.18*r(2)
  const taper=.22*r(3),skew=.22*r(4),slope=.16*r(5)
  return points=>{
    for(let i=0;i<points.length;i+=2){
      const x=points[i],y=points[i+1]
      points[i]=x*(span+taper*(y+7)/13)+lean*y+skew*x*x/12
      points[i+1]=y*(height+slope*x/10)
    }
    return points
  }
}

export function woodland(c,m,p,masks,mono,tint,light){
  const {s,size,type}=m,{ink,paper}=p
  const r=i=>rand(s,i,1477)
  const k=size/20,pen=mono?clamp(1.18/k,.7,1.8):clamp(1.05/k,.54,1.45)
  const pine=type==='pine',shrub=type==='thicket'
  const h=shrub?11+3*r(0):18+4*r(0)
  const w=pine?5.4+2.4*r(1):8+2*r(1)
  const base=shrub?1:3.3+2.3*r(2),lean=(r(3)-.5)*3.5
  c.scale(k,k)
  const draw=(pts,width=1)=>line(c,pts,ink,width*pen)
  const trunk=[-2-2*r(4),0,-.8,-.6,-.5,-base-2,.7,-base-2,.9,-.4,2+2*r(5),0]
  masks.add(c,m,trunk)
  line(c,trunk,ink,pen*.85,paper)
  if(pine){
    const tiers=r(6)<.32?4:3
    const side=sign=>{
      const pts=[]
      for(let i=1;i<=tiers;i++){
        const t=i/tiers,slot=10+i*3+(sign<0?16:0)
        const y=-h+(h-base)*(.15+.85*t)+1.6*(r(slot)-.5)
        const span=w*(.34+.66*t)*(.88+.22*r(slot+1))
        const x=lean*(1-t)
        pts.push(x+sign*span,y)
        if(i<tiers)pts.push(x+sign*span*(.36+.28*r(slot+2)),y-1.1)
      }
      return pts
    }
    const left=side(-1),right=side(1)
    const crown=[lean,-h,...left,0,-base-.25]
    for(let i=right.length-2;i>=0;i-=2)crown.push(right[i],right[i+1])
    crown.push(lean,-h)
    masks.add(c,m,crown)
    line(c,crown,ink,pen,mono?paper:tint)
    if(mono){
      const shadow=[lean,-h+1,...right.map((v,i)=>i%2?v-.5:v*.78),0,-base-1]
      line(c,shadow,null,0,ink)
    }else{
      draw([lean,-h+3,lean*.5,-h*.58,2,-h*.48,0,-h*.51,.4,-base-3,3,-base-1.5],.73)
      if(size>19)line(c,[-w*.54,-base-2,-w*.25,-base-4],light,.85*pen)
    }
    return
  }
  const lobe=w*(.63+.24*r(6)),right=w*(.68+.21*r(7))
  const mid=-(h+base)*.5,top=-h+1.5,notch=base+.6+r(8)
  const canopy=ctx=>{
    ctx.moveTo(-lobe,mid)
    ctx.bezierCurveTo(-w,mid-2,-lobe,top,-w*.38,top+.7)
    ctx.bezierCurveTo(lean-2,top-2.4,lean+2,top-2,lean+3,top+.8)
    ctx.quadraticCurveTo(w,top+.6,right,mid-.4)
    ctx.bezierCurveTo(w+2,mid+1,w,-base-1,w*.54,-base)
    ctx.quadraticCurveTo(1,-base+1.5,0,-notch)
    ctx.bezierCurveTo(-w*.45,-base+2,-w-2,mid+3,-lobe,mid)
  }
  masks.add(c,m,canopy)
  c.beginPath();canopy(c)
  c.fillStyle=mono?paper:tint;c.fill();stroke(c,ink,pen)
  if(mono){
    draw([-3,mid+1,0,-notch,3,mid],.81)
    for(let j=0;j<3;j++)draw([2+j,-base-1-j,3+j,-base-3-j],.64)
  }else{
    line(c,[-lobe+.8,mid,-lobe+1.4,mid-2,-3,top+2],light,1.25*pen)
    draw([1,-notch-1,3,-notch-2,4,-notch-1.5,5,mid+.6],.72)
  }
}

export function hillShape(c,m,p,masks,mono,fill){
  const r=i=>rand(i,m.s,1909)
  const w=m.size*(.55+.15*r(0)),h=m.size*(m.type==='hill'?.34:.21)*(.99+.46*r(1))
  const crest=(r(2)-.5)*w*.63,shoulder=.24+r(3)*.36,fall=.29+.21*r(4)
  const hill=ctx=>{
    ctx.moveTo(-w,0)
    ctx.bezierCurveTo(-w*.54,-h*.12,crest-w*shoulder,-h,crest,-h)
    ctx.bezierCurveTo(crest+w*fall,-h,w*.59,-h*.19,w,0)
  }
  masks.add(c,m,hill)
  c.beginPath();hill(c)
  c.fillStyle=mono?p.paper:fill;c.fill()
  const pen=mono?clamp(m.size*.044,1,2.28):clamp(21/m.size,.54,1.45)*m.size/20
  stroke(c,p.ink,pen)
  if(m.snow&&mono)line(c,[crest-w*.39,-h*.61,crest-w*.16,-h*.5,crest,-h*.6,crest+w*.21,-h*.46,crest+w*.43,-h*.55],p.ink,pen*.54)
  const count=3+Math.floor(4*r(5))
  for(let i=0;i<count;i++){
    const t=i/count,x=crest+t*(w-crest)*.53,y=-h*(.84-t*t*.41)
    const len=h*(.18+.16*r(10+i))*(m.snow?.6:1)
    line(c,[x,y,x+len*.55,y+len],p.ink,pen*.52)
  }
}
