// Record the terrain the planner actually reads, including failed candidates.
// A fixed radius around town centers misses lasso polygons and long approaches.
export function layoutInputs(n){
  const stride=n+1,step=64/n,used=new Uint8Array(stride*stride)
  const keys={cells:new Set(),features:new Set(),variants:new Set()}
  let active=true,recorder
  function record(value){recorder=value}
  function replay(entry){
    for(const name in keys)for(const k of entry.keys[name])keys[name].add(k)
    for(const id of entry.tiles){
      const k=id+Math.floor(id/n)
      used[k]=used[k+1]=used[k+stride]=used[k+stride+1]=1
    }
  }
  function sample(x,z){
    if(!active)return
    const k=Math.floor((x+32)/step)+stride*Math.floor((z+32)/step)
    used[k]=used[k+1]=used[k+stride]=used[k+stride+1]=1
  }
  function track(w){
    active=true
    const layer=name=>new Proxy(w[name]??{},{
      get(target,key){keys[name].add(key);recorder?.key(name,key);return target[key]}
    })
    return {...w,cells:layer('cells'),features:layer('features'),variants:layer('variants')}
  }
  function finish(patch){
    active=false
    // The road shader interpolates all four colors, including corners
    // which may not contribute to the sampled height.
    if(patch)for(const id of patch.cache.keys()){
      const k=id+Math.floor(id/n)
      used[k]=used[k+1]=used[k+stride]=used[k+stride+1]=2
    }
  }
  // Keep the street planner's inputs separate from subsequent farm
  // and landmark probes. Reused districts must carry their reads forward.
  function checkpoint(previous){
    if(previous){
      for(const name in keys)for(const key of previous.keys[name])keys[name].add(key)
      for(let i=0;i<used.length;i++)if(previous.used[i])used[i]=1
    }
    return {used:used.slice(),keys:{
      cells:new Set(keys.cells),features:new Set(keys.features),variants:new Set(keys.variants)
    }}
  }
  function matches(a,b,oldSea,sea,oldMesh,mesh,inputs={keys,used}){
    const {keys:layers,used:vertices}=inputs
    for(const name in layers)for(const key of layers[name]){
      if(!same(a[name]?.[key],b[name]?.[key]))return false
    }
    for(let k=0;k<vertices.length;k++){
      if(!vertices[k])continue
      if(oldMesh.heights[k]!==mesh.heights[k]||oldSea[k]!==sea[k])return false
      if(vertices[k]===2)for(let i=3*k;i<3*k+3;i++)if(oldMesh.colors[i]!==mesh.colors[i])return false
    }
    return true
  }
  return {sample,track,record,replay,finish,matches,checkpoint,vertex(k){if(active)used[k]=1}}
}

const same=(x,y)=>x===y||JSON.stringify(x)===JSON.stringify(y)

// The lake atlas interpolates the six incident triangles around each
// submerged vertex. Unchanged pool metadata alone cannot prove a match.
export function sameLakeMask(old,next,changed,sameElevation){
  const a=old.water?.lakes,b=next.water?.lakes
  if(!a?.size&&!b?.size)return true
  if(!changed||!a?.size||a.size!==b?.size||old.field.stride!==next.field.stride)return false
  // A new depression elsewhere can renumber the pools. Compare the
  // ordered draw inputs and wet cells, not the transient pool IDs.
  const previous=a.values(),s=next.field.stride
  for(const lake of b){
    const prior=previous.next().value
    if(prior!==lake&&(prior.surface!==lake.surface||prior.depth!==lake.depth||
      prior.cells.length!==lake.cells.length||prior.cells.some((k,i)=>k!==lake.cells[i])))return false
    if(!sameElevation)for(const k of lake.cells){
      for(const d of [0,-s,1-s,-1,1,s-1,s])if(changed.has(k+d))return false
    }
  }
  return true
}

// Recheck global inputs before retaining the roadbed and the street atlas.
// A still-growing lava outlet can change the surface without a brush edit.
export function reusableLayout(old,next){
  if(!old.layout||old.layout.growing||!same(old.ground.vents,next.ground.vents))return false
  const a=old.world,b=next.world
  if(a.hexMiles!==b.hexMiles||a.seed!==b.seed||!same(a.climate,b.climate)||!same(a.paths,b.paths)||
    !same(a.villages,b.villages)||!same(a.moves,b.moves)||!same(a.rural,b.rural))return false
  if(!old.layout.reads.matches(a,b,old.basin.sea,next.basin.sea,old.mesh,next.mesh))return false
  return same(old.routes.channels,next.routes.channels)&&same(old.mesh.bridges,next.mesh.bridges)&&
    same(old.mesh.strokes,next.mesh.strokes)
}
