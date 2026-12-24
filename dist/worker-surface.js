import {districtCache} from './district-cache.js'
import {layoutInputs} from './layout-inputs.js'
import {coverSamplers} from './climate.js'
import * as T from './lib/three.module.min.js'
import {sampleGrid,pondSampler} from './generation-core.js'
import {lattice} from './mesh-generation.js'
import {gradeRoads,roadSampler,recolorRoads} from './roadbed.js'
import {maskSampler} from './route-mask.js'
import {onBridge} from './bridges.js'
import {lavaKey,markLava,routeLava} from './volcanic-terrain.js'
import {deposits} from './basalt.js'
import {buildScenery} from './scenery.js'
import {farmCache} from './farm-cache.js'
import {planDistricts} from './settlements.js'

export function districtLayout(world,ground,n,basin,routes,mesh,{pixels,now},grades,prior){
  const {network,channels,water}=routes
  const {colors,bridges,strokes}=mesh
  // Keep the unscorched mesh for comparisons and later route passes.
  const heights=ground.vents.length?mesh.heights.slice():mesh.heights
  const mask=maskSampler(pixels)
  const pos=lattice(heights,n)
  const reads=layoutInputs(n)
  const raw=(x,z)=>{reads.sample(x,z);return sampleGrid(x,z,pos,n)}
  const inPond=ground.pond.includes(1)?pondSampler(ground,n):()=>false
  // Repeated road and canopy probes need only the flooded vertices.
  // Use the same nearest-vertex lookup as reservoirs.wet.
  let lake=inPond
  if(water?.lakes.size){
    const flooded=new Uint8Array(heights.length)
    for(const pool of water.lakes)for(const k of pool.cells)flooded[k]=1
    const {index}=routes.field
    lake=(x,z)=>!!flooded[index(x,z)]||inPond(x,z)
  }
  const river=(x,z)=>lake(x,z)||mask.river(x,z)
  const keepGrade=!!prior?.districts&&(!prior.patch||!!grades.tints)
  const patch=keepGrade?prior.patch:gradeRoads(colors,{strokes},raw,river,world.villages,n,grades)
  const rgb=keepGrade&&patch?recolorRoads(patch,colors,grades.tints):undefined
  const fine=patch&&roadSampler(patch)
  let recorder
  const height=(x,z)=>{recorder?.sample(x,z);return fine?.(x,z)??raw(x,z)}
  const lava=new Set()
  const occupied=(x,z)=>lake(x,z)||mask.near(x,z)||lava.has(lavaKey(x,z))||onBridge(bridges,x,z,.08)
  const ocean=source=>(x,z)=>{reads.sample(x,z);recorder?.sample(x,z);return source.ocean(x,z)}
  const flows=routeLava(ground.vents,height,occupied,river,ocean(basin),world.villages)
  let delta
  if(flows.length){
    const tracked={...pos,getY(k){reads.vertex(k);return pos.getY(k)}}
    delta=deposits(flows,tracked,new T.BufferAttribute(colors.slice(),3),n,ocean(basin),occupied)
    delta.update(now)
    markLava(lava,flows)
  }
  const coast={noCraters:!ground.vents.length,channels,lake,inPond,ocean:ocean(basin),blocked:(x,z)=>onBridge(bridges,x,z,.12)}
  const inputs=[network,height,occupied,river,coast]
  const entries=prior?.districts?prior.sites.entries:[]
  // The worker only passes prior sites when both the route pixels and
  // lake footprints match. Keep recording reads on lake maps as well.
  if(world.villages.length>1&&!ground.vents.length){
    recorder=districtCache(n,reads,entries,prior?.sites,world,mesh,basin.sea,patch)
    reads.record(recorder)
    coast.sites=recorder.sites
  }
  const districts=prior?.districts??planDistricts(reads.track(world),...inputs)
  coast.sites=undefined
  coast.farms=farmCache(recorder,prior?.sites?.farms)
  recorder?.release()
  const districtInputs=reads.checkpoint(prior?.districtInputs)
  return {pixels,reads,entries,districtInputs,keepGrade,rgb,heights,ocean,inputs,districts,patch,flows,now,delta,pos,growing:delta?.growing}
}

export function scatter(world,ground,n,mesh,layout,plan,models,cache,forest){
  const {inputs:[network,height,trail,river,{channels}],patch}=layout
  const sample=data=>{
    const field={getY:i=>data[i]}
    return (x,z)=>sampleGrid(x,z,field,n)
  }
  const cover=coverSamplers(ground,sample)
  return buildScenery(world,height,trail,mesh.bridges,channels.filter(c=>c.delta),network,
    channels,plan,models,ground.coast,patch?.clearance,sample(mesh.wet),cover,cache,forest)
}
