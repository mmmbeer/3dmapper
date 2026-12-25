import {bedPatches} from './bathymetry.js'
import {segments} from './segments.js'
import {clamp,rand} from './world.js'
import {trace,line,oval} from './map-pen.js'
import {mix} from './landscape-symbols.js'

// Reuse the bed brush's actual rotation, seed and footprint. Keep it on
// the water plane like the shoreline, including at shallow viewing angles.
export function bedPlate(world,land,project,within){
  const marks=[]
  bedPatches(world,patch=>{
    const {x,z,cx,cz,size,name,mask,level,seed,roll}=patch
    const p=project(x,z)
    if(!within(p,2*p.scale))return
    const a=roll(3)*Math.PI*2,cs=Math.cos(a),sn=Math.sin(a)
    const axis=(u,v)=>{
      const q=project(x+u*size,z+v*size)
      return [(q.x-p.x)/size/p.scale,(q.y-p.y)/size/p.scale]
    }
    const clip=[]
    if(mask!==127)segments.forEach((ring,i)=>{
      if(mask&(1<<i))clip.push(ring.map(([u,v])=>project(cx+u,cz+v)))
    })
    marks.push({...p,name,level,seed,clip,u:axis(cs,sn),v:axis(-sn,cs),r:clamp(size*p.scale,5,156)})
  })
  // Natural kelp has no saved brush. Use the placed stands, retaining
  // empty channels between them and avoiding duplicate painted stands.
  for(const [k,sites] of land.reefHabitat?.floor??[]){
    if(world.features?.[k]?.bed?.kelp)continue
    for(let i=0;i<sites.length;i+=9){
      const {x,z,name}=sites[i]
      if(name!=='kelp')continue
      const p=project(x,z)
      if(within(p,50))marks.push({...p,name,level:1,seed:Math.round(x*877+z*359),clip:[],r:clamp(.25*p.scale,5,42)})
    }
  }
  return marks
}

export function bedInk(c,m,p,mono,probe){
  if(!m.bed?.length)return
  c.save();c.beginPath();c.rect(0,0,m.width,m.height)
  for(const ring of m.sea)trace(c,ring,true)
  c.clip('evenodd')
  for(const mark of m.bed){
    const {name,x,y,r,level,seed,u,v}=mark
    const kelp=name==='kelp',reeds=name==='reeds'
    const ink=mono?p.ink:reeds?p.marsh:probe?(kelp?p.forest:p.deep):mix(p.deep,kelp?p.forest:p.ink,kelp?.72:.43)
    c.save()
    if(mark.clip.length){
      c.beginPath()
      for(const ring of mark.clip)trace(c,ring,true)
      c.clip()
    }
    c.translate(x,y)
    const roll=i=>rand(i,seed,731)
    const pen=clamp(r*.035,.72,1.8)
    if(!probe)c.globalAlpha=mono?.67:.78
    if(kelp||reeds||name==='columns'||name==='boulders'){
      for(let i=0;i<2+level*2;i++){
        const a=i*2.4,d=i?r*(.19+.51*roll(i)):0
        const X=d*Math.cos(a),Y=d*Math.sin(a)*.69
        const h=clamp(r*(.28+.23*roll(i+17)),3,22)
        if(reeds){
          line(c,[X-h*.56,Y,X+h*.56,Y],ink,pen*.8)
          for(const side of [-1,0,1]){
            const tip=X+side*h*.34,top=Y-h*(side?.68:1)
            line(c,[X,Y,tip,top],ink,pen)
            line(c,[tip,top,tip+side*h*.06,top-h*.2],mono||probe?ink:p.ink,pen*1.65)
          }
        }else if(kelp){
          for(const side of [-1,0,1]){
            const k=h*(side?.75:1)
            c.beginPath();c.moveTo(X,Y)
            c.bezierCurveTo(X+side*k*.52+k*.32,Y-k*.38,X+side*k*.28-k*.28,Y-k*.68,X+side*k*.44,Y-k)
            c.strokeStyle=ink;c.lineWidth=pen;c.stroke()
          }
        }else if(name==='columns'){
          const w=h*.22
          line(c,[X-w,Y,X-w,Y-h,X,Y-h-w,X+w,Y-h,X+w,Y],ink,pen)
          line(c,[X-w,Y-h,X,Y-h+w,X+w,Y-h],ink,pen*.7)
        }else oval(c,X,Y,h*.42,h*.29,null,ink,pen)
      }
    }else{
      const at=(a,b)=>[r*(a*u[0]+b*v[0]),r*(a*u[1]+b*v[1])]
      const stroke=(pts,w=1)=>line(c,pts.flat(),ink,pen*w)
      if(name==='ridge'||name==='ravine'||name==='drifts'){
        const dune=name==='drifts'
        for(const side of dune?[-1,0,1]:name==='ridge'?[0]:[-1,1]){
          const path=[]
          for(let j=0;j<=16;j++){
            const t=(j-8)/10,z=-.18*Math.sin(t*5)+side*(dune?.38:.15)
            path.push(at(t,z))
            if(!dune&&j%2)for(const s of side?[side]:[-1,1])
              stroke([at(t,z),at(t+.055,z+s*.22*(1-t*t))],.65)
          }
          stroke(path)
        }
      }else{
        const count=name==='mountain'?4:name==='hill'?2:3
        for(let j=0;j<count;j++){
          const path=[]
          for(let i=0;i<=28;i++){
            const a=i*Math.PI/14,d=(.83-j*.68/count)*(.9+.14*roll(i%28))
            const k=name==='mesa'?d/Math.max(.8,Math.abs(Math.cos(a)),Math.abs(Math.sin(a))):d
            const point=t=>at(k*t*Math.cos(a),k*t*Math.sin(a)*.82)
            path.push(point(1))
            if(name==='crater'&&j===count-1&&i%2)stroke([point(1),point(.65)],.72)
          }
          stroke(path,j?.74:1)
        }
        if(name==='mountain')stroke([at(-.21,.12),at(0,-.2),at(.21,.12)])
      }
    }
    c.restore()
  }
  c.restore()
}
