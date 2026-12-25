import {dryShades,drylandContours,drylandPlate} from './dryland-ink.js'
import {footprints} from './brush-footprint.js'
import {bedPlate} from './seabed-ink.js'
import {cloudBanks} from './cloud-banks.js'
import {sightBounds,terrainSight,routePlate} from './export-depth.js'
import {linePlate} from './line-ink.js'
import {reliefIndex} from './terrain-lines.js'
import {cloudMarks} from './cloud-ink.js'
import {hasReef,reefColonies} from './reef-sites.js'
import {seaCorners} from './export-view.js'
import {cutPlane} from './landscape-symbols.js'
// The plate has a fixed logical long edge, independent of screen density.
// Resolve all geometry here so color changes never query or rebuild terrain.
import {hexLines,ruler} from './print-scale.js'
import {Matrix4} from './lib/three.module.min.js'
import {center,clamp,hex,key,localSeed,rand,root,span} from './world.js'
import {iceId} from './biomes.js'
import {icebergs} from './icebergs.js'
import {layers} from './layers.js'
import {localRelief} from './feature-relief.js'
import {reliefBrushes} from './landscape-terrain.js'
import {anchors,woods,localSegment} from './segments.js'
import {rangeBins,summitPlan} from './ranges.js'
import {landscapeScale} from './scale.js'

export function framing({cam,W,H}){
  const factor=1600/Math.max(W,H),width=W*factor,height=H*factor
  const m=new Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).elements
  // Compare upright symbols and routes on the ground plane. Screen y
  // and camera distance both change with elevation on a steep slope.
  const north=Math.atan2(-cam.matrixWorld.elements[2],cam.matrixWorld.elements[0])
  const forwardX=Math.sin(north),forwardZ=Math.cos(north)
  function project(x,z,h=0){
    const d=m[3]*x+m[7]*h+m[11]*z+m[15]
    // Keep distant portions of rings on the far side of the viewport
    // even when the near plane intersects the land at high zoom.
    const k=1/Math.max(cam.near,d)
    return {x:width*.5*(1+k*(m[0]*x+m[4]*h+m[8]*z+m[12])),
      y:height*.5*(1-k*(m[1]*x+m[5]*h+m[9]*z+m[13])),
      front:x*forwardX+z*forwardZ,scale:height*.5*cam.projectionMatrix.elements[5]*k,visible:d>=cam.near&&d<=cam.far}
  }
  return {project,width,height,north}
}

// Intersect the editor's two triangles per grid square with the water plane.
// A shared mesh edge has one crossing, so bays, lakes and islands close
// without seams. Nested rings use the even-odd fill rule.
export function contours(n,values,level,project,height=0,cells,pond){
  const stride=n+1,step=span/n,edges=new Map(),rings=[]
  function cross(a,b){
    if(a>b)[a,b]=[b,a]
    const id=a*4+(b-a===1?0:b-a===stride?1:2)
    if(!edges.has(id)){
      const t=(level-values[a])/(values[b]-values[a])
      const x=a%stride+t*(b%stride-a%stride),z=(a+t*(b-a)-x)/stride
      const y=typeof height==='number'?height:height[values[a]>0?a:b]
      const p=project(x*step-span/2,z*step-span/2,y)
      if(pond?.[values[a]>0?a:b])p.pond=true
      edges.set(id,{p,links:[]})
    }
    return edges.get(id)
  }
  function triangle(a,b,c){
    const u=values[a]<level,v=values[b]<level,w=values[c]<level
    if(u===v&&v===w)return
    if(u===v)[a,c]=[c,a]
    else if(u===w)[a,b]=[b,a]
    const p=cross(a,b),q=cross(a,c)
    p.links.push(q)
    q.links.push(p)
  }
  function square(a){
    triangle(a,a+1,a+stride)
    triangle(a+1,a+stride+1,a+stride)
  }
  if(cells){
    const squares=new Set()
    for(const k of cells)for(const a of [k,k-1,k-stride,k-stride-1])squares.add(a)
    for(const a of squares)square(a)
  }else for(let j=0;j<n;j++)for(let i=0;i<n;i++)square(i+j*stride)
  for(const start of edges.values()){
    if(start.seen)continue
    let node=start
    const ring=[]
    while(node&&!node.seen){
      ring.push(node.p)
      node.seen=true
      node=node.links.find(p=>!p.seen)
    }
    if(ring.length>=3&&ring.some(p=>p.visible))rings.push(ring)
  }
  return rings
}

