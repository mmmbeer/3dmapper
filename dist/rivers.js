import {reliefAt} from './relief.js'
// River geometry is derived, never serialized. Keep hand-drawn strokes as
// the canonical data so erasing a tributary can undo every downstream change.
import {centerline} from './strokes.js'
import {clamp,mix,noise,rand} from './world.js'
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const ease=t=>{t=clamp(t);return t*t*(3-2*t)}
const bin=(x,z)=>Math.floor(x)*128+Math.floor(z)
const inside=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<31.95

// Shared min-heap for least-cost terrain paths and river graph traversal.
export class Queue {
  items=[]
  push(value,cost){
    const h=this.items
    let i=h.length
    while(i>0 && h[(i-1)>>1].cost>cost){h[i]=h[(i-1)>>1];i=(i-1)>>1}
    h[i]={value,cost}
  }
  pop(){
    const h=this.items, first=h[0], last=h.pop()
    if(h.length){
      let i=0
      while(i*2+1<h.length){
        let k=i*2+1
        if(k+1<h.length&&h[k+1].cost<h[k].cost)k++
        if(last.cost<=h[k].cost)break
        h[i]=h[k];i=k
      }
      h[i]=last
    }
    return first
  }
}

// Label sea-connected water before incision. A closed, zero-height lake
// should never produce a coastal fan or outrank an actual ocean outlet.
export function drainage(getHeight,n=320,seed=931){
  const stride=n+1,size=stride*stride,step=64/n
  const point=i=>[i%stride*step-32,Math.floor(i/stride)*step-32]
  const index=(x,z)=>clamp(Math.round((x+32)/step),0,n)+stride*clamp(Math.round((z+32)/step),0,n)
  const sea=new Uint8Array(size),fifo=new Int32Array(size)
  let head=0,tail=0
  function visit(i){
    if(!sea[i]&&getHeight(i)<=.0001){sea[i]=1;fifo[tail++]=i}
  }
  for(let i=0;i<=n;i++){visit(i);visit(size-1-i);visit(i*stride);visit(i*stride+n)}
  while(head<tail){
    const i=fifo[head++]
    if(i%stride)visit(i-1)
    if(i%stride<n)visit(i+1)
    if(i>=stride)visit(i-stride)
    if(i<size-stride)visit(i+stride)
  }
  const ocean=(x,z)=>!!sea[index(x,z)]
  // Resolve channels against the same triangles that are rendered. A
  // diagonal not on a mesh edge can cross a high lip between two low cells.
  function sample(x,z){
    const u=clamp((x+32)/step,0,n),v=clamp((z+32)/step,0,n)
    const i=Math.min(n-1,Math.floor(u)),j=Math.min(n-1,Math.floor(v))
    const k=i+stride*j,a=u-i,b=v-j
    return a+b<=1?getHeight(k)*(1-a-b)+getHeight(k+1)*a+getHeight(k+stride)*b:
      getHeight(k+1)*(1-b)+getHeight(k+stride)*(1-a)+getHeight(k+stride+1)*(a+b-1)
  }
  const resistance=new Float32Array(size)
  function flowCost(i,h){
    if(resistance[i])return resistance[i]
    if(h<=.0001)return .2
    const [x,z]=point(i)
    const local=reliefAt(sample,x,z,h,.57),wide=reliefAt(sample,x,z,h,1.18)
    const hollow=clamp(2.6*local.valley+wide.valley)
    const crest=local.ridge+.45*wide.ridge
    return resistance[i]=.32+(1-hollow)*.98+crest*5+Math.max(0,h-.35)*.72
  }

  // Keep the intent of a drag as a cost corridor. Either endpoint can be
  // upstream. Search only near the guide, leaving room to round spurs.
  function follow(guide){
    if(guide.length<2)return null
    let start=guide[0],end=guide.at(-1)
    const reverse=sample(...start)<sample(...end)
    if(reverse)[start,end]=[end,start]
    if(sample(...start)<.02)return null
    if(index(...start)===index(...end))return [guide[0],guide.at(-1)]
    const corridor=new Float32Array(size).fill(Infinity)
    const radius=Math.ceil(3.2/step)
    for(let k=1;k<guide.length;k++){
      const [x,z]=guide[k-1],dx=guide[k][0]-x,dz=guide[k][1]-z
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/step))
      for(let m=0;m<=count;m++){
        const i=index(x+dx*m/count,z+dz*m/count),col=i%stride,row=Math.floor(i/stride)
        for(let a=Math.max(0,col-radius);a<=Math.min(n,col+radius);a++)
        for(let b=Math.max(0,row-radius);b<=Math.min(n,row+radius);b++){
          const j=b*stride+a,d=((a-col)**2+(b-row)**2)*step*step
          if(d<corridor[j])corridor[j]=d
        }
      }
    }
    const path=search(start,new Map(),end,corridor)
    return reverse?path?.reverse():path
  }
  // The drainage search pins the outlet and finds a safe valley. Pick
  // a winding channel within it by comparing cross sections from bank
  // to bank. Each candidate keeps its cheapest connected upstream path.
  function meander(line,sinks){
    const run=[0],last=line.length-1
    for(let i=1;i<=last;i++)run.push(run[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]))
    if(run[last]<.85)return line
    const source=index(...line[0]),roll=i=>rand(source,i,seed+457)
    let side=roll(0)<.5?-1:1,from=0,to=.48+.68*roll(1),start=0,end=side*(.39+.24*roll(2)),bend=3
    let prev=[{point:line[0],h:sample(...line[0]),cost:0,offset:0}]
    for(let i=1;i<=last;i++){
      const [x,z]=line[i],h=sample(x,z),ds=run[i]-run[i-1]
      // Alternating bars deflect flow on broad flats. Vary their spacing
      // and strength with the map seed, fading out at the exact junction.
      while(run[i]>to){
        from=to
        to+=.98+.98*roll(bend++)
        start=end
        side=-side
        end=side*(.33+.31*roll(bend++))
      }
      const a=line[Math.max(0,i-2)],b=line[Math.min(last,i+2)]
      const dx=b[0]-a[0],dz=b[1]-a[1],span=Math.hypot(dx,dz)||1
      const grade=Math.max(0,sample(...a)-sample(...b))/span
      const straight=span/(run[Math.min(last,i+2)]-run[Math.max(0,i-2)]||1)
      const room=ease((straight-.66)/.32)/(1+2.7*grade)
      const target=mix(start,end,ease((run[i]-from)/(to-from)))*room*ease((run[last]-run[i])/.91)
      const next=[],base=sample(...line[i-1])
      for(let j=-7;j<=7;j++){
        const offset=j*.09
        if(j&&(i===last||Math.abs(offset)>room*.66))continue
        const point=j?[x-dz/span*offset,z+dx/span*offset]:line[i]
        const y=sample(...point)
        // Keep the banks below divides and out of other watercourses.
        if(j&&(!inside(...point)||y<.01||y>h+.037||sinks.has(index(...point))))continue
        let cost=Infinity,parent
        for(const p of prev){
          const length=Math.hypot(point[0]-p.point[0],point[1]-p.point[1])
          if((j||p.offset)&&(length>ds*1.72||length<ds*.44))continue
          const mid=sample((point[0]+p.point[0])*.5,(point[1]+p.point[1])*.5)
          const rise=Math.max(0,mid-p.h)+Math.max(0,y-mid)
          if((j||p.offset)&&(rise>Math.max(0,h-base)+.014||mid<.0001))continue
          const value=p.cost+rise*21+.34*(offset-p.offset)**2+.08*(length-ds)**2
          if(value<cost){cost=value;parent=p}
        }
        if(parent)next.push({point,h:y,offset,parent,
          cost:cost+(offset-target)**2+6*Math.max(-.05,y-h)})
      }
      prev=next
    }
    const path=[]
    for(let p=prev[0];p;p=p.parent)path.push(p.point)
    return path.reverse()
  }
  function trace(start,channels=[],water){
    const source=index(...start),sinks=new Map()
    for(const c of channels)if(!c.delta)for(const p of c.samples){
      if(p.h>.02&&p.h<=getHeight(source)+.03)sinks.set(index(p.x,p.z),p)
    }
    if(getHeight(source)<.08||sinks.has(source))return null
    water?.targets(sinks,source)
    return search(start,sinks)
  }
  function search(start,sinks,target,corridor){
    const source=index(...start),goal=target?index(...target):-1
    const coastward=target&&getHeight(goal)<=.0001
    const costs=new Float64Array(size).fill(Infinity),prev=new Int32Array(size)
    const queue=new Queue()
    costs[source]=0;queue.push(source,0)
    while(queue.items.length){
      const {value:i,cost}=queue.pop()
      if(cost>costs[i])continue
      const y=getHeight(i)
      if(target?i===goal:y<=.0001||sinks.has(i)){
        const p=sinks.get(i),end=target??(p?[p.x,p.z]:point(i))
        let line=[end]
        for(let j=prev[i];j!==source;j=prev[j])line.push(point(j))
        line.push(start);line.reverse()
        if(!target&&line.length<4)return null
        // Stop a seaward drag at the first shore. Refuse a divide that
        // would require the river to tunnel through a mountain.
        let low=Infinity
        for(let j=0;j<line.length;j++){
          const h=sample(...line[j])
          if(coastward&&h<=.0001){line.length=j+1;break}
          if(target&&h>low+.34)return null
          low=Math.min(low,h)
        }
        if(!target)line=meander(line,sinks)
        for(let pass=0;pass<(target?3:2);pass++){
          const before=line.slice()
          for(let j=1;j<line.length-1;j++){
            const pt=before[j],mid=pt.map((a,k)=>(before[j-1][k]+2*a+before[j+1][k])/4)
            const h=sample(...mid)
            if(h>.0001&&h<=sample(...pt)+.018)line[j]=mid
          }
        }
        return line
      }
      for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
        if(!(dx||dz)||i%stride+dx<0||i%stride+dx>n)continue
        const j=i+dx+stride*dz
        if(j<0||j>=size||costs[j]<=cost)continue
        const h=getHeight(j),off=corridor?.[j]??0
        if(!Number.isFinite(off)||target&&!coastward&&h<=.0001||coastward&&y<=.0001&&h>.0001)continue
        const mid=dx===dz?(getHeight(i+dx)+getHeight(i+stride*dz))*.5:(h+y)*.5
        const rise=Math.max(0,mid-y)+Math.max(0,h-mid)
        const length=step*(dx&&dz?Math.SQRT2:1)
        const next=cost+length*(flowCost(j,h)+off*.92)+rise*42+rise*rise*245
        if(next<costs[j]){prev[j]=i;costs[j]=next;queue.push(j,next)}
      }
    }
    return null
  }
  return {ocean,trace,follow}
}

