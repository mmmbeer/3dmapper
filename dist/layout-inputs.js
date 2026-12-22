// Record the terrain the planner actually reads, including failed candidates.
// A fixed radius around town centers misses lasso polygons and long approaches.
export function layoutInputs(n){
  const stride=n+1,step=64/n,used=new Uint8Array(stride*stride)
  const keys=new Set()
  let active=true
  function sample(x,z){
    if(!active)return
    const k=Math.floor((x+32)/step)+stride*Math.floor((z+32)/step)
    used[k]=used[k+1]=used[k+stride]=used[k+stride+1]=1
  }
  function track(w){
    active=true
    const layer=obj=>new Proxy(obj??{},{
      get(target,key){keys.add(key);return target[key]}
    })
    return {...w,cells:layer(w.cells),features:layer(w.features),variants:layer(w.variants)}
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
  function matches(a,b,oldSea,sea,oldMesh,mesh){
    for(const key of keys){
      if(a.cells[key]!==b.cells[key]||a.variants?.[key]!==b.variants?.[key]||
        JSON.stringify(a.features?.[key])!==JSON.stringify(b.features?.[key]))return false
    }
    for(let k=0;k<used.length;k++){
      if(!used[k])continue
      if(oldMesh.heights[k]!==mesh.heights[k]||oldSea[k]!==sea[k])return false
      if(used[k]===2)for(let i=3*k;i<3*k+3;i++)if(oldMesh.colors[i]!==mesh.colors[i])return false
    }
    return true
  }
  return {sample,track,finish,matches}
}

// Recheck global inputs before retaining the roadbed and the street atlas.
// Flooding and active lava can change occupancy far from the painted cell.
export function reusableLayout(old,next){
  if(!old.layout||old.ground.vents.length||next.ground.vents.length||
    old.routes.water?.lakes.size||next.routes.water?.lakes.size)return false
  const a=old.world,b=next.world
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y)
  if(a.hexMiles!==b.hexMiles||a.seed!==b.seed||!same(a.climate,b.climate)||!same(a.paths,b.paths)||
    !same(a.villages,b.villages)||!same(a.moves,b.moves)||!same(a.rural,b.rural))return false
  if(!old.layout.reads.matches(a,b,old.basin.sea,next.basin.sea,old.mesh,next.mesh))return false
  return same(old.routes.channels,next.routes.channels)&&same(old.mesh.bridges,next.mesh.bridges)&&
    same(old.mesh.strokes,next.mesh.strokes)
}
