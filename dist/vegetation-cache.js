// Cache only one completed layout. Each forest bin and each hex has a
// deterministic random stream. Revisit in original order to preserve the
// instance ordering even if painting changed the set of populated bins.
export function vegetationCache(){
  let entries=new Map(),dirty,detail
  function invalidate(indices,n,oldMesh,mesh){
    if(!indices){entries.clear();return}
    // Include distant changes to ridges and floodplains. Mark a one-unit
    // grid and expand queries to cover jitter, slope and climate samples.
    const stride=n+1
    dirty=new Uint8Array(64*64)
    function mark(k){
      const x=Math.min(63,Math.floor((k%stride)*64/n))
      const z=Math.min(63,Math.floor(Math.floor(k/stride)*64/n))
      dirty[x+64*z]=1
    }
    for(const k of indices)mark(k)
    for(let k=0;k<mesh.heights.length;k++){
      if(mesh.heights[k]!==oldMesh.heights[k]||mesh.wet[k]!==oldMesh.wet[k])mark(k)
    }
  }
  function affected(x,z){
    if(!dirty)return false
    const i=Math.floor(x+32),j=Math.floor(z+32)
    for(let a=Math.max(0,i-2);a<=Math.min(63,i+2);a++)
    for(let b=Math.max(0,j-2);b<=Math.min(63,j+2);b++)if(dirty[a+64*b])return true
    return false
  }
  function begin(models,batch){
    if(!!models!==detail)entries.clear()
    detail=!!models
    const previous=entries
    entries=new Map()
    function visit(key,x,z,generate){
      let parts=previous.get(key)
      if(!parts||affected(x,z))parts=batch.capture(generate)
      else batch.append(parts)
      entries.set(key,parts)
    }
    return visit
  }
  return {begin,invalidate}
}
