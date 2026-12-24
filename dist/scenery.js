import {icebergs} from './icebergs.js'
import {landscapeScale} from './scale.js'
import {inSite} from './outlines.js'
import {windmills} from './windmills.js'
import {between,furrows,inside} from './parcels.js'
import {fieldDetails} from './edges.js'
import {details} from './details.js'
import {placeBuildings} from './models.js'
import {buildPlaces} from './settlements.js'
import {rand} from './world.js'
import {instanceBatch,attachInstances} from './instances.js'
import {vegetation} from './vegetation.js'
import {placeBridges,signposts} from './road-furniture.js'

function clearance(w,plan,trail,roadClearance){
  // Street painting happens after the main route mask is captured.
  // Index local approaches separately so roadside trees cannot hide them.
  const approaches=new Set(),bucket=(x,z)=>Math.round(x*7)*1024+Math.round(z*7)
  for(const line of [...(plan.lanes??[]),...(plan.tracks??[])])for(const [x,z] of line){
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)approaches.add(bucket(x,z)+i*1024+j)
  }
  // Follow the parcel instead of clearing a square around every vertex.
  // Keep a crown-width verge for mature trees, including at concave banks.
  const plots=new Set()
  function reservePlot({p:[x,z],r,poly}){
    const range=r+.31
    for(let u=Math.ceil((x-range)*7);u<=(x+range)*7;u++){
      for(let v=Math.ceil((z-range)*7);v<=(z+range)*7;v++){
        if(inside([u/7,v/7],poly,.287))plots.add(u*1024+v)
      }
    }
  }
  for(const plot of plan.rural??[])if(!plot.reason)reservePlot(plot)
  for(const field of plan.fields??[])reservePlot(field)
  // Index the clearance around each roadside stop once. Dense woodland
  // probes the same few cells thousands of times per stroke.
  const stops=new Map()
  for(const p of plan.stops){
    for(let i=Math.floor(p[0]-.35);i<=p[0]+.35;i++)
    for(let j=Math.floor(p[1]-.35);j<=p[1]+.35;j++){
      const id=i*128+j
      if(!stops.has(id))stops.set(id,[])
      stops.get(id).push(p)
    }
  }
  function reserved(x,z){
    return approaches.has(bucket(x,z))||plots.has(bucket(x,z))||w.villages.some(v=>inSite(v,[x,z],.18))||
      stops.get(Math.floor(x)*128+Math.floor(z))?.some(([u,v])=>Math.hypot(x-u,z-v)<.35)||
      plan.ports?.some(d=>Math.hypot(x-d.boat[0],z-d.boat[1])<.37||Math.hypot(x-d.base[0],z-d.base[1])<.25)
  }
  function allowed(x,z){
    return !roadside.has(bucket(x,z))&&!reserved(x,z)&&!trail(x,z)&&!trail(x+.12,z)&&!trail(x-.12,z)&&!trail(x,z+.12)&&!trail(x,z-.12)
  }
  // Keep the full roadside clear of overhanging boulders and trees.
  const roadside=new Set()
  for(const {x,z,half} of roadClearance){
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      if(Math.hypot(i,j)/7<=half+.265)roadside.add(bucket(x+i/7,z+j/7))
    }
  }
  return {reserved,allowed,zones:{plots,approaches,roadside,stops:plan.stops,ports:plan.ports}}
}

