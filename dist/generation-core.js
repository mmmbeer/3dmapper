import {defaultRiver} from './biomes.js'
import {key,hex,center} from './world.js'
import {roadNetwork,roadQueries} from './road-network.js'
import {riverWeight} from './scale.js'
import {rivers} from './rivers.js'
import {drainage} from './drainage.js'
import {reservoirs,watershed,restoreWatershed} from './lakes.js'

// Sampling must match the diagonal of the triangles used by the renderer.
export function sampleGrid(x,z,field,n){
  const step=64/n,stride=n+1
  let a=(x+32)/step,b=(z+32)/step,i=Math.floor(a),j=Math.floor(b),k=j*stride+i
  a-=i;b-=j
  return a+b<=1 ? field.getY(k)*(1-a-b)+field.getY(k+1)*a+field.getY(k+stride)*b :
    field.getY(k+1)*(1-b)+field.getY(k+stride)*(1-a)+field.getY(k+stride+1)*(a+b-1)
}

// The painted water plane can be above sea level. Interpolate its mask
// on the same triangles used for picking and leave a narrow dry setback.
export function pondSampler(ground,n){
  const mask={getY:k=>ground.pond[k]}
  return (x,z,pad=false)=>{
    if(sampleGrid(x,z,mask,n)>.18)return true
    if(!pad)return false
    // Include the shoulder and the gaps between successive route samples.
    return sampleGrid(x+.085,z,mask,n)>.05||sampleGrid(x-.085,z,mask,n)>.05||
      sampleGrid(x,z+.085,mask,n)>.05||sampleGrid(x,z-.085,mask,n)>.05
  }
}

export function roadHeight(world,water,inPond,elevation){
  const ponds=Object.values(world.features??{}).some(f=>f.landscape?.pond)
  return (x,z)=>water?.wet(x,z)||ponds&&inPond(x,z,true)?0:elevation(x,z)
}

export function pondMask(field,network,world,vents){
  return reservoirs(field,network,world.villages,vents,(x,z)=>[6,26].includes(world.cells[key(...hex(x,z))]))
}

// Both the worker and the synchronous editor use the same solver.
export function solveRoutes(world,vents,base,n,basin,field,list=world.paths,network=roadNetwork(list),reads){
  const hasWater=list.some(p=>p.type==='River')
  if(hasWater)field??=watershed(base,n,basin.ocean,basin.sea)
  const water=hasWater?pondMask(field,network,world,vents):null
  const source=reads?.source??{getY:i=>base[i]}
  const height=(x,z)=>sampleGrid(x,z,source,n)
  // Record every node, even when the current flood contains no eligible
  // lakes and the reservoir solver would return before visiting them.
  const observed=reads&&water?{...water,
    basinAt(x,z,...args){reads.watch(field,x,z);return water.basinAt(x,z,...args)},
    route(nodes,...args){
      for(const p of nodes)reads.watch(field,p.x,p.z)
      return water.route(nodes,...args)
    }
  }:water
  const channels=rivers(list,height,reads?.ocean??basin.ocean,world.seed,world.villages,observed,world)
  for(const c of channels)for(const p of c.samples){
    const width=riverWeight(p.width)
    // Keep secondary channels visible and narrower than their parents.
    p.width=(c.delta?Math.max(c.depth>1?.032:.044,width*1.14):width)*(1+.87*p.estuary**2)
  }
  return {network,water,channels,field}
}

export function routeSnapshot(result,world,basin,needSea,needFlood){
  const {network,channels,water,field}=result
  return {
    graph:network.snapshot(),channels,paths:world.paths,
    lakeIds:water?[...water.lakes].map(l=>l.id):null,
    sea:needSea?basin.sea:undefined,
    flood:needFlood?field?.snapshot():undefined
  }
}

export function restoreRoutes(data,world,vents,base,n,basin,field){
  const {graph,channels,paths,lakeIds,sea,flood}=data
  // Structured cloning preserves shared references inside a message,
  // but the eraser and snap tools need the actual editable path objects.
  const originals=new Map(paths.map((p,i)=>[p,world.paths[i]]))
  for(const item of graph.strokes)item.path=originals.get(item.path)
  for(const item of channels)item.path=originals.get(item.path)
  const network=roadQueries(graph)
  if(sea)basin=drainage(i=>base[i],n,world.seed,sea)
  if(flood)field=restoreWatershed(base,n,flood)
  const water=lakeIds?pondMask(field,network,world,vents):null
  for(const id of lakeIds??[])water.lakes.add(field.pools[id])
  return {basin,field,water,channels,network}
}

// New islands start with a few well-separated headwaters. Commit them
// as editable paths only once, so deleting a river survives reloads.
export function seedHeadwaters(w,elevation,basin,ponds){
  const peaks=[]
  for(const id of Object.keys(w.cells)){
    const [x,z]=center(...id.split(',').map(Number))
    const h=elevation(x,z)
    if(h>.7)peaks.push({x,z,h})
  }
  const chosen=[]
  let draws=[]
  const roads=roadNetwork(w.paths)
  let drainageWater=ponds(roads)
  // Favor peaks with room for a long valley over isolated coastal peaks.
  const sources=peaks.sort((a,b)=>b.h-a.h).slice(0,18)
  for(const p of sources){
    const path=basin.trace([p.x,p.z],[],drainageWater)
    p.trace=path
    p.score=p.h+Math.min(48,path?.length||0)*.075
  }
  for(const p of sources.sort((a,b)=>b.score-a.score)){
    if(chosen.some(a=>Math.hypot(a.x-p.x,a.z-p.z)<3.4))continue
    const width=chosen.length ? .28 : defaultRiver
    const points=chosen.length?basin.trace([p.x,p.z],draws,drainageWater,width):p.trace
    if(!points||points.length<12)continue
    w.paths.push({type:'River',linear:true,points,width})
    chosen.push(p)
    if(chosen.length===4)break
    drainageWater=ponds(roads)
    draws=rivers(w.paths,elevation,basin.ocean,w.seed,w.villages,drainageWater,w)
  }
}
