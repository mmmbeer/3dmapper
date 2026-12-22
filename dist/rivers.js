import {divertCoast,saddleDepth} from './coastal-routing.js'
import {outlet} from './river-mouth.js'
import {deltaGuard,fan} from './delta.js'
// River geometry is derived, never serialized. Keep hand-drawn strokes as
// the canonical data so erasing a tributary can undo every downstream change.
import {centerline} from './strokes.js'
import {clamp,mix,noise} from './world.js'
import {distance,bin,ease,inside} from './river-math.js'
import {Queue} from './priority-queue.js'
export {Queue} from './priority-queue.js'
export {drainage} from './drainage.js'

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
            if(ocean(x,z)||k<=4)line.push(...out)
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
function connect(lines,height,water){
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
          if(t<0||t>1||v<0||v>1)continue
          const x=a.x+t*dx,z=a.z+t*dz,h=height(x,z)
          if(h>.001&&!water?.basinAt(x,z,h,Math.max(a.path.width,c.path.width)))join(t<.5?a:b,v<.5?c:d)
        }
        bucket.push([a,b])
      }
    }
  }
  for(const line of lines)for(const p of [line[0],line.at(-1)]){
    // A water destination takes precedence over a nearby bank. Never
    // fold the tip of a short connector back onto its starting junction.
    const h=height(p.x,p.z)
    if(p.joined||p.parent||h<=.001||water?.basinAt(p.x,p.z,h,p.path.width))continue
    const other=p===line[0]?line.at(-1):line[0]
    let best=.44*distance(p,other),match
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      for(const [a,b] of bins.get(bin(p.x+dx,p.z+dz))||[]){
        if(p.path===a.path)continue
        for(const q of [a,b]){
          const d=distance(p,q)
          if(d<best&&d<clamp(.2+q.path.width*.4,.26,.56)&&height(q.x,q.z)>.001){best=d;match=q}
        }
      }
    }
    if(match)join(p,match)
  }
}

// Distance to the nearest outlet can turn around halfway along a long
// bypass, or point a low side branch back up to the main river. Rank the
// junctions first, then orient the whole reach between each pair.
function directReaches(nodes,edges){
  const byCost=(a,b)=>b.cost-a.cost||b.id-a.id
  const junction=p=>p.adj.length!==2||p.cost===0
  const ends=nodes.filter(junction).sort((a,b)=>a.component-b.component||b.h-a.h)
  // Keep outlet distance as the tie-breaker over near-level ground.
  // Use one total order, since pairwise slope tolerances can form cycles.
  let rank=0
  for(let i=0;i<ends.length;){
    let j=i+1
    while(j<ends.length&&ends[i].component===ends[j].component&&ends[i].h-ends[j].h<.05)j++
    for(const p of ends.slice(i,j).sort(byCost))p.rank=rank++
    i=j
  }
  const seen=new Set()
  for(const start of ends)for(const [next,first] of start.adj){
    if(seen.has(first))continue
    const chain=[]
    let a=start,b=next,e=first
    for(;;){
      seen.add(e)
      chain.push({a,b,e})
      if(junction(b))break
      const step=b.adj[b.adj[0][1]===e?1:0]
      a=b
      b=step[0]
      e=step[1]
    }
    // Retain both exits on a closed loop, or on a water-to-water
    // crossing. The distance gradient divides these at the watershed.
    const divide=start===b||(start.cost===0&&b.cost===0)
    for(const step of chain){
      const reverse=divide?byCost(step.a,step.b)>0:start.rank>b.rank
      step.e.a=reverse?step.b:step.a
      step.e.b=reverse?step.a:step.b
    }
  }
  for(const e of edges){
    e.a.down.push(e)
    e.b.up.push(e)
  }
  // Accumulate flow only after every incoming branch has discharged.
  let count=0
  for(const p of nodes){
    p.pending=p.up.length
    if(!p.pending)nodes[count++]=p
  }
  for(let i=0;i<count;i++)for(const {b} of nodes[i].down)if(--b.pending===0)nodes[count++]=b
}

