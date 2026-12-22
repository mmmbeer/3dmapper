import {Queue} from './priority-queue.js'
import {distance,inside} from './river-math.js'
import {inSite} from './outlines.js'
import {outlet} from './river-mouth.js'

// The maximum shallow cut allowed on a replacement channel.
export const saddleDepth=.12

// A saved outlet can sit above the new shoreline after a cliff is
// painted. Require a seaward slope and open water ahead of the old tip
// before treating an otherwise dry endpoint as a displaced mouth.
function shoreAhead(line,height,ocean){
  const end=line.at(-1),back=line.findLast(p=>distance(p,end)>.35)
  if(!back)return
  const angle=Math.atan2(end.z-back.z,end.x-back.x)
  for(const turn of [0,.48,-.48,1,-1,1.52,-1.52]){
    for(let i=1;i<=9;i++){
      const x=end.x+.1*i*Math.cos(angle+turn),z=end.z+.1*i*Math.sin(angle+turn)
      if(!inside(x,z)||height(x,z)>height(end.x,end.z)+.05)break
      if(height(x,z)<=.001&&ocean(x,z))return {x,z}
    }
  }
}

// Inspect only the last few hexes, stopping at the first junction.
// Never move a tributary pin, an inland lake or a water-to-water stroke.
function obstruction(line,height,ocean){
  const end=line.at(-1),y=p=>height(p.x,p.z)
  if(end.parent||end.joined||y(line[0])<=.001)return
  let i=line.length-1,shore
  while(i>0&&y(line[i])<=.001){
    if(ocean(line[i].x,line[i].z))shore=line[i]
    i--
  }
  if(!shore&&y(end)<=.001)return
  let highest=-Infinity,crest=-Infinity,foot,climb=0,run=0
  for(;i>=0&&run<4.6;i--){
    const p=line[i],h=y(p)
    if(h<=.001)break
    // A second rise farther upstream can be smaller than the one at
    // the mouth. Restart the comparison beyond the previous trough.
    highest=Math.max(highest,h)
    if(h>crest||climb&&h>crest-climb+.05){crest=h;climb=0}
    // Leave ordinary bed undulations to shallow channel incision.
    if(crest-h>.05&&crest-h>climb+.018){
      climb=crest-h
      foot=i
    }
    if(!i||p.parent||p.joined)break
    run+=distance(p,line[i-1])
  }
  if(foot===undefined)return
  if(!shore){
    if(highest-y(end)<.09&&y(line[foot])>.18)return
    shore=shoreAhead(line,height,ocean)
    if(!shore)return
  }
  return {foot,shore}
}

// Follow nearby low ground to the first suitable sea cell. The old
// mouth biases the search, but need not remain reachable. Use the same
// tracked triangle samples as the rest of the solve, including rejected
// alternatives, so a later brush edit can reopen a shorter course.
function bypass(start,shore,height,ocean,villages){
  const step=.2,limit=shore?distance(start,shore)+2.8:2.2
  const queue=new Queue(),best=new Map()
  const h=height(start.x,start.z)
  const source={x:start.x,z:start.z,h,low:h,cost:0,i:0,j:0,key:0}
  best.set(0,source)
  queue.push(source,0)
  while(queue.items.length){
    const {value:p}=queue.pop()
    if(best.get(p.key)!==p)continue
    if(p.h<=.001){
      const route=[]
      for(let q=p;q;q=q.prev)route.push({x:q.x,z:q.z})
      route.reverse()
      const curve=rounded(route,height,villages)
      const samples=[start]
      for(let i=1;i<curve.length;i++){
        const a=curve[i-1],b=curve[i]
        samples.push({x:(a.x+b.x)/2,z:(a.z+b.z)/2},b)
      }
      // Check the actual first wet sample after smoothing. A grazing
      // contact on a beach may have dry ground immediately beyond it.
      const tip=samples.findIndex(p=>height(p.x,p.z)<=.001)
      const bank=samples.slice(0,tip+1).reverse()
      if(ocean(bank[0].x,bank[0].z)&&outlet(bank,height,ocean,0))return samples.slice(1,tip+1)
      continue
    }
    for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
      if(!di&&!dj)continue
      const i=p.i+di,j=p.j+dj,key=128*i+j
      const length=step*(di&&dj?Math.SQRT2:1)
      if(best.get(key)?.cost<=p.cost+length)continue
      const x=start.x+i*step,z=start.z+j*step
      if(!inside(x,z)||Math.hypot(x-start.x,z-start.z)>limit)continue
      const h=height(x,z),mid=height((x+p.x)/2,(z+p.z)/2)
      const low=Math.min(p.low,mid,h)
      if(mid>p.low+saddleDepth||h>low+saddleDepth||h<=.001&&!ocean(x,z)||mid<=.001&&h>.001)continue
      const rise=Math.max(0,mid-p.h)+Math.max(0,h-mid)
      const turn=p.prev&&(di!==p.i-p.prev.i||dj!==p.j-p.prev.j)
      const cost=p.cost+length+rise*38+Math.max(0,h-low-.04)*10+(turn?.045:0)
      if(best.get(key)?.cost<=cost||villages.some(v=>inSite(v,[x,z],.12)))continue
      const q={x,z,h,i,j,key,cost,low,prev:p}
      best.set(key,q)
      queue.push(q,cost+(shore?.65*distance(q,shore):0))
    }
  }
}

