import {layoutInputs} from './layout-inputs.js'
import {coverSamplers} from './climate.js'
import * as T from './lib/three.module.min.js'
import {sampleGrid} from './generation-core.js'
import {lattice} from './mesh-generation.js'
import {gradeRoads,roadSampler} from './roadbed.js'
import {maskSampler} from './route-mask.js'
import {onBridge} from './bridges.js'
import {lavaKey,markLava,routeLava} from './volcanic-terrain.js'
import {deposits} from './basalt.js'
import {buildScenery} from './scenery.js'
import {farmCache} from './farm-cache.js'
import {planDistricts} from './settlements.js'

export function districtLayout(world,ground,n,basin,routes,mesh,{pixels,now}){
  const {network,channels,water}=routes
  const {heights,colors,bridges,strokes}=mesh
  const mask=maskSampler(pixels)
  const pos=lattice(heights,n)
  const reads=layoutInputs(n)
  const raw=(x,z)=>{reads.sample(x,z);return sampleGrid(x,z,pos,n)}
  const river=(x,z)=>water?.wet(x,z)||mask.river(x,z)
  const patch=gradeRoads(colors,{strokes},raw,river,world.villages,n)
  const fine=patch&&roadSampler(patch)
  const height=(x,z)=>fine?.(x,z)??raw(x,z)
  const lava=new Set()
  const occupied=(x,z)=>water?.wet(x,z)||mask.near(x,z)||lava.has(lavaKey(x,z))||onBridge(bridges,x,z,.08)
  const flows=routeLava(ground.vents,height,occupied,river,basin.ocean)
  let delta
  if(flows.length){
    delta=deposits(flows,pos,new T.BufferAttribute(colors,3),n,basin.ocean,occupied)
    delta.update(now)
    markLava(lava,flows)
  }
  const ocean=source=>(x,z)=>{reads.sample(x,z);return source.ocean(x,z)}
  const coast={farms:farmCache(),channels,lake:water?.wet,ocean:ocean(basin),blocked:(x,z)=>onBridge(bridges,x,z,.12)}
  const inputs=[network,height,occupied,river,coast]
  const districts=planDistricts(reads.track(world),...inputs)
  return {reads,heights,ocean,inputs,districts,patch,flows,now,delta,pos}
}

export function scatter(world,ground,n,mesh,layout,plan,models,cache){
  const {inputs:[network,height,trail,river,{channels}],patch}=layout
  const sample=data=>{
    const field={getY:i=>data[i]}
    return (x,z)=>sampleGrid(x,z,field,n)
  }
  const cover=coverSamplers(ground,sample)
  return buildScenery(world,height,trail,mesh.bridges,channels.filter(c=>c.delta),network,
    channels,plan,models,ground.coast,patch?.clearance,sample(mesh.wet),cover,cache)
}
