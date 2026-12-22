// A reused atlas fixes route geometry, wet masks, road grading and climate.
// Paving and current meshes can still sample changed heights beyond a road
// or river. Remember the grid corners actually read, including failed tiles.
export function renderInputs(position,n,height,world){
  const samples=new Map(),cells=new Map(),step=64/n,stride=n+1
  function save(k){
    if(!samples.has(k))samples.set(k,position.getY(k))
  }
  function sample(x,z){
    const k=Math.floor((x+32)/step)+Math.floor((z+32)/step)*stride
    save(k);save(k+1);save(k+stride);save(k+stride+1)
    return height(x,z)
  }
  const tracked=world&&{...world,cells:new Proxy(world.cells,{
    get(target,key){cells.set(key,target[key]);return target[key]}
  })}
  function matches(next){
    for(const [key,id] of cells)if(next.cells[key]!==id)return false
    for(const [k,y] of samples)if(position.getY(k)!==y)return false
    return true
  }
  return {sample,world:tracked,matches}
}