function samples(path){
  const line=centerline(path).map(([x,z])=>({x,z,path}))
  if(!path.linear)return line
  // Merged and imported polylines may have long segments. Sample the
  // interior as well so carving and the green bank follow the drawn line.
  const points=[line[0]]
  let extra=Math.max(0,16000-line.length)
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],n=Math.min(extra+1,Math.ceil(distance(a,b)/.14))
    for(let j=1;j<n;j++){
      points.push({x:mix(a.x,b.x,j/n),z:mix(a.z,b.z,j/n),path})
      extra--
    }
    points.push(b)
  }
  return points
}
// If a loose endpoint stops on a beach, continue its tangent just far
// enough to meet the ocean. Leave joins, cliffs and inland lakes alone.
function reachSea(line,height,ocean){
  if(line.length<9)return
  for(const reversed of [false,true]){
    if(reversed)line.reverse()
    const end=line.at(-1),prev=line.at(-8),d=distance(end,prev)
    if(!end.parent&&!end.joined&&d>.18&&height(end.x,end.z)>.001&&height(end.x,end.z)<.37){
      const angle=Math.atan2(end.z-prev.z,end.x-prev.x)
      for(const turn of [0,.35,-.35,.72,-.72]){
        const out=[]
        for(let k=1;k<=10;k++){
          const x=end.x+.078*k*Math.cos(angle+turn),z=end.z+.078*k*Math.sin(angle+turn)
          if(!inside(x,z)||height(x,z)>.4)break
          out.push({x,z,path:end.path})
          if(height(x,z)<=.001){
            if(ocean(x,z))line.push(...out)
            break
          }
        }
        if(line.at(-1)!==end)break
      }
    }
    if(reversed)line.reverse()
  }
}
function root(p){
  while(p.parent){if(p.parent.parent)p.parent=p.parent.parent;p=p.parent}
  return p
}
function join(a,b){a=root(a);b=root(b);if(a!==b){a.parent=b;b.joined=true}}
function connect(lines){
  // Project stroke ends onto nearby channels. For a stroke that crosses
  // another, fuse only at the intersection, never along parallel reaches.
  const bins=new Map()
  for(const line of lines){
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],dx=b.x-a.x,dz=b.z-a.z
      for(let x=Math.floor(Math.min(a.x,b.x));x<=Math.max(a.x,b.x);x++)
      for(let z=Math.floor(Math.min(a.z,b.z));z<=Math.max(a.z,b.z);z++){
        const id=bin(x,z)
        if(!bins.has(id))bins.set(id,[])
        const bucket=bins.get(id)
        for(const [c,d] of bucket){
          if(c.path===a.path)continue
          const ux=d.x-c.x,uz=d.z-c.z,det=dx*uz-ux*dz
          if(Math.abs(det)<1e-9)continue
          const t=((c.x-a.x)*uz-(c.z-a.z)*ux)/det,v=((c.x-a.x)*dz-(c.z-a.z)*dx)/det
          if(t>=0&&t<=1&&v>=0&&v<=1)join(t<.5?a:b,v<.5?c:d)
        }
        bucket.push([a,b])
      }
    }
  }
  for(const line of lines)for(const p of [line[0],line.at(-1)]){
    let best=Infinity,match
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      for(const [a,b] of bins.get(bin(p.x+dx,p.z+dz))||[]){
        if(p.path===a.path)continue
        for(const q of [a,b]){
          const d=distance(p,q)
          if(d<best&&d<clamp(.2+q.path.width*.4,.26,.56)){best=d;match=q}
        }
      }
    }
    if(match)join(p,match)
  }
}

