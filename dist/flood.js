// Order equal flood levels by distance across the flat, then lower terrain.
// Use vertex ID only for a remaining tie.
// The parent always precedes its children, independent of heap insertion
// order. A local flood can therefore start from any intact boundary.
function earlier(h,d,k,y,r,j,base){
  if(h!==y)return h<y
  if(d!==r)return d<r
  return base[k]===base[j]?k<j:base[k]<base[j]
}

class Frontier {
  heap=[]
  constructor(base){
    this.before=(a,b)=>earlier(a.h,a.d,a.k,b.h,b.d,b.k,base)
  }
  push(k,h,d){
    const a=this.heap,item={k,h,d}
    let i=a.length
    while(i&&this.before(item,a[(i-1)>>1])){
      a[i]=a[(i-1)>>1]
      i=(i-1)>>1
    }
    a[i]=item
  }
  pop(){
    const a=this.heap,first=a[0],last=a.pop()
    if(a.length){
      let i=0
      while(2*i+1<a.length){
        let j=2*i+1
        if(j+1<a.length&&this.before(a[j+1],a[j]))j++
        if(!this.before(a[j],last))break
        a[i]=a[j]
        i=j
      }
      a[i]=last
    }
    return first
  }
}

// Only traverse actual mesh edges. The opposite diagonal can cross a ridge.
function neighbors(stride){
  const end=stride*(stride-1)
  return (k,visit)=>{
    const x=k%stride
    if(x)visit(k-1)
    if(x<stride-1)visit(k+1)
    if(k>=stride){visit(k-stride);if(x<stride-1)visit(k-stride+1)}
    if(k<end){visit(k+stride);if(x)visit(k+stride-1)}
  }
}

function poolAt(k,id,base,field,adjacent,step){
  const {labels,level,next}=field,cells=[k],surface=level[k]
  labels[k]=id
  let depth=0,spill=-1,volume=0
  function include(b){
    if(labels[b]<0&&level[b]===surface&&base[b]<surface){
      labels[b]=id
      cells.push(b)
    }
  }
  for(let i=0;i<cells.length;i++){
    const j=cells[i]
    depth=Math.max(depth,surface-base[j])
    volume+=surface-base[j]
    if(base[next[j]]===surface&&spill<0)spill=next[j]
    adjacent(j,include)
  }
  return {id,cells,depth,spill,surface,meanDepth:volume/cells.length,area:cells.length*step*step}
}

function connect(j,k,base,field,queue){
  const {next,level,steps}=field
  next[j]=k
  level[j]=Math.max(level[k],base[j])
  steps[j]=level[j]===level[k]?steps[k]+1:0
  queue.push(j,level[j],steps[j])
}

export function flood(base,n,ocean,sea,point){
  const count=base.length,adjacent=neighbors(n+1)
  const level=new Float64Array(count),next=new Int32Array(count).fill(-1)
  const labels=new Int32Array(count).fill(-1),steps=new Uint32Array(count)
  const pools=[],field={level,next,labels,steps,pools}
  const queue=new Frontier(base),seen=new Uint8Array(count)
  function seed(j){
    if(seen[j]===1){seen[j]=2;queue.push(j,0,0)}
  }
  for(let k=0;k<count;k++)if(base[k]<=.0001&&(sea?sea[k]:ocean(...point(k))))seen[k]=1
  for(let k=0;k<count;k++)if(!seen[k])adjacent(k,seed)
  while(queue.heap.length){
    const {k}=queue.pop()
    adjacent(k,j=>{
      if(seen[j])return
      seen[j]=2
      connect(j,k,base,field,queue)
    })
  }
  for(let k=0;k<count;k++)if(level[k]>base[k]&&labels[k]<0)
    pools.push(poolAt(k,pools.length,base,field,adjacent,64/n))
  return field
}

