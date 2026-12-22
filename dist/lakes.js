import {defaultRiver} from './biomes.js'
import {clamp,mix} from './world.js'
import {Queue} from './priority-queue.js'

// Priority flood from the sea. The first visit to a vertex gives the
// lowest water level at which it has a connected escape to the ocean.
// Follow the six actual triangle edges so a diagonal can't cut a ridge.
export function watershed(base,n,ocean,sea){
  const stride=n+1,count=base.length
  const {point,step}=grid(n)
  const level=new Float64Array(count),next=new Int32Array(count).fill(-1)
  const queue=new Queue(),seen=new Uint8Array(count)
  function adjacent(k,visit){
    const x=k%stride
    if(x)visit(k-1)
    if(x<n)visit(k+1)
    if(k>=stride){visit(k-stride);if(x<n)visit(k-stride+1)}
    if(k<count-stride){visit(k+stride);if(x)visit(k+stride-1)}
  }
  // Skip the open sea. Only seed the wet side of the coast.
  for(let k=0;k<count;k++)if(base[k]<=.0001&&(sea?sea[k]:ocean(...point(k))))seen[k]=1
  for(let k=0;k<count;k++)if(!seen[k])adjacent(k,j=>{
    if(seen[j]===1){seen[j]=2;queue.push(j,0)}
  })
  while(queue.items.length){
    const {value:k,cost}=queue.pop()
    adjacent(k,j=>{
      if(seen[j])return
      seen[j]=2
      next[j]=k
      level[j]=Math.max(cost,base[j])
      queue.push(j,level[j])
    })
  }

  const pools=[],labels=new Int32Array(count).fill(-1)
  for(let k=0;k<count;k++){
    if(level[k]<=base[k]||labels[k]>=0)continue
    const cells=[k],surface=level[k],id=pools.length
    labels[k]=id
    let depth=0,spill=-1,volume=0
    for(let i=0;i<cells.length;i++){
      const j=cells[i]
      depth=Math.max(depth,surface-base[j])
      volume+=surface-base[j]
      if(base[next[j]]===surface&&spill<0)spill=next[j]
      adjacent(j,b=>{
        if(labels[b]<0&&level[b]===surface&&base[b]<surface){
          labels[b]=id
          cells.push(b)
        }
      })
    }
    pools.push({id,cells,depth,spill,surface,meanDepth:volume/cells.length,area:cells.length*step*step})
  }
  return restoreWatershed(base,n,{pools,labels,next,level})
}

function grid(n){
  const stride=n+1,step=64/n
  const point=k=>[k%stride*step-32,Math.floor(k/stride)*step-32]
  const index=(x,z)=>clamp(Math.round((x+32)/step),0,n)+stride*clamp(Math.round((z+32)/step),0,n)
  return {stride,step,point,index}
}

export function restoreWatershed(base,n,values){
  return {...values,...grid(n),base,snapshot:()=>values}
}