function farmland(plan,height,place){
  for(const field of plan.fields??[]){
    // The terrain atlas provides the soil color at a distance. Short
    // pieces of raised crop rows retain detail at close zoom on slopes.
    fieldDetails(field,height,place)
    if(!field.orchard)for(const [start,end] of furrows(field)){
      const pieces=Math.ceil(Math.hypot(start[0]-end[0],start[1]-end[1])/.068)
      let a=start
      for(let j=1;j<=pieces;j++){
        const b=between(start,end,j/pieces)
        const dx=b[0]-a[0],dz=b[1]-a[1],y=height(...a),h=height(...b)
        place('cube',field.crop[1],(a[0]+b[0])/2,(y+h)/2+.003,(a[1]+b[1])/2,
          .018,.009,Math.hypot(dx,dz)+.001,Math.atan2(dx,dz),0,h-y)
        a=b
      }
    }
    for(const {p:[x,z],size:s,tint} of field.trees){
      const y=height(x,z)
      place('trunk',0x734228,x,y+.32*s,z,.078*s,.79*s,.078*s)
      place('rock',tint<.33?0x53862f:tint<.67?0x76a330:0x99b537,x,y+.85*s,z,.51*s,.58*s,.51*s,tint*6)
      for(const a of [tint*6,tint*6+2.6]){
        place('rock',0xff7135,x+.43*s*Math.cos(a),y+1.06*s,z+.43*s*Math.sin(a),.109*s,.11*s,.11*s)
      }
    }
  }
}

function reeds(branches,w,height,reserved,trail,models,place){
  // Small reed clumps on the flat land between distributaries.
  for(const {samples} of branches){
    for(let i=7;i<samples.length-2;i+=3){
      const p=samples[i],q=samples[i+1],dx=q.x-p.x,dz=q.z-p.z
      const side=(p.width*.73+.07)*(i%2?1:-1)/(Math.hypot(dx,dz)||1)
      const x=p.x+dz*side,z=p.z-dx*side,y=height(x,z)
      if(y<.07||y>.36||reserved(x,z)||trail(x,z))continue
      if(models){place('reeds',0xffffff,x,y-.015,z,.117,.135,.117,i);continue}
      for(let m=-1;m<=1;m++){
        const size=.07+.055*rand(i,m,w.seed)
        place('trunk',m===1?0xa7b844:0x80983c,x+.04*m,y+.038,z,size*.12,size,size*.12,.5,m*-.38)
      }
    }
  }
}

export function populate(group,w,height,trail,bridges,branches,network,channels,plan,models,...extra){
  const data=buildScenery(w,height,trail,bridges,branches,network,channels,plan,models,...extra)
  return displayScenery(group,models,data)
}

export function displayScenery(group,models,{parts,mills},ice){
  const rocks=attachInstances(group,models,parts,ice)
  const sails=windmills(group,mills)
  if(!rocks)return sails
  return {
    visible:cam=>rocks.visible(cam)||sails?.visible(cam),
    rotate(t){rocks.update(t);sails?.rotate(t)}
  }
}

export function buildScenery(w,height,trail,bridges,branches,network,channels,plan,models,coast,roadClearance=[],wetAt=()=>0,cover,cache,forest){
  const batch=instanceBatch(),{place,parts}=batch
  // The worker keeps a plan only while its route mask, settlements,
  // road cuts and placement closures are current.
  if(cache&&cache.plan!==plan){
    cache.plan=plan
    cache.clearance=clearance(w,plan,trail,roadClearance)
  }
  const {reserved,allowed,zones}=cache?.clearance??clearance(w,plan,trail,roadClearance)
  for(const b of icebergs(w,height,plan.ports)){
    place('berg'+b.shape,0xffffff,b.x,0,b.z,b.size,b.h,b.size*b.width,b.angle)
  }
  farmland(plan,height,place)
  const {size}=landscapeScale(w)
  // Scale around the ground contact, including trunk/canopy offsets on
  // fallback trees and partially buried rocks on a slope.
  const scenery=size===1?place:(name,tint,x,y,z,sx,sy,sz,...angles)=>{
    const base=height(x,z)
    place(name,tint,x,base+(y-base)*size,z,sx*size,sy*size,sz*size,...angles)
  }
  vegetation({forest,visit:cache?.begin(models,batch,zones),w,height,trail,models,place:scenery,reserved,allowed,wetAt,cover,channels,coast,network})
  placeBridges(bridges,height,place,models)
  signposts(network.junctions,bridges,height,place,models,trail,reserved)
  reeds(branches,w,height,reserved,trail,models,scenery)
  if(models)placeBuildings(plan,height,place)
  else buildPlaces(plan,height,place)
  const mills=[]
  details(plan,height,place,mills,models)
  return {parts,mills}
}
