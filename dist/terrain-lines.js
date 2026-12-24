// Saved strokes are in map units. Width and strength are independent of the
// scenery scale. Positive Z points south, so a right turn from east is +Z.
export const lineTypes={canyon:'Canyon',pass:'Mountain pass',scarp:'Escarpment',fjord:'Fjord'}
export const cutsSeabed=line=>line.kind==='canyon'||line.kind==='scarp'
export const lineRadius=l=>[0,.56,.83,1.13][l.width]*(l.kind==='fjord'?1.12:1)
export const lineLength=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
const level=n=>Number.isInteger(n)&&n>=1&&n<=3
export function validLines(lines){
  let budget=0
  return Array.isArray(lines)&&lines.length<=500&&lines.every(l=>{
    if(!l||typeof l.kind!=='string'||!Object.hasOwn(lineTypes,l.kind)||!level(l.width)||!level(l.strength)||
      l.flip!==undefined&&typeof l.flip!=='boolean'||!Array.isArray(l.points)||l.points.length<2)return false
    return l.points.every((p,i)=>{
      if(!Array.isArray(p)||p.length!==2||!p.every(n=>Number.isFinite(n)&&Math.abs(n)<=31.9))return false
      const d=i?lineLength(l.points[i-1],p):0
      budget+=1+d*4
      return (!i||d>1e-6)&&budget<=48000
    })
  })
}

// Split long straight drags without favoring a particular pointer speed.
// This same centerline drives terrain, bridge spans, preview and ink.
export function samples(points,step=.2){
  const out=[points[0]]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],n=Math.ceil(lineLength(a,b)/step)
    for(let j=1;j<n;j++)out.push([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n])
    if(n)out.push(b)
  }
  return out
}

export function lineHit(lines,[x,z]){
  let nearest,best=Infinity
  for(const line of lines??[]){
    const ps=line.points
    for(let i=1;i<ps.length;i++){
      const [u,v]=ps[i-1],dx=ps[i][0]-u,dz=ps[i][1]-v
      const t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz)))
      const d=Math.hypot(x-u-t*dx,z-v-t*dz)
      if(d<=best&&d<lineRadius(line)*.84){nearest=line;best=d}
    }
  }
  return nearest
}

// A sparse lattice keeps edits local. At a bend use the nearest segment
// once, so dense pointer samples never deepen a cut or stack cliff faces.
export function reliefIndex(lines,n){
  if(!lines?.length)return
  const step=64/n,index=new Map()
  for(const line of lines){
    const points=samples(line.points,.55),r=lineRadius(line),hits=new Map()
    for(let i=1;i<points.length;i++){
      const [a,b]=points[i-1],[u,v]=points[i],dx=u-a,dz=v-b,len=Math.hypot(dx,dz)
      const lo=x=>Math.max(0,Math.ceil((x-r+32)/step)),hi=x=>Math.min(n,Math.floor((x+r+32)/step))
      const i0=lo(Math.min(a,u)),i1=hi(Math.max(a,u)),j1=hi(Math.max(b,v))
      for(let j=lo(Math.min(b,v));j<=j1;j++)for(let k=i0;k<=i1;k++){
        const x=k*step-32-a,z=j*step-32-b
        const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(len*len)))
        const d=Math.hypot(x-t*dx,z-t*dz)/r,id=j*(n+1)+k
        if(d>=1||hits.get(id)?.d<=d)continue
        const side=(dx*z-dz*x)/(len*r)*(line.flip?-1:1)
        hits.set(id,{line,d,side})
      }
    }
    for(const [id,hit] of hits){
      hit.next=index.get(id)
      index.set(id,hit)
    }
  }
  return index
}

const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
export function sculpt(hit,h,rough,detail){
  // Never fill existing water. Resolve intersections by deepest cut, then
  // feather the raised shoulder where another stroke already cut the rock.
  let bed=h,lift=0,stone=0,coast=0,shade=0
  for(let p=hit;p;p=p.next){
    const {line,side}=p,s=line.strength
    const d=p.d*(1+.09*rough+.04*detail)
    const edge=smooth((1-d)/.38)
    let floor=h,wall=0
    if(line.kind==='fjord'){
      // A continuous submerged core even across a high ridge. Blend the
      // sea floor outward without forming a dam at the open end.
      const channel=smooth((.84-d)/.39)
      const trough=-.21-.18*s+.15*d+.035*rough
      floor=h+Math.min(0,trough-h)*channel
      wall=edge*smooth((d-.38)/.2)
      coast=Math.max(coast,edge)
    }else if(h>.015){
      if(line.kind==='canyon'){
        const cut=smooth((.84-d)/.49)
        const bottom=Math.min(h,.04+h*[0,.36,.13,.045][s])
        const steps=.06*Math.sin(14*d+.44*rough)*cut*(1-cut)
        floor=h-(h-bottom)*(cut+steps)
        wall=smooth((d-.16)/.27)*edge
        shade=Math.max(shade,cut)
      }else if(line.kind==='pass'){
        // Compress steep relief toward a gently sloping saddle. Leave
        // approaches at their original grade wherever they are already low.
        const shoulder=[0,.62,.44,.28][s]
        const cut=smooth((1-d)/.84)
        floor=h-Math.max(0,h-shoulder)*cut*[0,.72,.9,.97][s]
        wall=.58*edge*smooth((d-.26)/.32)*smooth(h-.3)
      }else{
        const face=smooth((side+.19)/.38)
        const rise=(.24+.23*s)*edge*smooth(h/.3)
        lift=Math.max(lift,rise*Math.max(0,.69-face))
        floor=h-Math.min(Math.max(0,h-.055),rise*Math.max(0,face-.69))
        wall=edge*smooth((.42-Math.abs(side))/.25)
      }
    }
    stone=Math.max(stone,wall)
    bed=Math.min(bed,floor)
  }
  return {h:bed<h?bed:bed+lift,stone,coast,shade}
}

// Positive displacement deepens the bed. Keep a submerged shelf on the
// high side of a scarp and leave room above the ocean backdrop at -1.
export function bedProfile(hit,rough){
  let cut=0,shelf=0
  for(let p=hit;p;p=p.next){
    const d=p.d*(1+rough*1.7),strength=p.line.strength
    if(p.line.kind==='canyon'){
      const trough=smooth((.91-d)/.58)
      cut=Math.max(cut,trough*(.28+.23*strength))
    }else{
      const edge=smooth((1-d)/.4),face=smooth((p.side+.19)/.38)
      const rise=edge*(.22+.2*strength)
      cut=Math.max(cut,rise*Math.max(0,(face-.5)*2))
      shelf=Math.max(shelf,rise*Math.max(0,(.5-face)*2))
    }
  }
  return cut||-shelf
}

export const drawingLine=mode=>mode.tool==='Terrain'&&mode.category==='Lines'
