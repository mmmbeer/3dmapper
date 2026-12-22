import {dist,lerp,EPS} from './road-geometry.js'

// Find the cut on one leg and its tangent, even for a two-point leg.
function cut(line,i,dir,reach){
  for(;;i+=dir){
    const a=line[i],b=line[i+dir],d=dist(a,b)
    if(d>=reach)return {index:i+dir,p:lerp(a,b,reach/d),dx:(b[0]-a[0])/d,dz:(b[1]-a[1])/d}
    reach-=d
  }
}

function cubic(a,b,c,d,t){
  const ab=lerp(a,b,t),bc=lerp(b,c,t),cd=lerp(c,d,t)
  return lerp(lerp(ab,bc,t),lerp(bc,cd,t),t)
}

// Fit both halves with a common tangent through the guide point. The
// outer handles follow the terrain route where the curve rejoins it.
function bend(left,pin,right,reach){
  const span=dist(left.p,right.p)
  if(span<reach*.12)return null
  const dx=(right.p[0]-left.p[0])/span,dz=(right.p[1]-left.p[1])/span
  const steps=Math.ceil(5+Math.min(3,reach*4)+9*(1-span/(2*reach)))
  function half({p,dx:ux,dz:uz},sign){
    const a=[pin[0]+sign*.46*reach*dx,pin[1]+sign*.46*reach*dz]
    const b=[p[0]-.26*reach*ux,p[1]-.26*reach*uz]
    return Array.from({length:steps},(_,i)=>cubic(pin,a,b,p,(i+1)/steps))
  }
  return [...half(left,-1).reverse(),pin,...half(right,1)]
}

// At a headland the outer handles may both be over water. A short
// inside arc stays within half its reach of the original guide point.
function insideBend(a,pin,b){
  return Array.from({length:13},(_,i)=>{
    const t=i/12
    return lerp(lerp(a,pin,t),lerp(pin,b,t),t)
  })
}

function safe(arc,height,protectedAt){
  let prev=height(...arc[0])
  if(prev<=.022||protectedAt(arc[0]))return false
  for(let i=1;i<arc.length;i++){
    const a=arc[i-1],b=arc[i],length=dist(a,b),n=Math.ceil(length/.04)
    for(let j=1;j<=n;j++){
      const p=lerp(a,b,j/n),h=height(...p)
      if(h<=.022||protectedAt(p)||Math.abs(h-prev)>.36*length/n+.002)return false
      prev=h
    }
  }
  return true
}

// Work only at joins between independently routed legs. Restrict each
// side to less than half a leg so successive bends cannot overlap.
export function roundJoins(line,joins,height,protectedAt){
  if(joins.length<3)return line
  const run=[0],out=[]
  for(let i=1;i<line.length;i++)run.push(run[i-1]+dist(line[i-1],line[i]))
  let start=0
  for(let j=1;j<joins.length-1;j++){
    const i=joins[j],pin=line[i],a=line[i-1],b=line[i+1]
    const dot=(pin[0]-a[0])*(b[0]-pin[0])+(pin[1]-a[1])*(b[1]-pin[1])
    if(dot>.975*dist(a,pin)*dist(pin,b)||protectedAt(pin))continue
    const limit=Math.min(.95,.47*(run[i]-run[joins[j-1]]),.47*(run[joins[j+1]]-run[i]))
    for(let reach=limit;reach>.06;reach*=.6){
      const left=cut(line,i,-1,reach),right=cut(line,i,1,reach)
      if(line.slice(left.index+1,right.index).some(protectedAt))continue
      let arc=bend(left,pin,right,reach)
      if(!arc)continue
      if(!safe(arc,height,protectedAt)){
        if(reach>.34||dist(left.p,right.p)<reach)continue
        arc=insideBend(left.p,pin,right.p)
        if(!safe(arc,height,protectedAt))continue
      }
      for(let k=start;k<=left.index;k++)out.push(line[k])
      if(dist(out.at(-1),left.p)<EPS)arc.shift()
      if(dist(line[right.index],right.p)<EPS)arc.pop()
      out.push(...arc)
      start=right.index
      break
    }
  }
  return out.concat(line.slice(start))
}
