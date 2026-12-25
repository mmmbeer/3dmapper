import {badlandRise,drylandPlan,saltProfile} from './drylands.js'
import {ease} from './climate.js'
import {center,clamp,hex,key,localSeed,rand,span} from './world.js'
import {surfaces} from './biomes.js'
import {mix} from './landscape-symbols.js'
import {trace,stroke} from './map-pen.js'

export const dryShades={27:'badlands',28:'plateau',33:'salt'}

// Trace the finished upper shoulder once, including inland holes. Only
// keep slopes descending from a plateau, never the adjoining mountain.
function cliffs(world,land,{fields,n},contours){
  const top=surfaces[28].level+.37,level=top-.18
  const rings=contours(n,fields.base,level,(x,z)=>({x,z,visible:true}))
  const cell=(x,z)=>world.cells[key(...hex(x,z))]
  const result=[]
  for(const ring of rings){
    const smooth=ring.map(({x,z},i)=>{
      const a=ring.at(i-1),b=ring[(i+1)%ring.length]
      return {x:.4*x+.3*(a.x+b.x),z:.4*z+.3*(a.z+b.z)}
    })
    const points=smooth.map(({x,z},i)=>{
      const prev=smooth.at(i-2),next=smooth[(i+2)%ring.length]
      const nx=next.z-prev.z,nz=prev.x-next.x
      const d=.36/(Math.hypot(nx,nz)||1)
      let dx=nx*d,dz=nz*d
      if(land.elevation(x+dx,z+dz)>land.elevation(x-dx,z-dz)){dx=-dx;dz=-dz}
      if(cell(x-dx,z-dz)!==28)return null
      const foot=land.elevation(x+dx,z+dz)
      if(foot>level-.12)return null
      // Project the lip at the plateau top. The sampled shoulder itself
      // can be hidden by that same lip, even from a high camera.
      return {x,z,h:Math.max(top,land.elevation(x,z)),foot:{x:x+dx,z:z+dz,h:Math.max(0,foot)}}
    })
    if(points.some(Boolean))result.push({role:'plateau',points})
  }
  return result
}

// Use the editor's signed relief before general grade, noise and coastal
// leveling. A height threshold alone loses the salt pans on sloping land.
function strata(world,land,tiles,role,contours){
  // Match the 3D lattice for rock. Narrow salt ridges need a half step.
  const salt=role==='salt',n=salt?640:320,stride=n+1,step=span/n
  const radius=Math.ceil(1.2/step)
  const values=new Float32Array(stride**2),weights=new Float32Array(values.length)
  const active=[]
  for(const k of tiles){
    const [q,r]=k.split(',').map(Number),[x,z]=center(q,r)
    const plan=drylandPlan(q,r,world.seed,localSeed(world,k),world.variants?.[k])
    const a=Math.round(x/step)+n/2,b=Math.round(z/step)+n/2
    for(let j=b-radius;j<=b+radius;j++)for(let i=a-radius;i<=a+radius;i++){
      const u=(i-n/2)*step-x,v=(j-n/2)*step-z,d=u*u+v*v
      if(d>=1.44||i<=0||j<=0||i>=n||j>=n)continue
      const idx=j*stride+i,w=ease((1.44-d)/1.28)
      if(!weights[idx])active.push(idx)
      weights[idx]+=w
      values[idx]+=w*(salt?-saltProfile(plan,u,v):badlandRise(plan,u,v))
    }
  }
  for(const idx of active)values[idx]/=Math.max(1,weights[idx])
  const result=[]
  for(const [rank,level] of (salt?[.09]:[.055,.23,.42]).entries()){
    const rings=contours(n,values,level,(x,z)=>({x,z,visible:true}),0,
      active.length<30000?active:null)
    for(const ring of rings){
      if(ring.length<5)continue
      const points=ring.map(({x,z},i)=>{
        const a=ring.at(i-1),b=ring[(i+1)%ring.length]
        x=.6*x+.2*(a.x+b.x)
        z=.6*z+.2*(a.z+b.z)
        return {x,z,h:land.elevation(x,z)}
      })
      // The middle stratum sheds short ribs toward the foot of the butte.
      if(!salt&&rank===1)for(const point of points){
        const {x,z,h}=point
        const k=Math.round(z/step+n/2)*stride+Math.round(x/step+n/2)
        const dx=values[k-1]-values[k+1],dz=values[k-stride]-values[k+stride]
        const t=Math.min(.14/(Math.hypot(dx,dz)||1),.23),u=x+t*dx,v=z+t*dz
        point.foot={x:u,z:v,h:Math.min(h,land.elevation(u,v))}
      }
      result.push({role,rank,points})
    }
  }
  return result
}

export function drylandContours(world,land,data,contours){
  const groups={plateau:[],badlands:[],salt:[]}
  for(const k in world.cells){
    const role=dryShades[world.cells[k]]
    if(role)groups[role].push(k)
  }
  const bands=groups.plateau.length?cliffs(world,land,data,contours):[]
  for(const role of ['badlands','salt'])if(groups[role].length){
    for(const band of strata(world,land,groups[role],role,contours))bands.push(band)
  }
  return bands
}