function rounded(route,height,villages=[]){
  const curve=route.map((p,i)=>{
    if(!i||i===route.length-1)return p
    const a=route[i-1],b=route[i+1]
    return {x:(a.x+2*p.x+b.x)/4,z:(a.z+2*p.z+b.z)/4}
  })
  let low=Infinity
  for(let i=1;i<curve.length;i++){
    const a=curve[i-1],b=curve[i]
    if(villages.some(v=>inSite(v,[b.x,b.z],.12)))return route
    for(const h of [height(a.x,a.z),height((a.x+b.x)/2,(a.z+b.z)/2),height(b.x,b.z)]){
      if(h>low+.055)return route
      low=Math.min(low,h)
    }
  }
  return curve
}

// Round the turn where the new channel leaves the saved stroke. Stop
// short of the mouth and every pinned confluence on the approach.
function blendTurn(points,foot,height,villages){
  let a=foot,b=foot
  while(a>0&&!points[a].parent&&!points[a].joined&&distance(points[a],points[foot])<.45)a--
  while(b<points.length-1&&distance(points[b],points[foot])<.45)b++
  if(a===foot||b===foot||distance(points[b],points.at(-1))<.55)return
  let curve=points.slice(a,b+1)
  for(let i=0;i<5;i++)curve=rounded(curve,height,villages)
  for(let i=a+1;i<b;i++){
    const p=curve[i-a]
    points[i]={x:p.x,z:p.z,path:points[i].path,diverted:true}
  }
}

// A former outlet or pond can become dry at a waterfall landing.
// Only extend a free, lower end within one coastal tile of a steep
// descent. A real confluence or inundated basin already takes the flow.
function dryLanding(line,height,water){
  const end=line.at(-1),h=height(end.x,end.z)
  if(end.parent||end.joined||h<=.001||h>.95||height(line[0].x,line[0].z)<h+.42||
    water?.basinAt(end.x,end.z,h,end.path.width))return
  let run=0
  for(let i=line.length-2;i>=0;i--){
    const p=line[i]
    run+=distance(p,line[i+1])
    if(run>1.9||p.parent||p.joined)return
    const y=height(p.x,p.z)
    if(y<h-.055)return
    if(y>h+.42)return {foot:line.length-1}
  }
}

export function divertCoast(line,height,ocean,villages,water){
  for(const reverse of [false,true]){
    if(reverse&&height(line.at(-1).x,line.at(-1).z)<=.001)break
    const points=reverse?line.toReversed():line
    const block=obstruction(points,height,ocean)??dryLanding(points,height,water)
    if(!block)continue
    const {foot,shore}=block,start=points[foot]
    const route=bypass(start,shore,height,ocean,villages)
    if(!route)continue
    const result=points.slice(0,foot+1)
    for(const p of route)result.push({...p,path:start.path,diverted:true})
    if(shore){
      blendTurn(result,foot,height,villages)
      // Carry the shallow grade upstream across the approach to the
      // turn. A gentle rise here can otherwise split the current.
      for(let i=foot;i>=0&&distance(result[i],start)<1.2;i--){
        const p=result[i]
        if(p.parent||p.joined||height(p.x,p.z)>height(start.x,start.z)+saddleDepth)break
        p.diverted=true
      }
    }
    return reverse?result.reverse():result
  }
  return line
}