function network(lines,height,ocean,water){
  connect(lines)
  for(const line of lines)reachSea(line,height,ocean)
  const nodes=[],edges=[],seen=new Set()
  function node(p){
    p=root(p)
    if(!p.node){
      const {x,z}=p,h=height(x,z)
      p.node={x,z,h,sea:ocean(x,z),adj:[],up:[],down:[],cost:Infinity,id:nodes.length,
        flow:0,run:0,bed:h,ends:0}
      nodes.push(p.node)
    }
    return p.node
  }
  for(const line of lines){
    // Measure heading change over a bank-width on either side. A reach
    // exported below usually contains just two adjacent samples.
    for(let i=1;i<line.length-1;i++){
      const p=line[i]
      let j=i-1,l=i+1
      while(j>0&&i-j<16&&distance(p,line[j])<.48)j--
      while(l<line.length-1&&l-i<16&&distance(p,line[l])<.48)l++
      const a=line[j],b=line[l],v=node(p)
      const dot=((p.x-a.x)*(b.x-p.x)+(p.z-a.z)*(b.z-p.z))/(distance(a,p)*distance(p,b)||1)
      v.bend=Math.max(v.bend??0,clamp((1-dot)*1.65))
    }
    let a=node(line[0])
    for(let i=1;i<line.length;i++){
      const b=node(line[i])
      if(a===b)continue
      const id=Math.min(a.id,b.id)+':'+Math.max(a.id,b.id)
      if(!seen.has(id)){
        const edge={a,b,length:distance(a,b),path:line[i].path}
        a.adj.push([b,edge]);b.adj.push([a,edge]);edges.push(edge);seen.add(id)
      }
      a=b
    }
    a.ends++
  }
  // Use all ocean outlets in a component. For an inland sketch pick its
  // lowest terminal, with stroke direction breaking near-level ties.
  const queue=new Queue()
  for(const start of nodes){
    if(start.seen)continue
    const component=[start],outlets=[]
    start.seen=true
    for(const p of component){
      if(p.sea&&p.adj.length===1)outlets.push(p)
      for(const [q] of p.adj)if(!q.seen){component.push(q);q.seen=true}
    }
    if(!outlets.length){
      let low=Infinity,chosen=start
      for(const p of component){
        // Two feeders ending together inside a lake share an inland
        // outlet even though their common node has two incident edges.
        const inland=water?.basinAt(p.x,p.z,p.h)
        const score=(inland?-1:p.adj.length>1?10:0)+p.h-(p.ends ? .08 : 0)
        if(score<low){low=score;chosen=p}
      }
      outlets.push(chosen)
    }
    for(const p of outlets){p.cost=0;queue.push(p,0)}
  }
  while(queue.items.length){
    const {value:p,cost}=queue.pop()
    if(cost>p.cost)continue
    for(const [q,e] of p.adj){
      const c=cost+e.length+8*Math.max(0,p.h-q.h)
      if(c<q.cost){q.cost=c;queue.push(q,c)}
    }
  }
  // Strict ordering makes even a loop in a sketch a finite flow graph.
  const compare=(a,b)=>b.cost-a.cost||b.id-a.id
  for(const e of edges){
    if(compare(e.a,e.b)>0)[e.a,e.b]=[e.b,e.a]
    e.a.down.push(e);e.b.up.push(e)
  }
  nodes.sort(compare)
  water?.route(nodes,edges)
  for(const p of nodes){
    if(!p.down.length)continue
    const strength=p.down.reduce((s,e)=>s+e.path.width**2,0)
    if(!p.up.length)p.flow=.115*strength
    for(const e of p.down){
      const b=e.b,w=e.path.width
      // Runoff is a map-scale proxy for contributing area. Sum discharges,
      // not widths. Split the budget at any user-drawn bifurcation.
      e.flow=p.flow*w*w/strength
      e.out=e.flow+w*w*e.length*.087
      b.flow+=e.out
      b.run=Math.max(b.run,p.run+e.length)
      if(!e.hidden&&p.h>.01&&b.h>.01){
        // Lakes share the sea plane in the renderer. Don't let an outgoing
        // lake fringe force the downstream valley down to sea level.
        const limit=Math.max(.265,p.bed-e.length*.004)
        b.bed=Math.min(b.bed,limit)
      }
    }
  }
  function width(p,flow){
    const mountain=ease((p.h-.58)/1.18)
    const spring=mix(.55,1,ease(p.run/1.25))
    return Math.max(.046,Math.sqrt(flow)*spring*(1-.38*mountain))
  }
  // Each tributary keeps its own width right up to the shared node.
  // Ease the combined value in over a short reach downstream.
  for(const p of nodes){
    for(const e of p.down){
      const target=width(e.a,e.flow)
      e.start=p.up.length===0?target:Math.min(target,Math.max(...p.up.map(v=>v.end)))
      const s=1-Math.exp(-e.length/.22)
      e.end=mix(e.start,width(e.b,e.out),s)
    }
  }
  return {nodes,edges}
}