// Retain gaps. Closing a hidden run would draw a straight line across
// a pass or a nearer ridge. Routes and towns paint over these surface marks.
export function drylandPlate(bands,project,within,hidden,inCut){
  const result=[]
  for(const {role,rank,points} of bands){
    let visible=0
    const path=points.map(point=>{
      if(point){
        const {x,z,h,foot}=point,p=project(x,z,h)
        if(h>.01&&within(p,100)&&!inCut(x,z)&&!hidden(x,z,h+.055)){
          visible++
          if(foot){
            const plane=project(foot.x,foot.z,h)
            p.foot=project(foot.x,foot.z,foot.h)
            // Don't draw an invisible rear wall across its own top.
            if((plane.x-p.x)*(p.foot.x-p.x)+(plane.y-p.y)*(p.foot.y-p.y)<0)p.foot={x:p.x,y:p.y}
          }
          return p
        }
      }
      return {visible:false}
    })
    if(visible>1)result.push({role,rank,path,closed:visible===path.length})
  }
  return result
}

function hachures(c,path,ink,weight){
  c.beginPath()
  for(let i=0;i<path.length;i++){
    const a=path[i],b=path[(i+1)%path.length]
    if(!a.visible||!b.visible)continue
    const length=Math.hypot(b.x-a.x,b.y-a.y)
    if(length<2.6)continue
    const count=Math.min(16,Math.ceil(length/6))
    for(let j=0;j<count;j++){
      const t=j/count,r=rand(i,j,571)
      const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t
      const dx=a.foot.x+(b.foot.x-a.foot.x)*t-x,dy=a.foot.y+(b.foot.y-a.foot.y)*t-y
      const size=Math.hypot(dx,dy)
      if(size<3)continue
      const k=(.34+.64*r)*Math.min(1,50/size)
      c.moveTo(x,y)
      c.lineTo(x+dx*k*.54+1.5*r-.75,y+dy*k*.54)
      c.lineTo(x+dx*k,y+dy*k)
    }
  }
  stroke(c,ink,weight)
}

// Clip one network of fine, irregular crust cracks to the pans. Nested
// contours leave the central islands of annular pans clear.
function saltPans(c,bands,p,mono,probe){
  const rings=bands.filter(b=>b.role==='salt'&&b.closed)
  if(!rings.length)return
  c.save();c.beginPath()
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
  for(const {path} of rings){
    trace(c,path,true)
    for(const {x,y} of path){
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
    }
  }
  if(!mono){
    c.fillStyle=probe?p.salt:mix(p.salt,p.river,.22)
    c.fill('evenodd')
  }
  c.clip('evenodd')
  if(!probe){
    c.beginPath()
    const d=clamp(rings[0].path[0].scale*.16,11,32)
    const point=(i,j)=>[(i+((j+1)&2)*.25+.43*rand(i,j,17))*d,(j*.45+.24*rand(i,j,28))*d]
    for(let j=Math.floor(y0/d/.9)-2;j<y1/d/.9+2;j++){
      for(let i=Math.floor(x0/d)-2;i<x1/d+2;i++){
        const a=point(i,2*j),b=point(i,2*j+1)
        c.moveTo(...a);c.lineTo(...b);c.lineTo(...point(i+(j%2?-1:1),2*j))
        if(rand(i,j,57)>.22){c.moveTo(...b);c.lineTo(...point(i,2*j+2))}
      }
    }
    stroke(c,mono?p.ink:mix(p.salt,p.stone,.43),mono?.57:.83)
  }
  c.restore()
}

export function drylandInk(c,bands,p,mono,probe,style){
  if(!bands?.length)return
  saltPans(c,bands,p,mono,probe)
  const weight=style==='woodcut'?1.4:style==='survey'?.74:1
  for(const {role,rank,path,closed} of bands){
    const salt=role==='salt',cliff=role==='plateau'
    const color=mono?p.paper:p[role],edge=mono?p.ink:probe?color:mix(p.ink,color,.27)
    c.beginPath()
    trace(c,path,closed)
    if(!closed&&path[0].visible&&path.at(-1).visible){
      c.moveTo(path.at(-1).x,path.at(-1).y);c.lineTo(path[0].x,path[0].y)
    }
    if(cliff){
      if(!mono)stroke(c,probe?color:color+'ce',5*weight)
      stroke(c,edge,1.85*weight)
      hachures(c,path,edge,weight)
    }else if(salt){
      if(!mono)stroke(c,color,clamp(path.find(a=>a.visible).scale*.11,4,15))
      stroke(c,edge,1.15*weight)
      c.setLineDash([5,4,2,6])
      stroke(c,color,1.55*weight)
      c.setLineDash([])
    }else{
      if(closed&&!mono){
        c.fillStyle=probe?color:rank?mix(color,p.paper,.27*rank)+'cd':color+'c0'
        c.fill()
      }
      stroke(c,edge,(rank?1:1.65)*weight)
      if(rank===1)hachures(c,path,edge,.8*weight)
    }
  }
}
