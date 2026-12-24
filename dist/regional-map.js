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
import {center,clamp,localSeed,rand,root,span} from './world.js'
import {iceId} from './biomes.js'
import {icebergs} from './icebergs.js'
import {layers} from './layers.js'
import {localRelief} from './feature-relief.js'
import {reliefBrushes} from './landscape-terrain.js'
import {anchors,woods} from './segments.js'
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

// A printed summit may be smaller than the terrain or shifted inland.
// Test the actual slope as well as the symbol masks, once per camera view.
function lavaLines({land,cam},project,step,highest){
  const eye=cam.position,spacing=step/4
  function hidden(x,z,h){
    const dx=eye.x-x,dz=eye.z-z,dy=eye.y-h
    const stride=spacing/Math.hypot(dx,dz)
    for(let t=stride;t<1;t+=stride){
      const u=x+t*dx,v=z+t*dz,y=h+t*dy
      if(Math.max(Math.abs(u),Math.abs(v))>=span/2||dy>0&&y>highest+step)break
      if(land.elevation(u,v)>y)return true
    }
    return false
  }
  return land.flows.map(flow=>{
    const points=[],source=flow[0]
    // Follow the molten surface over the caldera, including the longer
    // first segment from its center to the lip. Leave gaps behind ridges.
    for(let i=1;i<flow.length;i++){
      const a=flow[i-1],b=flow[i],dx=b.x-a.x,dz=b.z-a.z
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/spacing))
      for(let j=i===1?0:1;j<=count;j++){
        const x=a.x+dx*j/count,z=a.z+dz*j/count
        const h=Math.max(land.elevation(x,z),a.level??-Infinity)+.012
        const p=project(x,z,h)
        if(p.visible&&hidden(x,z,h))p.visible=false
        // The illustrator may fit the vent farther inland. Blend back
        // to true map positions by the foot of the cone.
        if(source.level!==undefined){
          const distance=Math.hypot(x-source.x,z-source.z)
          p.cone=clamp(Math.min((h-.36)/Math.max(.01,source.level-.36),1.5-distance))
          if(!points.length)p.vent=source.x+','+source.z
        }
        points.push(p)
      }
    }
    return points
  })
}

