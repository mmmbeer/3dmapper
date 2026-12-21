import {orchardGround} from './habitat.js'
import {inSite} from './outlines.js'
import {distance,bearing,closest} from './landmarks.js'
import {inside,fieldPoint,between,farmland,verge} from './parcels.js'
import {enclose,mergeEdges} from './edges.js'
import {homestead} from './homestead.js'
import {crops} from './farms.js'
import {rand,mix,validRural} from './world.js'

const half=Math.PI/2
// Keep turns, including the last turn before the closing chord. Store a
// small editable outline, never the meshes or the sampled terrain.
export function traceRegion(points,kind){
  if(points.length<3)return
  const keep=new Set([0,points.length-1]),stack=[[0,points.length-1]]
  while(stack.length&&keep.size<256){
    const [a,b]=stack.pop()
    let max=.018,k
    for(let i=a+1;i<b;i++){
      const d=distance(points[i],closest(points[i],points[a],points[b]))
      if(d>max){max=d;k=i}
    }
    if(k!==undefined){keep.add(k);stack.push([a,k],[k,b])}
  }
  const outline=[...keep].sort((a,b)=>a-b).map(i=>points[i])
  if(distance(outline[0],outline.at(-1))<.022)outline.pop()
  if(outline.length<3)return
  return [...outline[0],kind,outline]
}

// Intersections in pairs preserve cutouts and disconnected lobes at a
// concavity, including a stroke whose closing segment crosses itself.
function intervals(points,x){
  const crossings=[]
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [s,t]=points[j],[u,v]=points[i]
    if((s>x)!==(u>x))crossings.push(mix(t,v,(x-s)/(u-s)))
  }
  return crossings.sort((a,b)=>a-b)
}
// Intersect neighboring slices at every turn in the outline. Protect
// narrow notches even if their tips lie between two sampling columns.
function interior(poly,x,reach,left,right){
  const lo=Math.max(x-reach,left+.000001),hi=Math.min(x+reach,right-.000001)
  let ranges=intervals(poly,x)
  const probes=[lo,hi]
  for(const [u] of poly)if(u>lo&&u<hi)probes.push(u-.000001,u+.000001)
  for(const u of probes){
    const other=intervals(poly,u),next=[]
    for(let i=0;i<ranges.length;i+=2)for(let j=0;j<other.length;j+=2){
      const a=Math.max(ranges[i],other[j]),b=Math.min(ranges[i+1],other[j+1])
      if(b-a>.075)next.push(a,b)
    }
    ranges=next
  }
  return ranges
}
const bounds=(list,i)=>[Math.min(...list.map(p=>p[i])),Math.max(...list.map(p=>p[i]))]

function survey(item,w,net,plan,height,occupied,river){
  const outline=item[3]
  const [a,b]=bounds(outline,0),[c,d]=bounds(outline,1),origin=[(a+b)/2,(c+d)/2]
  const reach=Math.hypot(b-a,d-c)/2
  const near=p=>distance(origin,p)<reach+1.7
  const plots=plan.rural.filter(f=>!f.reason&&near(f.p))
  const walls=plan.boundaries.filter(poly=>near(poly[0]))
  const lots=plan.lots.filter(l=>near(l.p))
  const sites=w.villages.filter(v=>v[5]||near(v))
  const lines=[...plan.lanes,...plots.flatMap(f=>f.tracks)].filter(l=>l.some(near))
  const offRoad=verge(lines,net.strokes,origin,reach+.2),arable=farmland(w)
  const across=net.nearest(origin,Math.min(1.8,reach+.68))
  let angle=b-a>=d-c?0:half
  if(across){
    const {samples}=across.road
    let best=Infinity
    for(let i=1;i<samples.length;i++){
      const u=samples[i-1],v=samples[i],p=[u.x,u.z],q=[v.x,v.z]
      const gap=distance(origin,closest(origin,p,q))
      if(gap<best){best=gap;angle=bearing(p,q)}
    }
  }else{
    // The long axis of the traced shape sets the prevailing direction.
    let xx=0,zz=0,xz=0
    for(const [x,z] of outline){
      xx+=(x-origin[0])**2;zz+=(z-origin[1])**2;xz+=(x-origin[0])*(z-origin[1])
    }
    if(Math.abs(xx-zz)+Math.abs(xz)>.04*(xx+zz))angle=.5*Math.atan2(2*xz,xx-zz)
  }
  const co=Math.cos(angle),si=Math.sin(angle)
  const local=outline.map(([x,z])=>[(x-origin[0])*co+(z-origin[1])*si,(z-origin[1])*co-(x-origin[0])*si])
  const at=(u,v)=>[origin[0]+u*co-v*si,origin[1]+u*si+v*co]
  const bins=new Map(),cell=(x,z)=>x*128+z
  for(const lot of [...lots,...plots]){
    const [x,z]=lot.p,r=lot.r+.036
    for(let i=Math.floor(x-r);i<=x+r;i++)for(let j=Math.floor(z-r);j<=z+r;j++){
      const k=cell(i,j)
      if(!bins.has(k))bins.set(k,[])
      bins.get(k).push(lot)
    }
  }
  const usable=q=>!river(...q)&&!walls.some(poly=>inside(q,poly,.066))&&
    !plan.ports.some(t=>distance(t.base,q)<.15)&&
    !bins.get(cell(Math.floor(q[0]),Math.floor(q[1])))?.some(f=>
      distance(f.p,q)<f.r+.035&&(!f.poly||inside(q,f.poly,.026)))
  function free(q){
    const h=height(...q)
    return h>.118&&h<1.47&&arable(q)&&(item[2]!=='Orchard'||orchardGround(w,q))&&!occupied(...q)&&offRoad(q)&&usable(q)&&
      !sites.some(v=>inSite(v,q,.06))&&
      Math.abs(height(q[0]+.042,q[1])-height(q[0]-.042,q[1]))<.033&&
      Math.abs(height(q[0],q[1]+.042)-height(q[0],q[1]-.042))<.033
  }
  return {local,angle,at,free,usable,plots,lines}
}