function network(lines,height,ocean,water,villages){
  connect(lines,height,water)
  const crossings=new Set()
  let diverted=false
  for(let i=0;i<lines.length;i++){
    reachSea(lines[i],height,ocean)
    const line=divertCoast(lines[i],height,ocean,villages,water)
    diverted||=line!==lines[i]
    lines[i]=line
    // A route explicitly drawn between water bodies owns its course,
    // including shallow dry depressions between the two banks.
    const a=line[0],b=line.at(-1)
    if(height(a.x,a.z)<=.001&&height(b.x,b.z)<=.001)crossings.add(a.path)
  }
  // A new outlet can cross a neighboring channel. Join it before
  // computing flow, widths, deltas and lake spillways.
  if(diverted&&lines.length>1)connect(lines,height,water)
  const nodes=[],edges=[],seen=new Set()
  function node(p){
    p=root(p)
    if(!p.node){
      const {x,z}=p,h=height(x,z)
      p.node={x,z,h,diverted:p.diverted,sea:ocean(x,z),adj:[],up:[],down:[],cost:Infinity,id:nodes.length,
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
      p.component=start.id
      if(p.sea&&p.adj.length===1)outlets.push(p)
      for(const [q] of p.adj)if(!q.seen){component.push(q);q.seen=true}
    }
    if(!outlets.length){
      let low=Infinity,chosen=start
      for(const p of component){
        // Two feeders ending together inside a lake share an inland
        // outlet even though their common node has two incident edges.
        const inland=water?.basinAt(p.x,p.z,p.h,p.adj[0]?.[1].path.width)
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
  directReaches(nodes,edges)
  water?.route(nodes,edges,crossings)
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

function point(p,width,seed,flow=p.flow){
  const variation=1+.10*(noise(p.x*2,p.z*2,seed+113)-.5)
  return {x:p.x,z:p.z,h:p.h,bed:p.bed,diverted:p.diverted,estuary:p.estuary??0,bend:p.bend??0,width:Math.min(1.75,width*variation),flow}
}
export function rivers(paths,height,ocean,seed=931,villages=[],water,world){
  const lines=paths.filter(p=>p.type==='River'&&p.points.length>=2).map(samples)
  const {edges}=network(lines,height,ocean,water,villages)
  const branches=[]
  let guard
  for(const e of edges){
    if((e.a.h<=.001)===(e.b.h<=.001))continue
    const into=e.b.h<=.001
    const tip=into?e.b:e.a,bank=[tip]
    for(let edge=e;edge;){
      const p=into?edge.a:edge.b
      bank.push(p)
      if(p.up.length!==1||p.down.length!==1||distance(p,tip)>.55)break
      edge=into?p.up[0]:p.down[0]
    }
    // The triangle surface may turn wet before the nearest drainage
    // vertex. Look ahead only through continuous water, never across land.
    const mouth=outlet(bank,height,tip.sea?ocean:()=>true,tip.sea?.55:.23)
    const sea=tip.sea||mouth&&ocean(tip.x+mouth.dx*Math.min(.16,mouth.reach),
      tip.z+mouth.dz*Math.min(.16,mouth.reach))
    if(!into||!sea){
      if(mouth)e.lakeMouth={...mouth,reverse:!into}
      continue
    }
    e.outlet=mouth
    for(const branch of fan(e,height,ocean,seed,villages,guard??=deltaGuard(edges),water,world)){
      const bank=[...branch.samples].reverse()
      branch.outlet=outlet(bank,height,ocean,Math.min(.4,distance(bank[0],bank.at(-1))*.58))
      branches.push(branch)
    }
  }
  const reaches=edges.map(e=>({path:e.path,mouth:e.delta,outlet:e.outlet,lakeMouth:e.lakeMouth,samples:[point(e.a,e.start,seed,e.startFlow),point(e.b,e.end,seed,e.endFlow)]}))
  return [...reaches,...branches]
}

// Incise a shallow channel and a broader shoulder. Work from unmodified
// terrain each time and combine cuts by minimum, including at confluences.
export function carve(channels,base,positions,n=320){
  const step=64/n,stride=n+1
  for(const channel of channels)for(const p of channel.samples){
    if(p.h<=.01)continue
    // Hydraulic head travels downstream, but a low upstream sample
    // must not pull a later ridge or its steep banks down to that level.
    const depth=.029+.065*p.width+.018*ease(p.h-1)
    const shoulder=channel.delta||channel.mouth ? .14+.23*p.width : .24
    const half=p.width*.5,reach=half+shoulder+.10*ease(p.h-.6)
    const x=(32+p.x)/step,z=(32+p.z)/step,r=reach/step
    const floor=Math.max(.092*(1-(p.estuary??0)),Math.min(p.h,p.bed)-depth)
    // On a diverted reach only, grade shallow saddles within the
    // search tolerance. Never cut the high bank to the river level.
    const grade=p.diverted&&p.h>p.bed
    const maxCut=depth+(grade?saddleDepth:.025+.05*p.width)
    const core=grade?Math.max(.13,half*.67):half*.67
    for(let j=Math.max(0,Math.ceil(z-r));j<=Math.min(n,z+r);j++)
    for(let i=Math.max(0,Math.ceil(x-r));i<=Math.min(n,x+r);i++){
      const k=i+j*stride
      const d=Math.hypot(x-i,z-j)*step
      if(d>reach||base[k]<=floor)continue
      const falloff=ease((d-core)/(reach-core))
      const cut=mix(Math.max(floor,base[k]-maxCut),base[k],falloff)
      if(cut<positions.getY(k))positions.setY(k,cut)
    }
  }
}

export function drawRivers(ctx,channels){
  // One pass per layer across ALL branches avoids an outline at a join.
  for(const [mult,color] of [[1.39,'#68956d'],[1.24,'#487f71'],[1.12,'#79c2b7'],[1,'#36adbc'],[.74,'#188fa7'],[.43,'#107795']]){
    ctx.strokeStyle=color
    for(const c of channels){
      for(let i=1;i<c.samples.length;i++){
        const a=c.samples[i-1],b=c.samples[i]
        if(a.h<=.001&&b.h<=.001)continue
        const width=(a.width+b.width)*.5
        if(mult>1.12&&b.estuary>.68||mult===.43&&b.estuary>.82)continue
        if(mult===1.39)ctx.strokeStyle=(c.delta||c.mouth)?'#75ab88':a.h>1?'#7c888d':color
        if(mult===.43)ctx.strokeStyle=a.h>1?'#4eb6ca':color
        if(mult===.74)ctx.strokeStyle=b.estuary>.75?'#219eb1':color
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