export function regionalMap(world,view){
  const {land}=view
  land.finishPending()
  const {project,width,height,north}=framing(view)
  const {fields,vents,n,roads:strokes,islets=[],outcrops=[]}=land.cartography(),step=span/n
  const ground=(x,z)=>project(x,z,land.elevation(x,z))
  // Raised ponds share the sea mesh but need a lake edge, not a beach.
  // Keep mouths that connect to open water in the shoreline contour.
  const sea=[]
  const lakes=land.lakes.flatMap(l=>contours(n,fields.base,l.surface,project,l.surface,l.cells))
  for(const ring of contours(n,fields.depthBelow,0,project,0,null,fields.pond)){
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
  const terrainLines=linePlate(world,project,land,within)
  const relief=reliefIndex(world.terrainLines,n)
  function inCut(x,z){
    const k=Math.round((z+32)/step)*(n+1)+Math.round((x+32)/step)
    for(let p=relief?.get(k);p;p=p.next)if(p.d<(p.line.kind==='scarp'?.33:.88))return true
    return false
  }
  const point=([x,z])=>ground(x,z)
  const seed=world.seed,detail=landscapeScale(world)
  const spacing=Math.min(1,detail.spacing)
  function mark(type,p,size,s,extra){
    if(within(p,size*2))marks.push({...p,type,size,s,...extra})
  }
  let highest=0
  // Sample the same continuous canopy and climate fields as the editor.
  // Displace candidates inside their grid square so rows never form.
  for(let j=1;j<n;j++)for(let i=1;i<n;i++){
    const k=i+j*(n+1),h=fields.base[k]
    if(h<.025||fields.pond?.[k])continue
    highest=Math.max(highest,h)
    const x=(i-n/2)*step,z=(j-n/2)*step
    const a=project(x,z,h)
    if(!within(a,Math.min(a.scale*1.2,450)))continue
    const trees=fields.treeCover[k],dry=fields.arid[k],marsh=fields.marsh[k]/255,cold=fields.frost[k]/255
    const s=rand(i,j,seed),v=rand(i,j,seed+81)
    if(!(i%3||j%3)){
      const shade=fields.glacial[k]>95?'glacier':fields.snowfield[k]>100?'snow':fields.lava?.[k]>80?'ash':trees>.26?'forest':dry>.3?'sand':marsh>.3?'marsh':cold>.45?'snow':h>1?'stone':'grass'
      const spot=shade==='glacier'||shade==='snow'||shade==='ash'?project(x,z):a
      wash.push({...spot,shade,r:spot.scale*(.57+.47*s)})
    }
    if(h<.095)continue
    const px=x+.19*(v-.5),pz=z+.19*(rand(i,j,seed+35)-.5)
    const p=ground(px,pz)
    if(!within(p,65)||land.onRiver(px,pz))continue
    const d=clamp(p.scale/49,.63,2.2)*Math.sqrt(spacing)
    if(trees>.14&&s<trees*clamp(p.scale/(78*spacing),.22,spacing<1?.97:.83)&&h<1.85){
      const pine=cold>.36||h>1.05||s>.48&&!fields.rainCover[k]
      mark(pine?'pine':'oak',p,d*(12+v*9),k)
    }else if(s<.03&&trees<.22&&fields.glacial[k]<95&&fields.snowfield[k]<100){
      if(fields.lava?.[k]>80)continue
      mark(marsh>.35?'reeds':dry>.45?'drifts':cold>.55?'snowdrift':h>1.05?'rock':'grass',p,(8+v*10)*d,k)
    }
  }

  function peak(x,z,amount,s,type='peak',level,snowy=false){
    if(relief&&type!=='volcano'&&inCut(x,z))return
    const h=level??land.elevation(x,z)
    const top=project(x,z,h),base=project(x,z,Math.min(h,.36))
    const size=clamp(top.scale*amount,10,260)
    // Anchor the ink summit near its projected crest. At low viewing
    // angles extend the slopes down to the same foot as the terrain.
    const rise=Math.max(size*(.7+.27*rand(s,7,seed)),base.y-top.y+size*.15)
    const vent=type==='volcano'?x+','+z:undefined
    mark(type,{...top,y:top.y+rise-size*.12},size,s,{rise,anchor:project(x,z),snow:snowy||h>1.72,vent})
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
  for(const bin of rangeBins(world).values())for(const edge of bin.items){
    if(seen.has(edge))continue
    seen.add(edge)
    if(edge.secondary||(!edge.dx&&!edge.dz))continue
    const chain=[]
    for(let i=0;i<=12;i++){
      const t=i/12-.5,x=edge.x+t*edge.dx,z=edge.z+t*edge.dz
      const p=ground(x,z)
      if(relief&&inCut(x,z))p.visible=false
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
    const paints=reliefBrushes(f,x,z,s,id)??[]
    const cut=paints.some(b=>['crater','ravine','pond'].includes(b.name))
    const summit=(x,z,size,s)=>peak(x,z,size,s,'peak',undefined,snow)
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
          else mark('hill',p,clamp(p.scale*t.radius*.78,8,110),salt+i,{snow})
        }
      }else if(id===3||f.relief===3){
        const u=x+(id===3?dx*.61:local.dx),v=z+(id===3?dz*.58:local.dz)
        summit(u,v,clamp(.68+land.elevation(u,v)*.32,.86,1.78),salt)
        for(const sign of [-1,1])summit(u+sign*(.44+.3*rand(sign,q,s)),v+.52*(rand(sign,salt,11)-.28),.43+.38*rand(sign,r,s),salt+sign)
      }else if(id===2||f.relief===2||[15,27,28,29,32].includes(id)){
        const kind=f.relief===2?'hill':({15:'columns',27:'mesa',28:'mesa',29:'drifts',32:'rock'})[id]??'hill'
        // Leave the painted feature clear of decorative relief.
        const count=paints.length&&!f.relief&&[15,27,28,29,32].includes(id)?0:3
        for(let b=0;b<count;b++){
          const u=x+local.dx+(b-1)*.48,v=z+local.dz+.78*(rand(b,salt,s)-.5)
          if(relief&&inCut(u,v))continue
          const p=ground(u,v)
          mark(kind,p,clamp(p.scale*(.5+.36*rand(b,r,s)),9,132),salt+b,surface)
        }
      }
    }
    if(f.oasis)mark('palms',ground(x+local.u+.23,z+local.v),clamp(ground(x,z).scale*.55,11,68),salt)
    for(const p of local.patches){
      if(p.peak)summit(p.x,p.z,.52*p.peak,salt)
      else mark(p.pool?'palms':'hill',ground(p.x,p.z),clamp(ground(p.x,p.z).scale*.44,8,92),salt,{snow})
    }
    for(const {name,levels,main,parts} of paints){
      // Ponds are already outlined by their actual water contour.
      if(name==='pond')continue
      for(let i=0;i<7;i++){
        if(!levels[i+1])continue
        const whole=levels[0]&&levels.slice(1).every(Boolean),pose=parts?.[i]??main
        const u=x+anchors[i][0]+pose.ox,v=z+anchors[i][1]+pose.oz
        const level=levels[i+1],depression=name==='crater'||name==='ravine'
        const p=depression?cutPlane(project,u,v,pose,whole,name==='crater'):project(u,v)
        const width=depression?(whole?1.06:.424):(whole?.85:.37)*(.6+.2*level)
        mark(name==='drifts'&&snow?'snowdrift':name,p,clamp(p.scale*width,9,140),salt+i,{...surface,level})
        if(whole)break
      }
    }
  }
  for(const v of vents)peak(v.x,v.z,1.36,v.seed,'volcano',v.level)
  marks.sort((a,b)=>a.y-b.y)
  // Use actual worker placements after road, water and settlement clearance.
  // Keep these painted landmarks legible on top of decorative ridge stamps.
  for(const mesh of outcrops){
    const type=mesh.name,data=mesh.instanceMatrix.array
    for(let i=0;i<mesh.count;i++){
      const j=i*16,x=data[j+12],z=data[j+14],p=project(x,z)
      const width=Math.hypot(data[j],data[j+2])
      const size=type==='crystals'?data[j+5]*.91:width*(type==='floating'?1.32:1.08)
      mark(type,p,clamp(size*p.scale,10,124),Math.round(x*1789+z*137))
    }
  }
  const rivers=[],roads=[],bridges=[]
  function line(samples){
    return samples.map(({x,z,width})=>({...ground(x,z),width}))
  }
  for(const channel of land.channels){
    const points=line(channel.samples)
    for(let i=1;i<points.length;i++){
      // Editable strokes can run well beyond the mouth. Match the
      // hydrology renderer and keep only reaches with a dry endpoint.
      if(channel.samples[i-1].h<=.001&&channel.samples[i].h<=.001)continue
      const a=points[i-1],b=points[i]
      if(a.visible&&b.visible&&(within(a,120)||within(b,120)))
        rivers.push({a,b,size:clamp((a.width*a.scale+b.width*b.scale)*.34,2.3,40)})
    }
  }
  for(const {samples,kind,width:w} of strokes){
    const points=line(samples),p=points.find(a=>within(a,150))
    if(p)roads.push({points,kind,size:clamp(w*p.scale*.91,2.65,13)})
  }
  const lava=lavaLines(view,project,step,highest)
  for(const {x,z,angle,len} of land.bridges){
    const u=Math.sin(angle)*len/2,v=Math.cos(angle)*len/2
    bridges.push([ground(x-u,z-v),ground(x+u,z+v)])
  }
  for(const {poly,orchard} of land.plan.fields){
    const shape=poly.map(point)
    if(shape.some(p=>within(p,80)))fieldsOnMap.push({shape,orchard})
  }
  // Seed the drawing from map coordinates. A camera turn or an offscreen
  // neighbor must not change the roofline or layout of a settlement.
  function place([x,z],type,walled=false){
    const p=ground(x,z)
    if(!within(p,100))return
    const s=Math.floor(2147483647*rand(Math.round(1000*x),Math.round(1000*z),seed))
    places.push({...p,anchor:project(x,z),type,s,walled,size:clamp(p.scale*.67,19,82)})
  }
  for(const {p,kind} of land.atmosphereLandmarks?.()??[])place(p,kind)
  for(const l of land.plan.landmarks??[])place(l.p,l.role)
  for(const {p,item,reason} of land.plan.rural)if(!reason&&['Farm','Windmill'].includes(item[2]))place(p,item[2])
  for(const [x,z,type,walled] of world.villages)place([x,z],type??'Village',walled)
  for(const {x,z,text} of world.labels??[]){
    const p=ground(x,z)
    if(within(p))labels.push({...p,text})
  }
  const corners=view.corners??seaCorners(view.cam)
  // Only these two styles need additional projected geometry. Keep it
  // for palette edits and the final PNG, without rerunning the terrain job.
  let bands,tiles
  function survey(){
    return [.18,.32,.46,.60,.75,.90,1.05,1.2,1.4,1.6,1.8,2,2.25,2.5,2.75,3,3.5,4].map(level=>
      contours(n,fields.base,level,project,level))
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
      const relief=id===3||f.relief===3||f.peaks?'stone':id===2||f.relief===2||f.hills?'hill':null
      const shade=[5,30,iceId].includes(id)?'snow':[4,29,31,33].includes(id)?'sand':
        [6,26].includes(id)?'marsh':trees?'forest':relief??([15,16,27,28,32].includes(id)?'stone':'grass')
      cells.push({...p,ring,shade,trees,relief,volcano:f.volcano})
    }
    return cells
  }
  return {width,height,north,clouds:cloudMarks(world,project,width,height),
    get elevationBands(){return bands??=survey()},
    get hexes(){return tiles??=hexes()},
    get grid(){return hexLines(project,width,height,corners)},
    ruler:ruler(view,world,width,height),seed,sea,water,lakes,wash,marks,ridges,terrainLines,rivers,roads,bridges,lava,fieldsOnMap,places,labels}
}