// Sweep across the outline in a road-aligned frame. Split the dry
// intervals into gently bending bands. Every other seam reserves a lane.
function partition(survey,seed){
  const {local,at,free}=survey
  const [x0,x1]=bounds(local,0),[z0,z1]=bounds(local,1)
  const width=x1-x0,depth=z1-z0
  if(width<.15||depth<.13)return {lots:[],paths:[]}
  const scale=Math.max(1,Math.sqrt(width*depth/110))
  let bands=Math.max(1,Math.round(depth/(.74*scale)))
  // Give the last row in a large block its own frontage as well.
  if(bands>2&&bands%2)bands+=depth/bands>.715*scale?1:-1
  const span=depth/bands
  const cuts=Array.from({length:bands},(_,j)=>{
    const n=Math.max(1,Math.round(width/((.74+.23*rand(j,3,seed))*scale)))
    return Array.from({length:n+1},(_,k)=>x0+width/n*(k+(k&&k<n?(rand(j,k+10,seed)-.5)*.31:0)))
  })
  const seam=(i,x)=>z0+i*span+(i===0||i===bands?0:span*.105*Math.sin(x*2.3/scale+i*4+seed%11))
  const n=Math.ceil(width/.027),step=width/n,chains=[],lanes=[],active=[]
  let prev=[]
  for(let i=0;i<n;i++){
    const x=x0+(i+.5)*step,ys=interior(local,x,step,x0,x1),next=[]
    const ranges=[]
    for(let k=0;k<ys.length;k+=2){
      const from=ys[k]+.019,to=ys[k+1]-.019
      const count=Math.ceil((to-from)/.021)
      let start
      for(let t=0;t<=count;t++){
        const y=mix(from,to,t/(count||1))
        const ok=free(at(x,y))
        if(ok&&start===undefined)start=y
        if(start!==undefined&&(!ok||t===count)){
          const end=ok?y:y-.029
          if(end-start>.07)ranges.push([start,end])
          start=undefined
        }
      }
    }
    for(let j=0;j<bands;j++){
      const lo=seam(j,x),hi=seam(j+1,x)
      const gap=j%2===1?.051:.013
      if(j%2===1){
        if(ranges.some(([a,b])=>a<lo-.018&&b>lo+.018)){
          if(!active[j])lanes.push(active[j]=[])
          active[j].push(at(x,lo))
        }else active[j]=null
      }
      const col=cuts[j].findIndex(v=>v>x)
      for(const [a,b] of ranges){
        const l=Math.max(a,lo+gap),h=Math.min(b,hi-(j%2===0&&j<bands-1?.051:.013))
        if(h-l<.092)continue
        // Continue only over overlapping usable ground. A river separating
        // two runs must never become a field spanning the intervening gap.
        const match=prev.find(t=>!t.taken&&t.j===j&&t.col===col&&Math.min(t.h,h)-Math.max(t.l,l)>.06)
        const chain=match?.chain??[]
        if(match)match.taken=true
        else chains.push(chain)
        chain.push({x,l,h})
        next.push({j,col,l,h,chain})
      }
    }
    prev=next
  }
  const lots=[]
  for(const chain of chains){
    if(chain.length*step<.158||chain.reduce((a,t)=>a+step*(t.h-t.l),0)<.052)continue
    // Retreat from abrupt steps before interpolation so spurs of a
    // stream or the inward corner of a lasso stay outside the crop.
    for(const list of [chain,chain.toReversed()])for(let i=1;i<list.length;i++){
      list[i].l=Math.max(list[i].l,list[i-1].l-1.55*step)
      list[i].h=Math.min(list[i].h,list[i-1].h+1.55*step)
    }
    const front=[],back=[]
    for(let i=0;i<chain.length;i++){
      const t=chain[i],prev=chain[i-1]??t,next=chain[i+1]??t
      const l=Math.max(t.l,(prev.l+next.l+2*t.l)/4)
      const h=Math.min(t.h,(prev.h+next.h+2*t.h)/4)
      if(h-l<.066)break
      front.push(at(t.x,l));back.push(at(t.x,h))
    }
    if(front.length*step<.158)continue
    const poly=front.concat(back.reverse())
    const p=fieldPoint(poly,.5,.5),r=Math.max(...poly.map(q=>distance(q,p)))
    if(free(p))lots.push({poly,p,r})
  }
  return {lots,paths:lanes.filter(line=>line.length*step>.24)}
}