// An open export dialog owns a fixed map. Retain its world-space data
// and one projected view. Never retain a history of camera positions.
export function plateCache(world,cache={}){
  let previous,plate
  return view=>{
    const {land,cam,W,H}=view
    if(previous&&(previous.land!==land||land.pending)){
      for(const k of Object.keys(cache))delete cache[k]
      previous=plate=undefined
    }
    if(previous&&W*previous.H===H*previous.W&&cam.near===previous.near&&cam.far===previous.far&&
      cam.matrixWorldInverse.equals(previous.matrix)&&cam.projectionMatrix.equals(previous.projection))return plate
    const next=regionalMap(world,view,cache)
    if(plate?.fibre){
      next.fibre=plate.fibre
      next.grainKey=plate.grainKey
    }
    previous={land,W,H,near:cam.near,far:cam.far,matrix:cam.matrixWorldInverse.clone(),
      projection:cam.projectionMatrix.clone()}
    plate=next
    return plate
  }
}

const location=(x,z,h)=>({x,z,h,visible:true})
function projected(rings,project){
  const result=[]
  for(const ring of rings){
    const points=ring.map(({x,z,h,pond})=>{
      const p=project(x,z,h)
      if(pond)p.pond=true
      return p
    })
    if(points.some(p=>p.visible))result.push(points)
  }
  return result
}