// Re-evaluate river occupancy on every edit, reusing the terrain flood
// until the ground changes. Don't drown existing roads or settlements.
export function reservoirs(field,network,villages,vents,marsh=()=>false){
  const {pools,labels,base,point,index,next,level,step,stride}=field
  // An enclosed water surface is already a lake. Impounding it a second
  // time would flood the beach and replace a drawn outlet with the spillway.
  const available=new Set(pools.filter(p=>p.spill>=0&&p.surface<.82&&p.depth>=.04&&p.area>=.32&&
    !p.cells.some(k=>base[k]<=.0001)))
  function reserve(x,z,r){
    const k=index(x,z),d=Math.ceil(r/step)
    for(let i=-d;i<=d;i++)for(let j=-d;j<=d;j++)available.delete(pools[labels[k+i+j*stride]])
  }
  for(const road of network.strokes)for(const p of road.samples)reserve(p.x,p.z,.1)
  for(const [x,z] of villages)reserve(x,z,.57)
  for(const {x,z} of vents)reserve(x,z,.58)
  const lakes=new Set()
  const poolAt=(x,z)=>pools[labels[index(x,z)]]
  const wet=(x,z)=>lakes.has(poolAt(x,z))
  // Limit flooded area in map hexes, using the same width-squared
  // contribution as the flow graph. Deep bowls and painted marshes
  // can hold more water than a shallow hollow on a plain.
  const hexArea=1.5*Math.sqrt(3)
  const marshes=new Map()
  function capacity(pool,width=defaultRiver){
    const strength=clamp((width/defaultRiver)**2,0,2)
    const ordinary=.5+1.5*strength
    if(pool.area<=ordinary*hexArea)return ordinary*hexArea
    if(!marshes.has(pool))marshes.set(pool,pool.cells.some(k=>marsh(...point(k))))
    const bonus=marshes.get(pool)?5:pool.meanDepth>=.14?3:0
    return (ordinary+bonus*Math.min(1,strength))*hexArea
  }
  function eligible(pool,width){
    return available.has(pool)&&pool.area<=capacity(pool,width)
  }
  // Grazing the damp rim should leave the user's downstream stroke intact.
  const immersion=pool=>Math.max(.018,pool.depth*.1)
  function basinAt(x,z,h,width){
    const pool=poolAt(x,z)
    return eligible(pool,width)&&h<pool.surface-immersion(pool)?pool:null
  }
  // A spring can reach a low pond before the far coast. Aim inside
  // its rim so rounding the final bend cannot miss the water.
  function targets(sinks,source,width){
    const [x,z]=point(source)
    for(const pool of available){
      if(!eligible(pool,width)||pool.surface>base[source]-.028||pool.id===labels[source])continue
      for(const k of pool.cells){
        if(sinks.has(k)||pool.surface-base[k]<=immersion(pool))continue
        const [u,v]=point(k)
        if(Math.hypot(u-x,v-z)>.9)sinks.set(k,{x:u,z:v})
      }
    }
  }
  function route(nodes,edges,crossings=new Set()){
    if(!available.size)return
    // Retain every independent headwater up to its first inundated
    // reach. Omit the old exit, including any orphaned downstream tail.
    const reached=new Set(),kept=[],feeders=[]
    for(const a of nodes){
      if(a.up.length&&!reached.has(a))continue
      const path=a.up[0]?.path??a.down[0]?.path
      const pool=!crossings.has(path)&&basinAt(a.x,a.z,a.h,path?.width)
      if(pool){
        if(path)feeders.push({a,pool,path})
        continue
      }
      for(const e of a.down){
        reached.add(e.b)
        kept.push(e)
      }
    }
    if(!feeders.length)return
    const outlets=new Map(),drains=new Map()
    // An independent stroke from a river-fed lake to open water replaces
    // the default spillway. Only keep its dry portion. The saved inlet
    // still feeds the lake and deleting the outlet restores natural flow.
    const fed=new Set(feeders.filter(f=>f.a.up.length).map(f=>f.pool))
    const chosen=new Set()
    for(const f of feeders){
      const {a,pool,path}=f
      if(a.up.length||!fed.has(pool)||outlets.has(pool))continue
      let p=a,lip
      const exit=[]
      while(p.down.length===1&&p.down[0].path===path){
        const edge=p.down[0]
        if(!lip&&poolAt(edge.b.x,edge.b.z)!==pool)lip=p
        if(lip)exit.push(edge)
        p=edge.b
        if(p.h<=.001||p.up.length!==1)break
      }
      if(!lip||p.h>.001||exit.some(e=>poolAt(e.b.x,e.b.z)===pool))continue
      lip.h=lip.bed=pool.surface
      outlets.set(pool,lip)
      lakes.add(pool)
      chosen.add(f)
      for(const e of exit)kept.push(e)
    }
    // A tributary can merge into an existing route already known to
    // drain to sea. Never join an inlet which could feed back upstream.
    const coastal=new Set()
    for(let i=kept.length-1;i>=0;i--){
      const {a,b}=kept[i]
      if(b.sea||coastal.has(b)){
        coastal.add(a)
        drains.set(index(a.x,a.z),a)
      }
    }
    function link(a,b,path,hidden=false){
      kept.push({a,b,path,hidden,overflow:true,length:hidden?0:Math.hypot(b.x-a.x,b.z-a.z)})
    }
    function vertex(k){
      const [x,z]=point(k),h=level[k]
      return {x,z,h,sea:next[k]<0,bed:h,up:[],down:[],flow:0,run:0}
    }
    for(const f of feeders){
      if(chosen.has(f))continue
      const {a,pool,path,overflow=false}=f
      // One invisible hydraulic connection per inlet carries discharge
      // across the flat surface, without drawing a line through the lake.
      a.h=a.bed=pool.surface
      let lip=outlets.get(pool)
      if(lip){link(a,lip,path,true);continue}
      lakes.add(pool)
      lip=vertex(pool.spill)
      outlets.set(pool,lip)
      link(a,lip,path,true)
      let prev=lip
      for(let k=next[pool.spill];k>=0;k=next[k]){
        const lower=pools[labels[k]]
        // Permit one downstream pond per feeder. Beyond it follow the
        // drainage route to the sea without flooding every small dip.
        if(lower!==pool&&eligible(lower,path.width)&&(!overflow||outlets.has(lower))){
          const bank=vertex(k)
          link(prev,bank,path)
          feeders.push({a:bank,pool:lower,path,overflow:true})
          break
        }
        const join=drains.get(k)
        if(join&&join.h<=prev.h+.001){
          link(prev,join,path)
          break
        }
        const b=vertex(k)
        if(base[k]<=.0001){
          b.h=b.bed=0
          link(prev,b,path)
          break
        }
        drains.set(k,b)
        link(prev,b,path)
        prev=b
      }
    }
    // Round the mesh steps in the outflow. Keep shorelines, joins and
    // spill points fixed, and never bend the channel over a bank.
    const all=new Set()
    for(const e of kept){all.add(e.a);all.add(e.b)}
    for(const p of all){p.up=[];p.down=[]}
    for(const e of kept){e.a.down.push(e);e.b.up.push(e)}
    for(const [k,p] of drains){
      if(coastal.has(p)||p.up.length!==1||p.down.length!==1||p.down[0].hidden)continue
      const a=p.up[0].a,b=p.down[0].b
      const x=(a.x+2*p.x+b.x)/4,z=(a.z+2*p.z+b.z)/4
      if(base[index(x,z)]<=base[k]+.01&&!wet(x,z)){p.x=x;p.z=z}
    }
    const ordered=[]
    for(const p of all){
      p.pending=p.up.length
      if(!p.pending)ordered.push(p)
    }
    for(const p of ordered)for(const {b} of p.down)if(--b.pending===0)ordered.push(b)
    nodes.length=edges.length=0
    for(const p of ordered)nodes.push(p)
    for(const e of kept)if(!e.hidden)edges.push(e)
  }

  function fill(pos,protectedBank,wetness){
    for(const lake of lakes){
      for(const k of lake.cells){
        pos.setY(k,lake.surface)
        protectedBank[k]=1
        for(const offset of [-stride,1-stride,-1,1,stride-1,stride]){
          const j=k+offset
          if(labels[j]===lake.id)continue
          pos.setY(j,Math.max(pos.getY(j),lake.surface))
          protectedBank[j]=1
          wetness[j]=Math.max(.58,wetness[j])
        }
      }
    }
  }
  return {route,wet,lakes,fill,basinAt,targets}
}