// Test the whole candidate, including the first bend after the fork.
// The banks may touch as they separate, but the centerlines may never
// cross and the banks must stay apart once the branch has cleared them.
function deltaGuard(edges){
  const bins=new Map()
  function add(a,b){
    for(let x=Math.floor(Math.min(a.x,b.x));x<=Math.max(a.x,b.x);x++)
    for(let z=Math.floor(Math.min(a.z,b.z));z<=Math.max(a.z,b.z);z++){
      const id=bin(x,z)
      if(!bins.has(id))bins.set(id,[])
      bins.get(id).push([a,b])
    }
  }
  for(const {a,b} of edges)add(a,b)
  function clear(line){
    const start=line[0]
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],dx=b.x-a.x,dz=b.z-a.z
      const limit=Math.min(.21,distance(start,b)*.25)
      for(let x=Math.floor(b.x-.27);x<=b.x+.27;x++)
      for(let z=Math.floor(b.z-.27);z<=b.z+.27;z++){
        for(const [c,d] of bins.get(bin(x,z))??[]){
          const u=d.x-c.x,v=d.z-c.z,det=dx*v-dz*u
          if(Math.abs(det)>1e-10){
            const t=((c.x-a.x)*v-(c.z-a.z)*u)/det
            const s=((c.x-a.x)*dz-(c.z-a.z)*dx)/det
            if(t>1e-7&&t<=1&&s>=0&&s<=1)return false
          }
          const f=clamp(((b.x-c.x)*u+(b.z-c.z)*v)/(u*u+v*v||1))
          if(Math.hypot(c.x+f*u-b.x,c.z+f*v-b.z)<limit)return false
        }
      }
    }
    return true
  }
  return {clear,add}
}

