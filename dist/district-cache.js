// One generation of unmodified district records. A site can depend on the
// ports of any earlier site. Everything else it reads is either checked by
// the worker (routes, sites, wet masks) or recorded here, including misses.
export function districtCache(n,reads,entries,prior,world,mesh,sea,patch){
  let recording
  function sample(x,z){
    if(!recording)return
    const i=Math.floor((x+32)/(64/n)),j=Math.floor((z+32)/(64/n))
    if(i<0||i>=n||j<0||j>=n)recording.outside=true
    recording.tiles.add(j*n+i)
  }
  function key(name,k){recording?.keys[name].add(k)}

  function matches(entry){
    for(const [name,keys] of Object.entries(entry.keys))for(const k of keys){
      const a=prior.world[name]?.[k],b=world[name]?.[k]
      if(a!==b&&JSON.stringify(a)!==JSON.stringify(b))return false
    }
    for(const id of entry.tiles){
      const k=id+Math.floor(id/n)
      for(const v of [k,k+1,k+n+1,k+n+2]){
        if(prior.mesh.heights[v]!==mesh.heights[v]||prior.sea[v]!==sea[v])return false
      }
      const a=prior.patch?.cache.get(id),b=patch?.cache.get(id)
      if(a===undefined&&b===undefined)continue
      if(a===undefined||b===undefined||prior.patch.div!==patch.div)return false
      for(let i=0;i<(patch.div+1)**2;i++)
        if(prior.patch.xyz[(a+i)*3+1]!==patch.xyz[(b+i)*3+1])return false
    }
    return true
  }

  function start(){
    recording={tiles:new Set(),keys:{cells:new Set(),variants:new Set(),features:new Set()}}
  }
  function stop(){
    const entry=recording
    recording=null
    return entry
  }

  function* sites(villages,plan){
    const names=Object.keys(plan)
    let samePorts=true
    for(const [i,site] of villages.entries()){
      const old=prior?.entries[i]
      if(old&&!old.outside&&samePorts&&matches(old)){
        for(const name of names)for(const item of old.parts[name])plan[name].push(item)
        reads.replay(old)
        entries.push(old)
        continue
      }
      const offsets=names.map(name=>plan[name].length)
      start()
      recording.parts={}
      yield site
      names.forEach((name,j)=>{recording.parts[name]=plan[name].slice(offsets[j])})
      if(old&&JSON.stringify(old.parts.ports)!==JSON.stringify(recording.parts.ports))samePorts=false
      entries.push(recording)
      recording=null
    }
  }
  // Drop the previous mesh and signatures before retaining the tracker.
  return {sites,sample,key,start,stop,replay:reads.replay,matches,release(){prior=undefined}}
}
