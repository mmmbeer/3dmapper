import {center} from './world.js'
// Keep one completed vegetation pass. Each forest bin and each hex has a
// deterministic random stream. Revisit in original order to preserve the
// instance ordering even if painting changed the set of populated bins.
export function vegetationCache(){
  let entries=new Map(),dirty,detail,previousZones,compareZones=false
  function mark(x,z,r){
    const left=Math.max(0,Math.floor((x+32-r)*2)),right=Math.min(127,Math.floor((x+32+r)*2))
    const bottom=Math.min(127,Math.floor((z+32+r)*2))
    for(let j=Math.max(0,Math.floor((z+32-r)*2));j<=bottom;j++)
      dirty.fill(1,j*128+left,j*128+right+1)
  }
  function invalidate(plants,n,oldMesh,mesh,local){
    if(!plants){entries.clear();dirty=null;return}
    // Mark candidate centers on a half-unit grid. Direct brush effects
    // include forest support (.975 * 1.82) plus half a stand bin (.529).
    // Samples include a hex's jitter, chips, slope and interpolation.
    const stride=n+1
    dirty=new Uint8Array(128*128)
    function vertex(k){mark((k%stride)*64/n-32,Math.floor(k/stride)*64/n-32,1.5)}
    for(const cell of plants.centers)mark(...center(...cell),2.4)
    for(const k of plants.cover)vertex(k)
    function check(k){
      if(mesh.heights[k]!==oldMesh.heights[k]||mesh.wet[k]!==oldMesh.wet[k])vertex(k)
    }
    if(local)for(const k of local)check(k)
    else for(let k=0;k<mesh.heights.length;k++)check(k)
  }
  function affected(changed,x,z){
    return Math.abs(x)>=32||Math.abs(z)>=32||changed?.[Math.floor((x+32)*2)+128*Math.floor((z+32)*2)]
  }
  // The base height comparison misses fine road surfaces. Include both
  // footprints so removing a cut also restores the plants along its verge.
  function surface(old,next,box){
    compareZones=true
    function markTile(k,n){
      const step=64/n
      mark((k%n+.5)*step-32,(Math.floor(k/n)+.5)*step-32,1.5+step)
    }
    const before=old.patch,after=next.patch
    if(before===after&&!box)return
    if(before)for(const k of before.cache.keys())if(!after?.cache.has(k))markTile(k,before.n)
    if(after)for(const [k,start] of after.cache){
      const prior=before?.cache.get(k)
      if(prior===undefined||before.div!==after.div){
        markTile(k,after.n)
        continue
      }
      for(let i=0;i<(after.div+1)**2;i++){
        if(before.xyz[3*(prior+i)+1]===after.xyz[3*(start+i)+1])continue
        markTile(k,after.n)
        break
      }
    }
    const a=old.pixels,b=next.pixels
    if(a&&b&&a.scale!==b.scale){entries.clear();return}
    if(box){
      const {left,top,width,height}=box,scale=(a??b).scale
      mark((left+width/2)/scale-32,(top+height/2)/scale-32,1.7+Math.max(width,height)/(2*scale))
    }
  }
  function exclusions(a,b){
    // The clearance sets use coordinates rounded to sevenths. Compare
    // membership in both directions to catch removed fields and lanes.
    for(const name of ['plots','approaches','roadside']){
      for(const id of a[name])if(!b[name].has(id)){
        const x=Math.round(id/1024)
        mark(x/7,(id-x*1024)/7,1.6)
      }
    }
    if(JSON.stringify(a.stops)!==JSON.stringify(b.stops))for(const [x,z] of a.stops)mark(x,z,1.9)
    if(JSON.stringify(a.ports)!==JSON.stringify(b.ports))for(const {boat,base} of a.ports??[]){
      mark(...boat,1.9)
      mark(...base,1.9)
    }
  }
  function begin(models,batch,zones){
    if(compareZones&&previousZones&&zones&&dirty){
      exclusions(previousZones,zones)
      exclusions(zones,previousZones)
    }
    compareZones=false
    previousZones=zones
    if(!!models!==detail)entries.clear()
    detail=!!models
    const previous=entries
    entries=new Map()
    const changed=dirty
    dirty=null
    function visit(key,x,z,generate){
      let parts=previous.get(key)
      if(!parts||affected(changed,x,z))parts=batch.capture(generate)
      else batch.append(parts)
      entries.set(key,parts)
    }
    return visit
  }
  return {begin,invalidate,surface}
}