// Search both banks for actual coastal outlets, following low ground. The
// upstream fork stays fixed, so no islands appear in a lake or on a cliff.
function fan(last,height,ocean,seed,villages,guard,water){
  let fork=last,reach=0
  const trunk=[]
  while(fork&&reach<2.55){
    if(fork.hidden||fork.a.h<=.001||fork.a.h>.56||fork.a.up.length>1||fork.a.down.length>1)break
    trunk.push(fork);reach+=fork.length
    fork=fork.a.up[0]
  }
  // Preserve one channel below a lake and at small stream mouths.
  if(last.overflow||reach<1.25||last.end<.255||(last.path.width<=.32&&last.end<.4))return []
  const origin=trunk.at(-1).a,end=last.b
  const extent=distance(origin,end)
  if(extent<1.1||origin.h/extent>.29)return []
  const branches=[]
  const r=rand(Math.round(origin.x*9),Math.round(origin.z*9),seed)
  for(const sign of [-1,1]){
    // Stagger the bifurcations so the distributaries leave at separate bends.
    const offset=sign===1&&reach>1.8?Math.round(trunk.length*(.30+.1*r)):0
    if(!offset&&branches.length)continue
    const start=trunk.at(-1-offset).a,length=distance(start,end)
    if(length<.9)continue
    const dx=(end.x-start.x)/length,dz=(end.z-start.z)/length
    let best=Infinity,channel
    const spread=sign*(1.35+.46*(sign<0?r:1-r))
    for(const factor of [1,.78,1.26,.59]){
      const line=[start]
      let high=0,climb=0,flat=0,blocked=false
      for(let k=1;k<=75;k++){
        const t=k/40,along=t*length
        const bend=(.09+.11*r)*Math.sin(Math.min(1,t)*Math.PI*1.6)
        const side=spread*factor*(.68*Math.min(t,1.15)+.32*ease(t)+bend)
        const ripple=.05*(noise(start.x+sign*4,t*4,seed)-.5)*ease(t*3)
        const x=start.x+dx*along-dz*(side+ripple),z=start.z+dz*along+dx*(side+ripple)
        if(!inside(x,z)||water?.wet(x,z)||villages.some(v=>Math.hypot(v[0]-x,v[1]-z)<.74)){blocked=true;break}
        const h=height(x,z)
        high=Math.max(high,h)
        climb+=Math.max(0,h-line.at(-1).h)
        if(h>.57||climb>.24){blocked=true;break}
        if(h>.15)flat++
        line.push({x,z,h})
        if(h<=.001)break
      }
      const tip=line.at(-1)
      if(blocked||flat<9||tip.h>.001||!ocean(tip.x,tip.z)||distance(tip,end)<.83)continue
      if(!guard.clear(line)||line.some((p,i)=>i>line.length*.52&&trunk.some(e=>distance(p,e.a)<.42)))continue
      const score=high*.8+climb+Math.abs(1-factor)*.45+Math.abs(line.length-41)*.012
      if(score<best){best=score;channel=line}
    }
    if(channel)for(let j=1;j<channel.length;j++)guard.add(channel[j-1],channel[j])
    if(channel)branches.push({samples:channel,path:last.path,delta:true,offset,share:sign<0?.23+.065*r:.225+.065*(1-r)})
  }
  if(!branches.length)return []
  // Downstream of a fork, divide the actual flow budget. Distributaries
  // carry less water and occupy a smaller fraction of the floodplain.
  // Start the transition just upstream so neither bank jumps at a fork.
  const limit=w=>Math.min(w,.26)+.14*Math.tanh(Math.max(0,w-.26)/.28)
  const incoming=trunk.at(-1).start,approach=2.1
  let upstream=trunk.at(-1).a,run=0
  while(upstream.up.length===1&&!upstream.up[0].hidden&&upstream.down.length===1&&run<approach){
    const e=upstream.up[0]
    e.end=mix(limit(e.end),e.end,ease(run/approach))
    run+=e.length
    e.start=mix(limit(e.start),e.start,ease(run/approach))
    upstream=e.a
  }
  // Use map distance so freehand and resampled paths taper equally.
  const upstreamDistance=[0]
  for(const e of trunk)upstreamDistance.push(upstreamDistance.at(-1)+e.length)
  function diverted(i){
    return branches.reduce((sum,b)=>{
      const run=upstreamDistance[trunk.length-b.offset]-upstreamDistance[i]
      return sum+b.samples[0].flow*b.share*ease(run/.39)
    },0)
  }
  const taper=(j,fraction)=>fraction**.78*mix(.83,1,ease(upstreamDistance[j]/reach))
  for(let i=0;i<trunk.length;i++){
    const e=trunk[i]
    e.startFlow=e.flow-diverted(i+1)
    e.endFlow=e.out-diverted(i)
    e.start=limit(e.start)*taper(i+1,e.startFlow/e.flow)
    e.end=limit(e.end)*taper(i,e.endFlow/e.out)
    e.delta=true
  }
  for(const b of branches){
    const start=b.samples[0],width=limit(incoming)*b.share**.78
    let level=start.bed
    b.samples=b.samples.map((p,i)=>{
      level=Math.min(level,p.h)
      const t=i/(b.samples.length-1)
      return {...point(p,width*mix(1,.72,ease(t)),seed),bed:level,flow:start.flow*b.share}
    })
  }
  return branches
}
function point(p,width,seed,flow=p.flow){
  const variation=1+.10*(noise(p.x*2,p.z*2,seed+113)-.5)
  return {x:p.x,z:p.z,h:p.h,bed:p.bed,bend:p.bend??0,width:Math.min(1.75,width*variation),flow}
}
export function rivers(paths,height,ocean,seed=931,villages=[],water){
  const lines=paths.filter(p=>p.type==='River'&&p.points.length>=2).map(samples)
  const {edges}=network(lines,height,ocean,water)
  const branches=[]
  let guard
  for(const e of edges){
    if(e.a.h>.001&&e.b.h<=.001&&e.b.sea)branches.push(...fan(e,height,ocean,seed,villages,guard??=deltaGuard(edges),water))
  }
  const reaches=edges.map(e=>({path:e.path,mouth:e.delta,samples:[point(e.a,e.start,seed,e.startFlow),point(e.b,e.end,seed,e.endFlow)]}))
  return [...reaches,...branches]
}