// Bound work on large catchments. Nothing is written to the previous
// snapshot, so the caller can discard a partial attempt at any point.
const limit=8192
export function repairFlood(old,base,previous,sea,changed){
  if(!old?.steps||!changed||changed.size>16384||old.base!==base)return
  const adjacent=neighbors(old.stride),state=new Uint8Array(base.length)
  const affected=[],queue=new Frontier(base)
  function invalidate(k){
    if(state[k])return
    affected.push(k)
    state[k]=1
  }
  for(const k of changed)if(previous[k]!==base[k]){
    // Shoreline and ocean connectivity changes use the full solver.
    if(sea[k]||old.next[k]<0)return
    invalidate(k)
  }
  if(!affected.length)return
  // Every surviving vertex has a complete old path to sea that avoids
  // the edit. Remove every upstream dependency on the old path first.
  for(let i=0;i<affected.length;i++){
    if(affected.length>limit)return
    const k=affected[i]
    adjacent(k,j=>{if(old.next[j]===k)invalidate(j)})
  }
  function seed(j){
    if(state[j])return
    state[j]=2
    queue.push(j,old.level[j],old.steps[j])
  }
  for(const k of affected)adjacent(k,seed)
  const level=old.level.slice(),next=old.next.slice(),steps=old.steps.slice()
  const field={level,next,steps,labels:old.labels.slice(),pools:[]}
  let remaining=affected.length
  while(queue.heap.length){
    const {k,h,d}=queue.pop()
    // An improved path may have superseded this boundary seed.
    if(h!==level[k]||d!==steps[k])continue
    adjacent(k,j=>{
      if(state[j]===3||sea[j])return
      if(state[j]===1)remaining--
      else{
        // Lowering a saddle can drain a basin *outside* the old tree.
        // Follow every better parent until no boundary choice changes.
        const p=old.next[j]
        if(p<0||!earlier(h,d,k,old.level[p],old.steps[p],p,base))return
        affected.push(j)
      }
      state[j]=3
      connect(j,k,base,field,queue)
    })
    if(affected.length>limit)return
  }
  if(remaining)return
  // Many upstream paths rejoin the same outlet. Only revisit basins
  // whose terrain or drainage actually changed.
  const edits=affected.filter(k=>previous[k]!==base[k]||old.level[k]!==level[k]||
    old.next[k]!==next[k]||old.steps[k]!==steps[k])
  return repairPools(old,field,base,edits,adjacent)
}

function repairPools(old,field,base,affected,adjacent){
  const {level,labels,pools}=field
  const touched=new Set(),cells=new Set(affected)
  for(const k of affected){
    if(labels[k]>=0)touched.add(labels[k])
    // A lowered rim can join two previously separate depressions.
    if(base[k]<level[k])adjacent(k,j=>{
      if(labels[j]>=0&&level[j]===level[k])touched.add(labels[j])
    })
  }
  for(const id of touched){
    const pool=old.pools[id]
    if(pool.cells.length>limit)return
    for(const k of pool.cells){cells.add(k);labels[k]=-1}
    if(cells.size>limit)return
  }
  // Restore the scan order of a clean solve, even after a split. The
  // renderer and spring planner both use these ordered pool IDs.
  for(const pool of old.pools)if(!touched.has(pool.id))pools.push(pool)
  for(const k of [...cells].sort((a,b)=>a-b))if(labels[k]<0&&level[k]>base[k])
    pools.push(poolAt(k,pools.length,base,field,adjacent,old.step))
  pools.sort((a,b)=>a.cells[0]-b.cells[0])
  for(let i=0;i<pools.length;i++){
    const pool=pools[i]
    if(pool.id===i)continue
    pools[i]={...pool,id:i}
    for(const k of pool.cells)labels[k]=i
  }
  return {field,indices:Uint32Array.from(cells)}
}

// A worker patch is relative to one accepted flood snapshot. Include
// relabeled cells and replacements for any pools whose IDs shifted.
const columns=['level','steps','next','labels']
export function floodPatch(old,current,indices){
  const patch={indices,length:current.pools.length,pools:[],moves:[]}
  for(const name of columns){
    const source=current[name],values=new source.constructor(indices.length)
    for(let i=0;i<indices.length;i++)values[i]=source[indices[i]]
    patch[name]=values
  }
  // One new depression can renumber every later basin. Send the new
  // ordering without retransmitting unchanged elevations or cell lists.
  for(const pool of current.pools){
    if(old.pools[pool.id]===pool)continue
    const from=old.labels[pool.cells[0]]
    if(old.pools[from]?.cells===pool.cells)patch.moves.push([from,pool.id])
    else patch.pools.push(pool)
  }
  return patch
}

export function applyFloodPatch(old,patch){
  const {indices}=patch,pools=old.pools.slice(0,patch.length)
  for(const pool of patch.pools)pools[pool.id]=pool
  const field={pools}
  for(const name of columns){
    const values=field[name]=old[name].slice()
    for(let i=0;i<indices.length;i++)values[indices[i]]=patch[name][i]
  }
  for(const [from,id] of patch.moves){
    const pool=pools[id]={...old.pools[from],id}
    for(const k of pool.cells)field.labels[k]=id
  }
  return field
}