function closestLine(p,lines,range){
  let best
  for(const line of lines)for(let i=1;i<line.length;i++){
    const q=closest(p,line[i-1],line[i]),d=distance(q,p)
    if(d<range){best=q;range=d}
  }
  return best
}

function connect(lots,paths,survey,net,height,occupied){
  const {lines,usable}=survey
  function link(a,b,owner,width=0){
    const d=distance(a,b),n=Math.ceil(d/.018),line=[a]
    const near=lots.filter(f=>f!==owner&&distance(f.p,a)<f.r+d+.02)
    for(let i=1;i<=n;i++){
      const p=between(a,b,i/n)
      if(!usable(p)||height(...p)<.11||Math.abs(height(...p)-height(...line.at(-1)))>.012||
        distance(p,b)>width+.022&&occupied(...p)||owner&&inside(p,owner.poly)||
        near.some(f=>distance(f.p,p)<f.r+.014&&inside(p,f.poly,.011)))return
      line.push(p)
    }
    return line
  }
  const targets=p=>{
    const road=net.nearest(p,1.19),town=closestLine(p,lines,1.14)
    const options=[]
    if(road)options.push({q:road.p,to:'road',width:road.road.width*.8})
    if(town)options.push({q:town,to:'town'})
    return options.sort((a,b)=>distance(a.q,p)-distance(b.q,p))
  }
  const tracks=[]
  for(const line of paths){
    let best
    for(const end of [line[0],line.at(-1)])for(const {q,width} of targets(end)){
      const path=link(end,q,null,width)
      if(path&&(!best||path.length<best.length))best=path
    }
    if(best)tracks.push(best)
    tracks.push(line)
  }
  for(const lot of lots){
    const options=targets(lot.p)
    const shared=closestLine(lot.p,tracks,lot.r+.31)
    if(shared)options.unshift({q:shared,to:'lane'})
    for(const {q,to,width} of options){
      const {poly}=lot
      let entry,dist=Infinity
      for(let i=0;i<poly.length;i++){
        const p=closest(q,poly[i],poly[(i+1)%poly.length]),d=distance(q,p)
        if(d<dist){dist=d;entry=p}
      }
      const path=link(entry,q,lot,width)
      if(!path||path.length<2)continue
      lot.access=path
      lot.to=to
      if(dist>.15)tracks.push(path)
      break
    }
  }
  return tracks
}

export function regionProposal(item,plan,w,net,height,occupied,river){
  if(!item?.[3]||!validRural(item))return {reason:'Trace a smaller region inside the map'}
  const seed=rand(Math.round(item[0]*147),Math.round(item[1]*147),w.seed)*1e7|0
  const surveyData=survey(item,w,net,plan,height,occupied,river)
  const {lots,paths}=partition(surveyData,seed)
  if(!lots.length)return {reason:'No room for crops here. Include more open land'}
  const tracks=connect(lots,paths,surveyData,net,height,occupied)
  const orchard=item[2]==='Orchard',farms=[],fields=[],plots=[]
  const houses=surveyData.plots.flatMap(f=>f.farms)
  for(const [i,lot] of lots.entries()){
    const {poly,p,r,access,to}=lot
    let serial=0
    const roll=()=>rand(i,serial++,seed+19)
    const crop=orchard?['#83a744','#acbe5d']:crops[Math.floor(roll()*crops.length)]
    const field={poly,p,r,crop,orchard,trees:[]}
    if(orchard){
      const across=Math.min(12,Math.max(1,Math.round(distance(poly[0],fieldPoint(poly,1,0))/.13)))
      for(let j=0;j<across;j++){
        const u=(j+.47+.06*roll())/across
        const deep=Math.min(12,Math.max(1,Math.round(distance(fieldPoint(poly,u,0),fieldPoint(poly,u,1))/.133)))
        for(let k=0;k<deep;k++){
          const tree=fieldPoint(poly,u,(k+.45+.1*roll())/deep)
          if(orchardGround(w,tree))field.trees.push({p:tree,size:.06+.016*roll(),tint:roll()})
        }
      }
    }
    enclose(field,seed,access?.[0])
    const house=homestead(field,height,houses,seed)
    if(house){houses.push(house);farms.push(house)}
    fields.push(field)
    const links=access?[access]:[]
    plots.push({item,p,r,poly,face:surveyData.angle-half,fields:[field],farms:house?[house]:[],tracks:links,to})
  }
  for(const access of tracks)if(!plots.some(f=>f.tracks.includes(access))){
    const plot=plots.reduce((a,b)=>distance(a.p,access[0])<distance(b.p,access[0])?a:b)
    plot.tracks.unshift(access)
  }
  mergeEdges(fields,surveyData.plots.flatMap(f=>f.fields))
  return {item,plots,fields,farms,tracks:plots.flatMap(f=>f.tracks),lots:[],lanes:[],walls:[],ports:[]}
}
