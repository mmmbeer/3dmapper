import {solveRoutes,routeSnapshot,sampleGrid} from './generation-core.js'
import {restoreWatershed} from './lakes.js'
import {drainage} from './drainage.js'
import {maskSampler} from './route-mask.js'
import {onBridge} from './bridges.js'
import {roadSampler} from './roadbed.js'
import {farmCache} from './farm-cache.js'
import {planDistricts,finishPlaces} from './settlements.js'

// One active map. Any ground edit replaces both the sea and flood cache.
// Route edits keep these two layers, but invalidate every downstream plan.
let base,n,world,basin,routes,layout
function routesFor(data){
  world=data.world
  layout=null
  if(data.base){
    base=data.base
    n=data.n
    basin=drainage(i=>base[i],n,world.seed,data.sea)
    routes=data.flood?{field:restoreWatershed(base,n,data.flood)}:null
  }
  routes=solveRoutes(world,data.vents,base,n,basin,routes?.field)
  return routeSnapshot(routes,world,basin,data.needSea,data.needFlood)
}

// The main thread samples the painted route atlas once and supplies the
// exact graded heights. No second canvas, WebGL context or model pack.
function districtLayout({patch,pixels,heights,bridges}){
  const {network,channels,water}=routes
  const mask=maskSampler(pixels)
  const fine=patch&&roadSampler(patch)
  const field={getY:i=>heights[i]}
  const height=(x,z)=>fine?.(x,z)??sampleGrid(x,z,field,n)
  const river=(x,z)=>water?.wet(x,z)||mask.river(x,z)
  const occupied=(x,z)=>water?.wet(x,z)||mask.near(x,z)||onBridge(bridges,x,z,.08)
  const coast={farms:farmCache(),channels,ocean:basin.ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12)}
  const inputs=[network,height,occupied,river,coast]
  return {inputs,districts:planDistricts(world,...inputs)}
}

function placesFor(data){
  if(data.surface)layout=districtLayout(data.surface)
  world.rural=data.rural
  world.moves=data.moves
  // Farm generation appends tracks and fields to each district.
  const plan=finishPlaces(structuredClone(layout.districts),world,...layout.inputs)
  const ids=new Map((world.rural??[]).map((f,i)=>[f,i]))
  for(const plot of plan.rural)plot.item=ids.get(plot.item)
  return plan
}

self.onmessage=({data})=>{
  const result=data.type==='routes'?routesFor(data):placesFor(data)
  self.postMessage(result)
}
