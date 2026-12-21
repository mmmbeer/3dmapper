import {clamp,mix} from './world.js'
import {Queue} from './rivers.js'

// Priority flood from the sea. The first visit to a vertex gives the
// lowest water level at which it has a connected escape to the ocean.
// Follow the six actual triangle edges so a diagonal can't cut a ridge.
export function watershed(base,n,ocean){
  const stride=n+1,step=64/n,count=base.length
  const point=k=>[k%stride*step-32,Math.floor(k/stride)*step-32]
  const index=(x,z)=>clamp(Math.round((x+32)/step),0,n)+stride*clamp(Math.round((z+32)/step),0,n)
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
  for(let k=0;k<count;k++)if(base[k]<=.0001&&ocean(...point(k)))seen[k]=1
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
    let depth=0,spill=-1
    for(let i=0;i<cells.length;i++){
      const j=cells[i]
      depth=Math.max(depth,surface-base[j])
      if(base[next[j]]===surface&&spill<0)spill=next[j]
      adjacent(j,b=>{
        if(labels[b]<0&&level[b]===surface&&base[b]<surface){
          labels[b]=id
          cells.push(b)
        }
      })
    }
    pools.push({id,cells,depth,spill,surface,area:cells.length*step*step})
  }
  return {pools,labels,next,point,index,level,step,stride,base}
}

// Re-evaluate river occupancy on every edit, reusing the terrain flood
// until the ground changes. Don't drown existing roads or settlements.
export function reservoirs(field,network,villages,vents){
  const {pools,labels,base,point,index,next,level,step,stride}=field
  const available=new Set(pools.filter(p=>p.spill>=0&&p.surface<.82&&p.depth>=.016&&p.area>=.32))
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
  function basinAt(x,z,h){
    const pool=poolAt(x,z)
    return available.has(pool)&&h<pool.surface-.001?pool:null
  }
  // A spring can reach a low pond before the far coast. Aim inside
  // its rim so rounding the final bend cannot miss the water.
  function targets(sinks,source){
    const [x,z]=point(source)
    for(const pool of available){
      if(pool.surface>base[source]-.028||pool.id===labels[source])continue
      for(const k of pool.cells){
        if(sinks.has(k)||pool.surface-base[k]<.009)continue
        const [u,v]=point(k)
        if(Math.hypot(u-x,v-z)>.9)sinks.set(k,{x:u,z:v})
      }
    }
  }
  function route(nodes,edges){
    if(!available.size)return
    // Retain every independent headwater up to its first inundated
    // reach. Omit the old exit, including any orphaned downstream tail.
    const reached=new Set(),kept=[],feeders=[]
    for(const a of nodes){
      if(a.up.length&&!reached.has(a))continue
      const pool=basinAt(a.x,a.z,a.h)
      if(pool){
        const path=a.up[0]?.path??a.down[0]?.path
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
    for(const {a,pool,path} of feeders){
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
        if(available.has(lower)&&lower!==pool){
          const bank=vertex(k)
          link(prev,bank,path)
          feeders.push({a:bank,pool:lower,path})
          break
        }
        const join=drains.get(k)
        if(join&&join.h<=prev.h+.001){
          link(prev,join,path)
          break
        }
        const b=vertex(k)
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
    for(const [f,tint] of [[0,'#88dbd1'],[.07,'#48c4ce'],[.21,'#32b3cf'],[.44,'#269fc9'],[.76,'#218ec1']]){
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
    ctx.strokeStyle='#81d8eb'
    ctx.lineWidth=.014
    ctx.beginPath()
    for(const k of cells){
      if(k%13||surface-base[k]<.27*scale)continue
      const [x,z]=point(k)
      ctx.moveTo(x-.055,z)
      ctx.lineTo(x+.035+.016*(k%7),z)
    }
    ctx.stroke()
  }
}
