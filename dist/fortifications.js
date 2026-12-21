import {distance,bearing,offset} from './landmarks.js'
import {between} from './parcels.js'
import {inside} from './outlines.js'
import {laneWidth} from './scale.js'

// A gate belongs to a crossing, never to the length of a masked wall.
// Measure stations around the entire ring so a corner or array seam
// cannot split one approach into two openings.
export function fortify(poly,streets,net,plan,dry,occupied=()=>false,lots=[]){
  const posts=[],crossings=[],joins=new Map()
  let length=0
  const roads=new Set()
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],d=distance(a,b)
    const n=Math.ceil(d/.035),heading=bearing(a,b)
    const corner=Math.cos(heading-bearing(poly.at(i-1),a))<.86
    for(let j=0;j<n;j++){
      const p=between(a,b,j/n)
      posts.push({p,s:length+d*j/n,heading,corner:!j&&corner})
    }
    for(const seg of net.segments(between(a,b,.5),d/2+.13))roads.add(seg)
    length+=d
  }
  if(length<.16)return
  const gap=(s,t)=>Math.min(Math.abs(s-t),length-Math.abs(s-t))
  function approach(a,b,width,line,j){
    const dx=b[0]-a[0],dz=b[1]-a[1]
    if(inside(a,poly)===inside(b,poly)&&Math.hypot(dx,dz)<.075)return
    let start=0
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length],d=distance(p,q)
      const x=q[0]-p[0],z=q[1]-p[1],det=x*dz-z*dx
      if(Math.abs(det)>1e-10){
        const u=a[0]-p[0],v=a[1]-p[1]
        const t=(u*dz-v*dx)/det,r=(u*z-v*x)/det
        if(t>=-1e-7&&t<=1.0000001&&r>=-1e-7&&r<=1.0000001){
          const center=between(p,q,t)
          const angle=bearing(a,b)+(det>0?-1:1)*Math.PI/2
          // A square approach keeps the arch narrow even on a diagonal.
          const half=Math.max(.062,width*.5+.045)
          const s=Math.max(0,Math.min(length,start+d*t))
          const shared=crossings.find(g=>gap(g.s,s)<half+g.half+.023||distance(g.center,center)<half+g.half+.014)
          if(!shared)crossings.push({center,s,half,angle,width})
          else if(line&&distance(center,shared.center)>.008){
            if(!joins.has(line))joins.set(line,[])
            joins.get(line).push({j,center,shared})
          }
        }
      }
      start+=d
    }
  }
  // Give the drawn highway precedence over a side lane at a junction.
  for(const {a,b,road} of [...roads].sort((a,b)=>b.road.width-a.road.width))
    approach([a.x,a.z],[b.x,b.z],road.width)
  for(const line of streets)for(let j=1;j<line.length;j++)approach(line[j-1],line[j],laneWidth,line,j)

  // Bend generated lanes into the shared throat. Only edit the derived
  // lane, keeping the original road stroke and building frontages intact.
  for(const [line,items] of joins){
    let limit=line.length
    for(const {j,center,shared} of items.reverse()){
      if(j>=limit)continue
      const {angle,center:gate}=shared
      const normal=angle+(inside(line[j-1],poly)?-1:1)*Math.PI/2
      const entry=offset(gate,normal,-.068),exit=offset(gate,normal,.068)
      let start=j-1,end=j
      while(start>0&&distance(line[start],center)<.115)start--
      while(end+1<limit&&distance(line[end],center)<.115)end++
      const joinsRoad=net.nearest(gate,.02)&&end===line.length-1&&distance(line[end],gate)<.32
      const bend=joinsRoad?[line[start],entry,gate]:[line[start],entry,gate,exit,line[end]]
      if(bend.some((p,i)=>i&&[.25,.5,.75,1].some(t=>!dry(between(bend[i-1],p,t)))))continue
      if(joinsRoad)line.splice(start+1,line.length,entry,gate)
      else line.splice(start+1,end-start-1,entry,gate,exit)
      limit=start
    }
  }

  const towers=[],events=[]
  function tower(p,gate=false,angle=0){
    if(towers.some(q=>distance(q,p)<(gate?.077:.186)))return
    towers.push(p)
    plan.walls.push({p,gate,angle})
  }
  const cache=new Map()
  function clear(p){
    if(!cache.has(p))cache.set(p,canBuild(p))
    return cache.get(p)
  }
  const canBuild=p=>{
    if(!dry(p)||occupied(...p))return false
    const near=net.nearest(p,.135)
    return !near||near.d>near.road.width*.52+.021
  }
  for(const {center,s,half,angle,width} of crossings){
    const p=offset(center,angle,-half),q=offset(center,angle,half)
    if(![p,center,q].every(dry))continue
    plan.gates.push({p,q,width})
    // The throat stays fixed. Short stretches of curtain wall turn
    // back from its jambs to meet the original perimeter.
    events.push({s,in:p,out:q,gate:true})
    for(const v of [p,q])if(clear(v))tower(v,true,-angle)
  }
  for(const {p,s,heading,corner} of posts){
    if(crossings.some(g=>gap(g.s,s)<g.half+.012||distance(g.center,p)<g.half))continue
    let v=p
    // Skirt roads running alongside the rampart on spare ground.
    // Neither a set-back nor a wall may cross a protected building.
    if(!clear(v)&&dry(p)&&net.nearest(p,.13)){
      const normal=heading+Math.PI/2
      const near=net.nearest(p,.13),side=Math.cos(bearing(near.p,p)-normal)>=0?1:-1
      for(const delta of [.024,.041,.063,.082,.104,.128]){
        const alt=offset(p,normal,delta*side)
        if(!clear(alt)||lots.some(l=>l.corners&&distance(l.p,alt)<.20&&
            (inside(alt,l.corners,.033)||l.corners.some(c=>distance(c,alt)<.039))))continue
        v=alt
        break
      }
    }
    if(!clear(v))continue
    events.push({s,in:v,out:v,corner})
  }
  events.sort((a,b)=>a.s-b.s)
  const span=(p,q)=>{
    const d=distance(p,q)
    if(d<.002)return
    const n=Math.ceil(d/.035)
    for(let i=0;i<n;i++){
      const a=i?between(p,q,i/n):p,b=i+1===n?q:between(p,q,(i+1)/n),m=between(a,b,.5)
      if([a,b,m].every(clear))plan.walls.push({p:a,q:b})
    }
  }
  for(let i=0;i<events.length;i++){
    const a=events[i],b=events[(i+1)%events.length]
    if((b.s-a.s+length)%length>.31)continue
    span(a.out,b.in)
    if(!a.gate&&(a.corner||i%15===0)&&!net.nearest(a.in,.082))tower(a.in)
  }
}