// Clip the same triangles as the relief mesh at successively deeper
// contours. The resulting shallows follow coves and leave islands dry.
export function drawLakes(ctx,field,lakes){
  const {base,point,stride}=field
  for(const {cells,surface,depth} of lakes){
    const triangles=new Set()
    for(const k of cells){
      for(const v of [k,k-1,k-stride])triangles.add(v*2)
      for(const v of [k-1,k-stride,k-1-stride])triangles.add(v*2+1)
    }
    const scale=Math.min(.095,depth)
    for(const [f,tint] of [[0,'#73c9bb'],[.07,'#41b6b9'],[.21,'#289fb0'],[.44,'#1685a3'],[.76,'#126e92']]){
      const h=surface-scale*f
      ctx.beginPath()
      for(const id of triangles){
        const k=Math.floor(id/2)
        const tri=id%2?[k+1,k+stride+1,k+stride]:[k,k+1,k+stride]
        let first=true
        function add(x,z){
          if(first)ctx.moveTo(x,z)
          else ctx.lineTo(x,z)
          first=false
        }
        for(let i=0;i<3;i++){
          const a=tri[i],b=tri[(i+1)%3]
          if(base[a]<h)add(...point(a))
          if((base[a]<h)===(base[b]<h))continue
          const t=(h-base[a])/(base[b]-base[a])
          const [x,z]=point(a),[u,v]=point(b)
          add(mix(x,u,t),mix(z,v,t))
        }
        if(!first)ctx.closePath()
      }
      ctx.fillStyle=tint
      ctx.fill()
    }
  }
}