export function regionalMap(world,view,cache={}){
  const {land}=view
  if(!cache.data)land.finishPending()
  const {project,width,height,north}=framing(view)
  cache.data??=land.cartography()
  const {fields,vents,n,roads:strokes,islets=[],outcrops=[]}=cache.data,step=span/n
  const ground=(x,z)=>project(x,z,land.elevation(x,z))
  // Raised ponds share the sea mesh but need a lake edge, not a beach.
  // Keep mouths that connect to open water in the shoreline contour.
  const sea=[]
  cache.lakes??=land.lakes.flatMap(l=>contours(n,fields.base,l.surface,location,l.surface,l.cells))
  cache.coast??=contours(n,fields.depthBelow,0,location,0,null,fields.pond)
  const lakes=projected(cache.lakes,project)
  for(const ring of projected(cache.coast,project)){
    if(!ring.every(p=>p.pond)){sea.push(ring);continue}
    // Round the short steps of the terrain grid without moving the bank
    // outside the sampled polygon's local corners.
    const along=(a,b)=>({...a,x:a.x*.74+b.x*.26,y:a.y*.74+b.y*.26})
    lakes.push(ring.flatMap((a,i)=>{
      const b=ring[(i+1)%ring.length]
      return [along(a,b),along(b,a)]
    }))
  }
  const water=[],marks=[],places=[],labels=[],wash=[],fieldsOnMap=[],ridges=[]
  const within=(p,pad=0)=>p.visible&&p.x>=-pad&&p.y>=-pad&&p.x<=width+pad&&p.y<=height+pad
  cache.bounds??=sightBounds(land,fields.base,n)
  const hidden=terrainSight(view,fields.base,step,cache.bounds)
  const terrainLines=linePlate(world,project,land,within,hidden)
  const relief=cache.relief??=reliefIndex(world.terrainLines,n)
  function inCut(x,z){
    const k=Math.round((z+32)/step)*(n+1)+Math.round((x+32)/step)
    for(let p=relief?.get(k);p;p=p.next)if(p.d<(p.line.kind==='scarp'?.33:.88))return true
    return false
  }
  cache.drylands??=drylandContours(world,land,cache.data,contours)
  const drylands=drylandPlate(cache.drylands,project,within,hidden,inCut)
  const shadeAt=(x,z)=>cache.drylands.length?dryShades[world.cells[key(...hex(x,z))]]:undefined
  const point=([x,z])=>ground(x,z)
  const seed=world.seed,detail=landscapeScale(world)
  const spacing=Math.min(1,detail.spacing)
  function mark(type,p,size,s,extra){
    if(within(p,size*2))marks.push({...p,type,size,s,...extra})
  }
  const drawnWoods=new Map()
  // Sample the same continuous canopy and climate fields as the editor.
  // Displace candidates inside their grid square so rows never form.
  for(let j=1;j<n;j++)for(let i=1;i<n;i++){
    const k=i+j*(n+1),h=fields.base[k]
    if(h<.025||fields.pond?.[k])continue
    const x=(i-n/2)*step,z=(j-n/2)*step
    const a=project(x,z,h)
    if(!within(a,Math.min(a.scale*1.2,450)))continue
    const trees=fields.treeCover[k],dry=fields.arid[k],marsh=fields.marsh[k]/255,cold=fields.frost[k]/255
    const s=rand(i,j,seed),v=rand(i,j,seed+81)
    if(!(i%3||j%3)){
      const dryShade=shadeAt(x,z)
      const shade=fields.glacial[k]>95?'glacier':fields.snowfield[k]>100?'snow':fields.lava?.[k]>80?'ash':
        trees>.26?'forest':dryShade??(dry>.3?'sand':marsh>.3?'marsh':cold>.45?'snow':h>1?'stone':'grass')
      const spot=shade==='glacier'||shade==='snow'||shade==='ash'?project(x,z):a
      wash.push({...spot,shade,r:spot.scale*(.57+.47*s)})
    }
    // Reject impossible tree and ground-detail candidates before
    // querying the fine surface or the river mask.
    if(h<.095||s>=.03&&(trees<=.14||h>=1.85||s>=trees*(spacing<1?.97:.83)))continue
    const px=x+.19*(v-.5),pz=z+.19*(rand(i,j,seed+35)-.5)
    const p=ground(px,pz)
    if(!within(p,65)||land.onRiver(px,pz))continue
    const d=clamp(p.scale/49,.63,2.2)*Math.sqrt(spacing)
    if(trees>.14&&s<trees*clamp(p.scale/(78*spacing),.22,spacing<1?.97:.83)&&h<1.85){
      const pine=cold>.36||h>1.05||s>.48&&!fields.rainCover[k]
      if(!inCut(px,pz)&&!hidden(px,pz,h+.2)){
        const cell=key(...hex(px,pz)),mask=woods(layers(world,cell)[1])
        if(mask)drawnWoods.set(cell,drawnWoods.get(cell)|1<<localSegment(cell,px,pz))
        mark(pine?'pine':'oak',p,d*(12+v*9),k,{painted:!!mask&&mask!==127})
      }
    }else if(s<.03&&trees<.22&&fields.glacial[k]<95&&fields.snowfield[k]<100){
      if(shadeAt(px,pz)||fields.lava?.[k]>80||inCut(px,pz)||hidden(px,pz,h+.09))continue
      mark(marsh>.35?'reeds':dry>.45?'drifts':cold>.55?'snowdrift':h>1.05?'rock':'grass',p,(8+v*10)*d,k)
    }
  }

  function peak(x,z,amount,s,type='peak',level,snowy=false,painted=false){
    if(relief&&type!=='volcano'&&inCut(x,z))return
    const h=level??land.elevation(x,z)
    const top=project(x,z,h),base=project(x,z,Math.min(h,.36))
    const size=clamp(top.scale*amount,10,260)
    // Anchor the ink summit near its projected crest. At low viewing
    // angles extend the slopes down to the same foot as the terrain.
    const rise=Math.max(size*(.7+.27*rand(s,7,seed)),base.y-top.y+size*.15)
    const vent=type==='volcano'?x+','+z:undefined
    // The caldera is below its own rim. Check terrain beyond the
    // mountain footprint before hiding the entire printed summit.
    mark(type,{...top,y:top.y+rise-size*.12},size,s,{rise,anchor:project(x,z),snow:snowy||h>1.72,vent,painted,hidden:hidden(x,z,h+.12,amount*.62)})
  }
  // Small islets can fall between wash samples. Center a small wash and
  // one scale-limited symbol inside the projected shoreline.
  for(const {x,z,radius,width,cap} of islets){
    if(!cap||land.elevation(x,z)<=0)continue
    const p=ground(x,z),r=p.scale*radius,size=p.scale*width
    if(!within(p,r))continue
    wash.push({...p,shade:cap==='snow'?'snow':'glacier',r:1.65*r})
    if(size>=6)mark(cap==='snow'?'snowdrift':'seaIce',p,Math.min(size,68),Math.floor(1e6*rand(x*64,z*64,seed)))
  }
  for(const b of icebergs(world,land.elevation,land.plan.ports)){
    const p=project(b.x,b.z)
    mark('iceberg',p,clamp(p.scale*b.size*1.65,5,170),b.s,{shape:b.shape})
  }
  const seen=new Set()
  for(const bin of (cache.ranges??=rangeBins(world)).values())for(const edge of bin.items){
    if(seen.has(edge))continue
    seen.add(edge)
    if(edge.secondary||(!edge.dx&&!edge.dz))continue
    const chain=[]
    for(let i=0;i<=12;i++){
      const t=i/12-.5,x=edge.x+t*edge.dx,z=edge.z+t*edge.dz
      const h=land.elevation(x,z),p=project(x,z,h)
      if(inCut(x,z)||hidden(x,z,h+.04))p.visible=false
      chain.push({...p,y:p.y+rand(i,seen.size,seed)*4})
      if(i===6)peak(x,z,(edge.small?.49:.83)*spacing,seen.size+941,'peak',undefined,
        fields.snowfield[Math.round(z/step+n/2)*(n+1)+Math.round(x/step+n/2)]>80)
    }
    ridges.push(chain)
  }
  for(const k of Object.keys(world.cells)){
    const [q,r]=k.split(',').map(Number),[x,z]=center(q,r),[id,f]=layers(world,k)
    const s=localSeed(world,k),salt=Math.floor(1e6*rand(q,r,s))
    if([18,19,20].includes(id)){
      const p=project(x,z)
      if(within(p,2*p.scale)){
        const reef=hasReef(world,k)
        const colonies=land.reefHabitat?.colonies
        const heads=reef?(colonies?colonies.get(k)??[]:reefColonies(world,k,()=>.28,()=>false)):[]
        const dots=reef?heads.map(c=>project(c.x,c.z)):undefined
        water.push({...p,id:reef?20:id===20?19:id,s:salt,dots})
      }
      if(!f.volcano)continue
    }
    if(id===iceId){
      const a=rand(q,r,s+67)*Math.PI*2,d=.12+.24*rand(r,q,s+41)
      const p=ground(x+d*Math.cos(a),z+d*Math.sin(a))
      mark('seaIce',p,clamp(p.scale*(.53+.52*rand(q,r,s+17)),7,150),salt)
      continue
    }
    const snow=id===5||id===30
    const surface={snow,glacier:id===30,ash:id===32,dry:[4,27,29,31].includes(id)}
    // At regional zoom the sparse canopy sampler can miss a small grove.
    // Leave one tree in a visible painted patch, never in an erased gap.
    const forest=woods(f)
    const missing=forest===127?(drawnWoods.has(k)?0:1):forest&~drawnWoods.get(k)
    if(missing)for(let i=0;i<7;i++)if(missing&1<<i){
      const u=x+anchors[i][0],v=z+anchors[i][1],h=land.elevation(u,v)
      const cell=Math.round(v/step+n/2)*(n+1)+Math.round(u/step+n/2)
      if(h<.06||fields.treeCover[cell]<.1||land.onRiver(u,v)||inCut(u,v)||hidden(u,v,h+.2))continue
      const p=ground(u,v)
      mark(snow||h>1?'pine':'oak',p,clamp(p.scale*.36,8,32),salt+i,{painted:forest!==127})
    }
    const paints=reliefBrushes(f,x,z,s,id)??[]
    const cut=paints.some(b=>['crater','ravine','pond'].includes(b.name))
    const summit=(x,z,size,s,painted)=>peak(x,z,size,s,'peak',undefined,snow,painted)
    if(snow&&!f.volcano){
      // Keep the ice front on the map plane, inside the coastline.
      if(id===30){
        const p=project(x,z)
        mark('glacier',p,clamp(p.scale*.97,11,175),salt,{fissures:cut,margin:paints.length>0})
      }else if(!cut)for(let i=0;i<(paints.length?1:3);i++){
        const a=2.4*i+rand(q,r,s)*6.28,d=.18+i*.14
        const u=x+d*Math.cos(a),v=z+d*Math.sin(a),p=ground(u,v)
        if(land.elevation(u,v)<.03||land.onRiver(u,v))continue
        mark('snowdrift',p,clamp(p.scale*(.39+.24*rand(i,q,s)),8,115),salt+31+i)
      }
    }
    const dx=(rand(q,r,s+3)-.5)*.69,dz=(rand(q,r,s+2)-.5)*.72
    const local=localRelief(f,x,z,s,step,dx,dz,1.1+rand(q,r,s)*1.65)
    if(!f.volcano){
      const tops=detail.blend===1&&summitPlan(world,k,q,r,detail,step)
      if(tops){
        for(const [i,t] of tops.entries()){
          if(relief&&inCut(t.x,t.z))continue
          const p=ground(t.x,t.z)
          if(t.peak)summit(t.x,t.z,t.radius*(i?.86:1.12),salt+i)
          else mark('hill',p,clamp(p.scale*t.radius*.78,8,110),salt+i,{snow,painted:f.relief===2})
        }
      }else if(id===3||f.relief===3){
        const u=x+(id===3?dx*.61:local.dx),v=z+(id===3?dz*.58:local.dz)
        summit(u,v,clamp(.68+land.elevation(u,v)*.32,.86,1.78),salt)
        for(const sign of [-1,1])summit(u+sign*(.44+.3*rand(sign,q,s)),v+.52*(rand(sign,salt,11)-.28),.43+.38*rand(sign,r,s),salt+sign)
      }else if(id===2||f.relief===2||[15,29,32].includes(id)){
        const kind=f.relief===2?'hill':({15:'columns',29:'drifts',32:'rock'})[id]??'hill'
        // Leave the painted feature clear of decorative relief.
        const count=paints.length&&!f.relief&&[15,29,32].includes(id)?0:3
        for(let b=0;b<count;b++){
          const u=x+local.dx+(b-1)*.48,v=z+local.dz+.78*(rand(b,salt,s)-.5)
          if(relief&&inCut(u,v))continue
          const p=ground(u,v)
          mark(kind,p,clamp(p.scale*(.5+.36*rand(b,r,s)),9,132),salt+b,{...surface,painted:f.relief===2})
        }
      }
    }
    if(f.oasis)mark('palms',ground(x+local.u+.23,z+local.v),clamp(ground(x,z).scale*.55,11,68),salt)
    for(const p of local.patches){
      if(p.peak)summit(p.x,p.z,.52*p.peak,salt,true)
      else mark(p.pool?'palms':'hill',ground(p.x,p.z),clamp(ground(p.x,p.z).scale*.44,8,92),salt,{snow,painted:true})
    }
    for(const paint of paints){
      const {name}=paint
      // Ponds are already outlined by their actual water contour.
      if(name==='pond')continue
      for(const {i,pose,level,whole,clip} of footprints(paint,x,z,project)){
        const u=x+anchors[i][0]+pose.ox,v=z+anchors[i][1]+pose.oz
        const depression=name==='crater'||name==='ravine'
        const ridge=name==='ridge'
        const p=depression||ridge?cutPlane(project,u,v,pose,whole,name==='crater'):project(u,v)
        if(ridge)p.ridge=true
        const width=ridge?(whole?1.55:.62):depression?(whole?1.06:.424):(whole?.85:.37)*(.6+.2*level)
        const obscured=!depression&&hidden(u,v,land.elevation(u,v)+width*.46)
        mark(name==='drifts'&&snow?'snowdrift':name,p,clamp(p.scale*width,9,140),salt+i,
          {...surface,level,painted:true,hidden:obscured,clip})
      }
    }
  }
  for(const v of vents)peak(v.x,v.z,1.36,v.seed,'volcano',v.level)
  // Use actual worker placements after road, water and settlement clearance.
  for(const mesh of outcrops){
    const type=mesh.name,data=mesh.instanceMatrix.array
    for(let i=0;i<mesh.count;i++){
      const j=i*16,x=data[j+12],z=data[j+14],p=project(x,z)
      const width=Math.hypot(data[j],data[j+2])
      const size=type==='crystals'?data[j+5]*.91:width*(type==='floating'?1.32:1.08)
      const f=world.features?.[key(...hex(x,z))]
      const single=type==='floating'||type==='crystals'&&(!!f?.crystalCount||!f?.landscape?.crystals?.[0])
      const h=land.elevation(x,z)+size*(type==='floating'?1.4:type==='cave'?.32:.9)
      mark(type,p,clamp(size*p.scale,10,124),Math.round(x*1789+z*137),{single,hidden:hidden(x,z,h)})
    }
  }
  // Height shifts the projected base upward, but does not change which
  // side of another object it stands on. Include worker-placed outcrops.
  marks.sort((a,b)=>a.front-b.front||a.y-b.y)
  const {rivers,roads,bridges,lava}=routePlate(land,strokes,project,within,hidden,step,cache)
  for(const {poly,orchard} of land.plan.fields){
    const shape=poly.map(point)
    if(shape.every(p=>p.visible)&&shape.some(p=>within(p,80))&&
      poly.some(([x,z])=>!hidden(x,z,land.elevation(x,z)+.025)))fieldsOnMap.push({shape,orchard})
  }
  // Seed the drawing from map coordinates. A camera turn or an offscreen
  // neighbor must not change the roofline or layout of a settlement.
  function place([x,z],type,walled=false){
    const p=ground(x,z)
    if(!within(p,100)||hidden(x,z,land.elevation(x,z)+.24))return
    const s=Math.floor(2147483647*rand(Math.round(1000*x),Math.round(1000*z),seed))
    places.push({...p,anchor:project(x,z),type,s,walled,size:clamp(p.scale*.67,19,82)})
  }
  for(const {p,kind} of land.atmosphereLandmarks?.()??[])place(p,kind)
  for(const l of land.plan.landmarks??[])place(l.p,l.role)
  for(const {p,item,reason} of land.plan.rural)if(!reason&&['Farm','Windmill'].includes(item[2]))place(p,item[2])
  for(const [x,z,type,walled] of world.villages)place([x,z],type??'Village',walled)
  for(const {x,z,...label} of world.labels??[]){
    const p=ground(x,z)
    if(within(p))labels.push({...p,...label})
  }
  const corners=view.corners??seaCorners(view.cam)
  // Only these two styles need additional projected geometry. Keep it
  // for palette edits and the final PNG, without rerunning the terrain job.
  let bands,tiles
  function survey(){
    cache.survey??=[.18,.32,.46,.60,.75,.90,1.05,1.2,1.4,1.6,1.8,2,2.25,2.5,2.75,3,3.5,4].map(level=>
      contours(n,fields.base,level,location,level))
    return cache.survey.map(rings=>projected(rings,project))
  }
  function hexes(){
    const points=[[0,-1],[root/2,-.5],[root/2,.5],[0,1],[-root/2,.5],[-root/2,-.5]]
    const cells=[]
    for(const k of Object.keys(world.cells)){
      const [id,f]=layers(world,k)
      if([7,17,18,19,20].includes(id))continue
      const [x,z]=center(...k.split(',').map(Number)),p=project(x,z)
      if(!within(p,p.scale*2))continue
      const ring=points.map(([u,v])=>project(x+u,z+v))
      const trees=!!woods(f)
      const relief=id===3||f.relief===3?'stone':id===2||f.relief===2?'hill':null
      const shade=[5,30,iceId].includes(id)?'snow':dryShades[id]??([4,29,31].includes(id)?'sand':
        [6,26].includes(id)?'marsh':trees?'forest':relief??([15,16,32].includes(id)?'stone':'grass'))
      cells.push({...p,ring,shade,trees:woods(f)===127,relief,volcano:f.volcano,cut:inCut(x,z)})
    }
    return cells
  }
  return {width,height,north,bed:bedPlate(world,land,project,within),clouds:cloudMarks(world,project,width,height,cache.banks??=cloudBanks(world)),
    get elevationBands(){return bands??=survey()},
    get hexes(){return tiles??=hexes()},
    get grid(){return hexLines(project,width,height,corners)},
    ruler:ruler(view,world,width,height),seed,sea,water,lakes,wash,drylands,marks,ridges,terrainLines,rivers,roads,bridges,lava,fieldsOnMap,places,labels}
}
