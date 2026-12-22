import {distance,ring,closest} from './landmarks.js'
import {inside} from './outlines.js'
import {between} from './parcels.js'
import {lotFloor} from './biomes.js'
import {hex,key} from './world.js'

export {bounds,average,directions,sides,margin,survey,ramparts}

const bounds=(poly,i)=>[Math.min(...poly.map(p=>p[i])),Math.max(...poly.map(p=>p[i]))]
const average=ps=>ps.reduce((a,p)=>[a[0]+p[0]/ps.length,a[1]+p[1]/ps.length],[0,0])
const sides=[[1,0],[0,1],[-1,0],[0,-1]]
const directions=[...sides,[1,1],[-1,1],[-1,-1],[1,-1]]
function margin(p,poly){
  let gap=Infinity
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[j],b=poly[i],x=b[0]-a[0],z=b[1]-a[1]
    const u=p[0]-a[0],v=p[1]-a[1]
    const t=Math.max(0,Math.min(1,(x*u+z*v)/(x*x+z*z||1)))
    gap=Math.min(gap,(u-t*x)**2+(v-t*z)**2)
  }
  return Math.sqrt(gap)
}
// Sample a clearance mask inside the lasso. A bank, impassable ridge or
// inlet can divide one settlement into independently accessible quarters.
function survey(poly,height,river,net,w,holes,valley){
  const [a,b]=bounds(poly,0),[c,d]=bounds(poly,1)
  const span=Math.max(b-a,d-c)
  const step=span<.72 ? .026 : Math.max(.043,span/200)
  const width=Math.ceil((b-a)/step)+4,rows=Math.ceil((d-c)/step)+4
  const origin=[(a+b-step*(width-1))/2,(c+d-step*(rows-1))/2]
  const point=(x,z)=>[origin[0]+step*x,origin[1]+step*z]
  const index=p=>Math.round((p[0]-origin[0])/step)+width*Math.round((p[1]-origin[1])/step)
  const cells=Array(width*rows)
  const land=p=>height(...p)>lotFloor&&!river(...p)&&!holes.some(h=>inside(p,h))
  const dry=p=>inside(p,poly)&&land(p)
  const open=p=>dry(p)&&margin(p,poly)>.045&&ring(p,.043,8).every(land)
  const edge=(span<.72 ? .048 : .057)+step*.73
  for(let z=2;z<rows-2;z++)for(let x=2;x<width-2;x++){
    const p=point(x,z)
    if(!dry(p)||margin(p,poly)<edge||holes.some(h=>inside(p,h,edge)))continue
    const h=height(...p)
    const biome=w.cells?.[key(...hex(...p))]
    if(biome===6||(!valley&&(h>1.82||[3,15,16].includes(biome))))continue
    const probes=ring(p,edge,8)
    if(probes.some(q=>!land(q)))continue
    const grade=Math.max(...probes.map(q=>Math.abs(height(...q)-h)))/edge
    if(grade>.46)continue
    const i=x+z*width
    cells[i]={i,x,z,p,h,grade,cost:Infinity,gap:Infinity,road:net.nearest(p,step*.82)}
  }
  const groups=[]
  const neighbor=(v,[x,z])=>cells[v.i+x+z*width]
  for(const cell of cells){
    if(!cell||cell.group)continue
    const group=[cell],queue=[]
    cell.group=group
    for(const v of group){
      for(const dir of sides){
        const u=neighbor(v,dir)
        if(!u){if(!v.depth){v.depth=1;queue.push(v)};continue}
        if(!u.group){u.group=group;group.push(u)}
      }
    }
    for(const v of queue)for(const dir of directions){
      const u=neighbor(v,dir)
      if(u&&u.group===group&&!u.depth){u.depth=v.depth+1;queue.push(u)}
    }
    if(group.length*step*step>.054)groups.push(group)
  }
  groups.sort((a,b)=>b.length-a.length)
  return {cells,groups,point,index,step,width,neighbor,dry,open,poly,height,net}
}

// Walk exposed cell sides in order, then remove the grid stair steps
// without smoothing across a concavity or into the river.
function ramparts(group,g){
  const edges=new Map(),stride=g.width+1
  function add(x,z,u,v){
    const k=x+stride*z
    if(!edges.has(k))edges.set(k,[])
    edges.get(k).push(u+stride*v)
  }
  for(const v of group){
    const {x,z}=v
    if(!g.neighbor(v,sides[3]))add(x,z,x+1,z)
    if(!g.neighbor(v,sides[0]))add(x+1,z,x+1,z+1)
    if(!g.neighbor(v,sides[1]))add(x+1,z+1,x,z+1)
    if(!g.neighbor(v,sides[2]))add(x,z+1,x,z)
  }
  const loops=[]
  while(edges.size){
    const first=edges.keys().next().value,loop=[]
    let k=first
    do{
      loop.push(g.point(k%stride-.5,Math.floor(k/stride)-.5))
      const e=edges.get(k)
      if(!e)break
      const next=e.pop()
      if(!e.length)edges.delete(k)
      k=next
    }while(k!==first)
    if(loop.length<4)continue
    const smooth=loop.map((p,i)=>{
      const q=average([loop.at(i-1),p,loop[(i+1)%loop.length]])
      return g.open(q)?q:p
    })
    const out=[]
    // Long straight runs use one wall span. Keep turns along both banks.
    function simplify(a,b){
      const u=smooth[a],v=smooth[b%smooth.length]
      let m=g.step*.53,cut
      for(let i=a+1;i<b;i++){
        const d=distance(smooth[i],closest(smooth[i],u,v))
        if(d>m){m=d;cut=i}
      }
      if(!cut&&b-a>1)for(let i=1;i<b-a;i++){
        if(!g.open(between(u,v,i/(b-a)))){cut=a+i;break}
      }
      if(cut){simplify(a,cut);simplify(cut,b)}
      else out.push(u)
    }
    const mid=Math.floor(smooth.length/2)
    simplify(0,mid);simplify(mid,smooth.length)
    if(out.length>=3)loops.push(out)
  }
  return loops
}