// Incise a shallow channel and a broader shoulder. Work from unmodified
// terrain each time and combine cuts by minimum, including at confluences.
export function carve(channels,base,positions,n=320){
  const step=64/n,stride=n+1
  for(const channel of channels)for(const p of channel.samples){
    if(p.h<=.01)continue
    const depth=.036+.072*p.width+.055*ease(p.h-1)
    const shoulder=channel.delta||channel.mouth ? .14+.23*p.width : .30
    const half=p.width*.5,reach=half+shoulder+.27*ease(p.h-.6)
    const x=(32+p.x)/step,z=(32+p.z)/step,r=reach/step
    const floor=Math.max(.092,Math.min(p.h,p.bed)-depth)
    for(let j=Math.max(0,Math.ceil(z-r));j<=Math.min(n,z+r);j++)
    for(let i=Math.max(0,Math.ceil(x-r));i<=Math.min(n,x+r);i++){
      const k=i+j*stride
      const d=Math.hypot(x-i,z-j)*step
      if(d>reach||base[k]<=floor)continue
      const falloff=ease((d-half*.67)/(reach-half*.67))
      const cut=mix(floor,base[k],falloff)
      if(cut<positions.getY(k))positions.setY(k,cut)
    }
  }
}

export function drawRivers(ctx,channels){
  // One pass per layer across ALL branches avoids an outline at a join.
  for(const [mult,color] of [[1.39,'#68956d'],[1.24,'#487f71'],[1.12,'#adede1'],[1,'#48c4dc'],[.74,'#259ccd'],[.43,'#228ec3']]){
    ctx.strokeStyle=color
    for(const c of channels){
      for(let i=1;i<c.samples.length;i++){
        const a=c.samples[i-1],b=c.samples[i]
        if(a.h<=.001&&b.h<=.001)continue
        const width=(a.width+b.width)*.5
        if(mult===1.39)ctx.strokeStyle=(c.delta||c.mouth)?'#75ab88':a.h>1?'#7c888d':color
        if(mult===.43)ctx.strokeStyle=a.h>1?'#89dff1':color
        ctx.lineWidth=mult*width
        ctx.beginPath();ctx.moveTo(a.x,a.z);ctx.lineTo(b.x,b.z);ctx.stroke()
      }
    }
  }
}

// Saturation runs farther into low ground at a meander. A rising bank
// shortens the wet fringe even where a broad channel makes a sharp turn.
export function floodWeight(p,d,y,arid,variation){
  if(!arid||y<.1||p.h<.02||p.h>1.1)return 0
  const rise=y-p.h
  const low=clamp((.015-rise)*8)+.45*clamp((.34-y)*8)
  const reach=.51+1.3*p.width+.43*(p.bend??0)+.41*low+.18*variation
  const bank=ease((reach-d)/(.58*reach))*ease((.2-rise)/.16)
  return bank*ease(arid*1.65)*ease((1.1-p.h)/.38)
}
