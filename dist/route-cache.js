import {repairFlood} from './flood.js'
import {drainage} from './drainage.js'
import {restoreWatershed} from './lakes.js'
import {solveRoutes} from './generation-core.js'
import {localSea} from './local-sea.js'

const same=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b)

// Record the inputs of the actual river solve, including rejected joins,
// delta candidates, terrain triangles and marsh-dependent pool capacity.
function riverInputs(world,base,basin){
  const vertices=new Set(),outlets=new Set(),cells=new Set(),checked=new Set()
  const layer=values=>new Proxy(values??{},{
    get(object,k){cells.add(k);return object[k]}
  })
  const tracked={...world,cells:layer(world.cells),variants:layer(world.variants)}
  const source={getY(k){vertices.add(k);return base[k]}}
  function ocean(x,z){
    const wet=basin.ocean(x,z)
    outlets.add([x,z,wet])
    return wet
  }
  function watch(field,x,z){
    const {index,labels,pools,next,stride,level}=field
    let k=index(x,z)
    if(checked.has(k))return
    checked.add(k)
    // A dry node cannot start ponding while its original escape path
    // remains intact. A depression also needs its entire rim unchanged
    // to rule out a new, lower outlet or a change in capacity.
    const pool=pools[labels[k]]
    if(pool&&pool.surface>0&&!checked.has(pool)){
      checked.add(pool)
      for(const i of pool.cells){
        vertices.add(i)
        for(const d of [-1,1,-stride,stride,1-stride,stride-1]){
          if(i+d>=0&&i+d<base.length)vertices.add(i+d)
        }
      }
    }
    while(k>=0&&!drains.has(k)){
      drains.add(k)
      vertices.add(k)
      if(next[k]<0&&(!basin.sea[k]||level[k]!==0))safe=false
      k=next[k]
    }
  }
  let safe=true
  const drains=new Set()
  function matches(w,heights,sea){
    if(!safe)return false
    for(const k of cells){
      if(world.cells[k]!==w.cells[k]||world.variants?.[k]!==w.variants?.[k])return false
    }
    for(const k of vertices)if(heights[k]!==saved[k]||sea.sea[k]!==basin.sea[k])return false
    for(const [x,z,wet] of outlets)if(sea.ocean(x,z)!==wet)return false
    return true
  }
  // The heightfield mutates in place during brush previews.
  const saved=base.slice()
  return {tracked,source,ocean,watch,matches}
}

export function routeCache(){
  let last,previous,inputs
  return function solve(world,ground,n,changed,data){
    const {base,vents}=ground
    const samePaths=last&&last.world.hexMiles===world.hexMiles&&same(last.world.paths,world.paths)&&
      same(last.world.terrainLines,world.terrainLines)
    // Keep graph and channel references aligned with routeSnapshot.paths.
    if(samePaths)world.paths=last.world.paths
    const network=samePaths?last.routes.network:undefined
    let basin=last?.basin,field=last?.routes.field
    let sameElevation=false
    if(data.base){
      const sea=data.sea??localSea(basin?.sea,previous,base,n,changed)
      basin=drainage(i=>base[i],n,world.seed,sea)
      // A canopy or soil edit may leave every height unchanged. The
      // priority flood then has identical seeds, tie breaks and outlets.
      sameElevation=!!changed&&!!previous&&sea===last.basin.sea
      if(sameElevation)for(const k of changed)if(previous[k]!==base[k]){sameElevation=false;break}
      if(data.flood)field=restoreWatershed(base,n,data.flood)
      else if(!sameElevation||field?.base!==base)field=undefined
    }
    let routes,repair
    if(data.base===true&&changed&&network&&inputs&&last.world.seed===world.seed&&
      (!last.routes.water?.lakes.size||field&&field===last.routes.field)&&same(world.villages,last.world.villages)&&
      same(vents,last.vents)&&inputs.matches(world,base,basin)){
      // Without an exact flood match, only the dry route proof applies.
      // A subsequent spring will solve the current watershed on demand.
      routes=field?last.routes:{network,channels:last.routes.channels,water:null,field:undefined}
    }else{
      const reads=world.paths.some(p=>p.type==='River')?riverInputs(world,base,basin):null
      // Never reuse the old reservoir object after a repair. Re-evaluate
      // occupancy, spillways and streams against the updated field.
      if(reads&&!field&&data.base===true&&changed&&basin.sea===last?.basin.sea){
        repair=repairFlood(last.routes.field,base,previous,basin.sea,changed)
        if(repair)field=restoreWatershed(base,n,repair.field)
      }
      routes=solveRoutes(reads?.tracked??world,vents,base,n,basin,field,world.paths,network,reads)
      // Keep editable path identity, including duplicate strokes, while
      // avoiding three more channel comparisons and a renderer transfer.
      if(repair&&network&&routes.channels.length===last.routes.channels.length&&
        routes.channels.every((c,i)=>c.path===last.routes.channels[i].path)&&
        same(routes.channels,last.routes.channels))routes.channels=last.routes.channels
      inputs=reads
    }
    if(data.base){
      if(!previous||previous.length!==base.length)previous=base.slice()
      else if(!changed)previous.set(base)
      else for(const k of changed)previous[k]=base[k]
    }
    last={world,vents,basin,routes}
    return {basin,routes,sameElevation,localFlood:repair?.indices}
  }
}
