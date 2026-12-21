import {distance,bearing,closest,offset} from './landmarks.js'

// Local junction constraints after Parish & Müller (2001). Reuse a
// nearby exit or continue it across the road instead of introducing
// two staggered turns. Keep user roads intact, even at a new junction.
export function roadAccess(net,lines,center,range){
  const nodes=[]
  for(const line of lines){
    if(line.length<2)continue
    for(const path of [line,line.toReversed()]){
      const p=path[0]
      if(distance(p,center)>range)continue
      const road=net.nearest(p,.012)
      if(!road)continue
      const q=path.find(v=>distance(v,p)>.085)??path.at(-1)
      nodes.push({p:road.p,road:road.road,a:bearing(p,q),line})
    }
  }
  function join(p,road,out){
    const near=nodes.filter(n=>n.road===road&&distance(n.p,p)<.58).sort((a,b)=>distance(p,a.p)-distance(p,b.p))
    if(near.length){
      const n=near[0]
      if(near.some(t=>Math.cos(t.a-out)>-.48))return
      return {p:n.p,a:n.a+Math.PI,cross:true}
    }
    if(net.junctions.some(j=>distance(j.p,p)<.32))return
    return {p,a:out}
  }
  return {nodes,join}
}

// Evaluate a road at a distance either side of a projected junction.
// Curves are sampled along the centerline, not extended as a chord.
export function shoulder(road,p,heading,reach,side){
  let best
  for(let i=1;i<road.samples.length;i++){
    const a=road.samples[i-1],b=road.samples[i],u=[a.x,a.z],v=[b.x,b.z]
    const q=closest(p,u,v),d=distance(p,q)
    if(!best||d<best.d)best={d,q,i,step:Math.cos(bearing(u,v)-heading)>0?1:-1}
  }
  if(!best||best.d>.03)return
  let {q,i,step}=best
  for(let j=step===1?i:i-1;j>=0&&j<road.samples.length;j+=step){
    const t=road.samples[j],end=[t.x,t.z],len=distance(q,end)
    if(len>=reach){
      const a=bearing(q,end)
      if(Math.cos(a-heading)<.65)return
      return offset(offset(q,a,reach),a+side*Math.PI/2,road.width*.73+.037)
    }
    reach-=len;q=end
  }
}

// A short detour around a blocked frontage. Search a bounded local grid,
// then trim visible sections and soften corners only if the whole curve
// still clears the obstacle. Never turn a farm track into a regional road.
export function detour(start,end,allowed,height){
  const len=distance(start,end)
  if(len<.09||len>1.27||!allowed(end))return
  const angle=bearing(start,end),n=Math.ceil(len/.063),step=len/n
  const coord=(i,j)=>offset(offset(start,angle,i*step),angle+Math.PI/2,j*step)
  const open=[{p:start,i:0,j:0,cost:0,score:0}]
  const costs=new Map([[0,0]])
  function check(a,b){
    const span=distance(a,b),count=Math.max(1,Math.ceil(span/.017)),angle=bearing(a,b)
    let h=height(...a),rise=0
    for(let i=1;i<=count;i++){
      const q=offset(a,angle,span*i/count)
      if(!allowed(q))return
      const y=height(...q),delta=Math.abs(y-h)
      if(delta>.63*span/count+.001)return
      rise+=delta;h=y
    }
    return span+3*rise
  }
  function simplify(node){
    const pts=[]
    for(let u=node;u;u=u.prev)pts.unshift(u.p)
    const path=[start]
    for(let i=0;i<pts.length-1;){
      let j=pts.length-1
      while(j>i+1&&!check(pts[i],pts[j]))j--
      path.push(pts[j]);i=j
    }
    for(let pass=0;pass<3;pass++)for(let j=1;j<path.length-1;j++){
      const a=path[j-1],b=path[j+1],p=path[j]
      const q=p.map((x,k)=>x*.68+.16*(a[k]+b[k]))
      if(check(a,q)&&check(q,b))path[j]=q
    }
    const line=[start]
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],len=distance(a,b)
      for(let t=.018;t<len;t+=.018)line.push(offset(a,bearing(a,b),t))
      line.push(b)
    }
    return line
  }
  for(let k=0;k<340&&open.length;k++){
    open.sort((a,b)=>b.score-a.score)
    const v=open.pop()
    if(v.cost>costs.get(v.i*100+v.j))continue
    if(v.i===n&&v.j===0)return simplify(v)
    for(let u=-1;u<=1;u++)for(let t=-1;t<=1;t++){
      if(!u&&!t)continue
      const i=v.i+u,j=v.j+t,id=i*100+j
      if(Math.abs(j)>10||i< -4||i>n+3||costs.get(id)<=v.cost+step-.00001)continue
      const p=i===n&&j===0?end:coord(i,j)
      if(distance(p,end)+v.cost>1.56)continue
      const d=check(v.p,p)
      if(!d)continue
      const turn=v.prev?1-Math.cos(bearing(v.prev.p,v.p)-bearing(v.p,p)):0
      const cost=v.cost+d+.054*turn
      if(cost>=1.65||cost>=costs.get(id))continue
      costs.set(id,cost)
      open.push({i,j,p,cost,score:cost+distance(p,end),prev:v})
    }
  }
}
