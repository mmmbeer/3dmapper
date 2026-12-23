import {orchardGround} from './habitat.js'
import {spatialIndex} from './spatial-index.js'
import {inSite} from './outlines.js'
import {homestead} from './homestead.js'
import {roadAccess,shoulder} from './access.js'
import {landform} from './layers.js'
import {rand,clamp,key,hex} from './world.js'
import {radiusOf} from './biomes.js'
import {distance,offset,bearing,closest} from './landmarks.js'

import {inside,fieldPoint,between,furrows,growField,sliceField,farmland,verge} from './parcels.js'
import {enclose,edging,mergeEdges} from './edges.js'
export {inside,fieldPoint} from './parcels.js'
const half=Math.PI/2
export const crops=[['#dfac48','#ffda74'],['#a3b747','#daea71'],['#b67946','#e8ac60'],['#76993e','#b9ce57']]

// Maximum distance beyond the settlement edge in world coordinates.
export const farmReach=[.82,1.10,1.40]

// A field can survive without its building. Keep trying later frontages
// until the whole foundation fits on roughly level ground.
function farmBuilding(poly,role,axis,out,tint,height){
  const front=fieldPoint(poly,.246,0)
  const span=distance(front,fieldPoint(poly,.246,1))
  if(span<.158||distance(poly[0],fieldPoint(poly,1,0))<.257)return
  const p=fieldPoint(poly,.246,Math.min(.46,.105/span))
  const corners=[0,1,2,3].map(i=>offset(p,axis+Math.PI*.25+i*half,.064))
  if(!corners.every(q=>inside(q,poly)))return
  const levels=[p,...corners].map(q=>height(...q))
  const low=Math.min(...levels),high=Math.max(...levels)
  if(high-low>.042)return
  return {role,p,angle:-out-half,size:role==='mill'?.181:.159,tint,low,high,halfW:.047,halfD:.043}
}

export function countryside(plan,w,net,height,occupied,river,districts,cache){
  for(const district of districts){
    if(district.stronghold)continue
    const {index,arms,hub,rank,local}=district,site=w.villages[index]
    const painted=!!site[5],limit=farmReach[rank]
    const radius=painted?Math.max(...site[5].map(p=>distance(p,site))):radiusOf(site)
    const reach=radius+limit
    // The bounding circle is only a broad-phase filter for a lasso.
    let exit
    const inReach=p=>distance(site,p)<=reach&&(!painted||!exit||distance(exit,p)<=limit)
    let serial=0
    const roll=()=>rand(local,serial++,317)
    const near=p=>distance(p,site)<reach+1.2
    const entryCache=cache?.begin(plan,district,site,reach,near)
    if(entryCache?.reused)continue
    // Each district must record its own soil and adjacent woodland reads.
    const arable=farmland(w,true)
    const neighbors=w.villages.filter(v=>v[5]||near(v))
    const walls=plan.boundaries.filter(poly=>poly.some(near))
    const obstacles=spatialIndex()
    for(const lot of plan.lots)if(near(lot.p))obstacles.insert(lot,lot.p,lot.p,lot.r+.023)
    const cropsIndex=spatialIndex()
    const indexField=f=>cropsIndex.insert(f,f.p,f.p,f.r+.025)
    const paths=[...plan.lanes,...plan.tracks].flatMap(line=>line.slice(1).flatMap((b,i)=>near(b)?[[line[i],b]]:[]))
    const planted=(plan.rural??[]).filter(f=>!f.reason&&near(f.p))
    const fields=[...plan.fields.filter(f=>near(f.p)),...planted]
    fields.forEach(indexField)
    const localLines=[...plan.lanes,...plan.tracks].filter(l=>l.some(near))
    const {nodes,join}=roadAccess(net,localLines,site,reach+.48)
    const ports=plan.ports.filter(d=>near(d.base))
    const entrances=[]
    const limits=walls.map(poly=>{
      const x=poly.map(p=>p[0]),z=poly.map(p=>p[1])
      return {poly,left:Math.min(...x)-.063,right:Math.max(...x)+.063,
        top:Math.min(...z)-.063,bottom:Math.max(...z)+.063}
    })
    const outside=p=>!limits.some(b=>p[0]>=b.left&&p[0]<=b.right&&p[1]>=b.top&&p[1]<=b.bottom&&inside(p,b.poly,.063))
    const usable=(p,field=false,sample)=>{
      if(Math.max(Math.abs(p[0]),Math.abs(p[1]))>31.7||!inReach(p))return false
      const y=sample??height(...p)
      return y>(field ? .169 : .118)&&y<1.32&&!river(...p)&&outside(p)&&
        !neighbors.some(v=>v!==site&&inSite(v,p,.095))&&
        !obstacles.some(p,l=>distance(l.p,p)<l.r+.023)&&!ports.some(d=>distance(d.base,p)<.12)&&
        !cropsIndex.some(p,f=>distance(f.p,p)<f.r+.025&&inside(p,f.poly,.021))
    }
    function entrance(p,a,road,gate){
      const candidate=road?join(p,road,a):{p,a}
      if(!candidate)return
      p=candidate.p;a=candidate.a
      if((painted?!inSite(site,p,.08):distance(p,site)>radius+limit*.55)||!usable(p)||entrances.some(e=>distance(e.p,p)<.19&&Math.cos(e.a-a)>.25))return
      // Prefer a broad, continuous apron of workable ground. Slivers
      // against a cliff or river should not attract a new farm lane.
      let area=0
      for(const t of [.17,.40,.66])for(const u of [-.23,0,.23]){
        const q=offset(offset(p,a,t),a+half,u)
        if(!arable(q)||!usable(q,true)||occupied(...q))continue
        const id=landform(w,key(...hex(...q)),...q)
        const soil=id===13?1.12:[2,8,12].includes(id) ? .65 : [21,23,24,34].includes(id) ? .84 : 1
        const grade=Math.abs(height(...q)-height(...p))/Math.hypot(t,u)
        area+=soil*Math.max(0,1-grade*1.85)
      }
      if(area<.92)return
      entrances.push({...candidate,road,gate,score:area+roll()*.75+(road?1.8:0)+(candidate.cross?3:0)-(painted?0:Math.max(0,distance(site,p)-radius)*4)})
    }
    const roads=new Set()
    for(const line of painted?district.lanes:arms){
      const p=line.at(-1)
      const road=net.nearest(p,.04)
      if(painted){
        const a=bearing(line[Math.max(0,line.length-6)],p)
        if(!inside(offset(p,a,.17),site[5]))entrance(p,a)
      }else if(road)roads.add(road.road)
      else if(distance(site,p)>radius*.68)entrance(p,bearing(line[Math.max(0,line.length-6)],p))
    }
    // Painted streets end just beyond their arch, still inside the wall
    // setback. Begin each track at the opening and grow plots beyond it.
    for(const gate of district.gates??[]){
      const center=between(gate.p,gate.q,.5)
      for(const side of [-1,1]){
        const a=bearing(gate.p,gate.q)+side*half,p=offset(center,a,.11)
        if(!outside(p)||inside(offset(p,a,.12),site[5]))continue
        const road=net.nearest(center,.035)
        if(road){
          const node=net.nearest(offset(center,a,.18),.05,r=>r===road.road)
          if(node)for(const turn of [-1,1])entrance(node.p,a+turn*half,road.road)
        }else if([0,.02,.04,.06,.08,.10,.11].every(d=>{
          const q=offset(center,a,d)
          return height(...q)>.118&&!occupied(...q)&&!river(...q)&&!cropsIndex.some(q,f=>inside(q,f.poly,.02))
        }))entrance(p,a,null,center)
      }
    }
    // A road passing through the plaza can have no separate approach.
    const direct=net.nearest(hub,radius*.14)
    if(direct&&!painted)roads.add(direct.road)
    for(const node of nodes)if(roads.has(node.road)&&distance(site,node.p)>radius+.04){
      entrance(node.p,node.a+Math.PI,node.road)
    }
    for(const road of roads){
      const samples=road.samples
      for(let i=1;i<samples.length;i++){
        const u=samples[i-1],v=samples[i],a=[u.x,u.z],b=[v.x,v.z]
        const foot=closest(site,a,b)
        if(distance(foot,site)>radius+.72)continue
        for(const end of [a,b]){
          const angle=bearing(foot,end)
          for(let d=0;d<Math.min(distance(foot,end),radius+.83);d+=.21){
            const p=offset(foot,angle,d),r=distance(p,site)
            if(r<radius+.09||r>radius+.73)continue
            for(const side of [-1,1])entrance(p,angle+side*half,road)
          }
        }
      }
    }
    let count=0,buildings=0,orchards=0,pastures=0
    const target=[7,12,18][rank]+Math.floor(roll()*2)
    const openField=(q,h)=>{
      if(!arable(q)||!usable(q,true,h)||occupied(...q))return false
      if(painted?inside(q,site[5],.022):distance(q,site)<radius*.89)return false
      return true
    }
    function parcel(start,end,side,road,track,clear){
      const axis=bearing(start,end),out=axis+side*half
      const length=distance(start,end)
      const inset=road?road.width*.73+.04:.018
      const frontage=length-inset-.018
      const depth=.36+.05*rank+.19*roll(),splay=(roll()-.5)*.25,bow=(roll()-.5)*.27
      const edge=road&&shoulder(road,start,out,depth,-side)
      const drift=edge?clamp(Math.cos(bearing(start,edge)-axis)*distance(start,edge)-inset,-.16,.13):0
      const lane=u=>{
        const t=(inset+u*frontage)/length*(track.length-1),i=Math.floor(t)
        return between(track[i],track[i+1],t-i)
      }
      // Sweep from the actual curved lane. The short side leans along
      // the adjoining main road. Each strip stops at its own far bank.
      const point=(u,d)=>offset(offset(lane(u),out,.044+d),axis,(1-u)*drift*d/depth)
      const limits=u=>[0,depth*(1+splay*(2*u-1)+bow*Math.sin(Math.PI*u))]
      const fits=(q,h)=>openField(q,h)&&clear(q)
      if(frontage<.14)return
      const poly=growField(frontage,point,limits,fits,height)
      if(!poly)return
      const p=fieldPoint(poly,.5,.5),r=Math.max(...poly.map(q=>distance(p,q)))
      if(!fits(p)||(!painted&&distance(p,site)<radius+.06))return
      // Measure both axes, including the grade parallel to the track.
      const [x,z]=p
      if(Math.hypot(height(x+.05,z)-height(x-.05,z),height(x,z+.05)-height(x,z-.05))>.039)return
      const t=roll()
      const orchard=count>=1&&(!orchards||count>3&&roll()<.29)&&orchardGround(w,p)&&poly.every(q=>orchardGround(w,q))
      const building=!orchard&&buildings<2&&farmBuilding(poly,buildings?'mill':'barn',axis,out,t,height)
      const pasture=!building&&!orchard&&count>=2&&(!pastures||roll()<.24)
      const crop=orchard?['#7fa848','#a9bc51']:pasture?['#94bb64','#94bb64']:crops[count===0?0:Math.floor(t*crops.length)]
      const field={poly,p,r,crop,orchard,pasture,trees:[]}
      if(building){
        buildings++
        plan.farms.push(building)
        field.building=building
        field.rows=sliceField(poly,.47,.985,.012,.99)
      }
      if(orchard)orchards++
      if(pasture)pastures++
      if(orchard)for(let i=0;i<4;i++)for(let j=0;j<3;j++){
        const q=fieldPoint(poly,(i+.44+.12*roll())/4,(j+.42+.16*roll())/3)
        if(orchardGround(w,q))field.trees.push({p:q,size:.05+.013*roll(),tint:roll()})
      }
      const entry=fieldPoint(poly,building?.25:.5,0)
      const foot=track.map((b,i)=>i&&closest(entry,track[i-1],b)).slice(1)
        .sort((a,b)=>distance(a,entry)-distance(b,entry))[0]
      enclose(field,w.seed,entry,[foot,entry])
      const cottage=!pasture&&homestead(field,height,[...plan.farms,...planted.flatMap(f=>f.farms)],w.seed)
      if(cottage)plan.farms.push(cottage)
      mergeEdges([field],fields.filter(f=>f.edges&&distance(p,f.p)<r+f.r+.09))
      fields.push(field)
      indexField(field)
      district.fields.push(field)
      plan.fields.push(field)
      count++
      return true
    }
    const sorted=entrances.sort((u,v)=>v.score-u.score)
    const served=[]
    // One shared access serves multiple parcels. Give the opposite
    // shoulder the same junction when both sides of the road are usable.
    while(sorted.length&&count<target&&served.length<4+rank){
      const {p,a,road,gate}=sorted.shift()
      exit=gate??p
      // A turnoff on a through road may sit just beyond the lasso.
      // Measure its allowance from the outline, including that first gap.
      if(painted&&!inside(exit,site[5])){
        const start=exit
        exit=site[5].map((q,i)=>closest(start,site[5].at(i-1),q))
          .reduce((a,b)=>distance(start,a)<distance(start,b)?a:b)
      }
      if(road&&localLines.some(line=>{
        const d=distance(line[0],p)
        return d>.005&&d<.56&&net.nearest(line[0],.012)?.road===road
      }))continue
      if(road&&served.some(s=>s.road&&distance(p,s.p)>.005&&distance(p,s.p)<1.13))continue
      if(served.some(s=>distance(p,s.p)<.30&&Math.cos(a-s.a)>-.82))continue
      const line=gate?[gate,p]:[p],before=count
      let from=p,angle=a,used=0
      const phase=roll()*Math.PI*2
      const nearby=spatialIndex()
      for(const edge of paths){
        const [u,v]=edge
        if(distance(p,closest(p,u,v))<1.55)nearby.insert(edge,u,v,.082)
      }
      for(let segment=0;segment<3&&count<target;segment++){
        const remaining=painted?limit-distance(exit,from):reach-distance(site,from)
        const len=Math.min(remaining-.008,.316+rank*.035+.092*roll()+(road&&!segment ? .07 : 0))
        if(len<.19)break
        let best
        const minRadius=painted?0:distance(from,site)-.03
        for(const bend of [0,-.29,.29,-.57,.57]){
          const delta=bend+.29*Math.sin(phase+segment*1.7)
          const samples=[]
          let rise=0,prev=height(...from),q=from
          for(let i=1;i<=24;i++){
            const t=(i-.5)/24
            q=offset(q,angle+delta*t,len/24)
            const h=height(...q),d=distance(q,p)
            if(!usable(q,false,h)||Math.abs(h-prev)>.013||distance(q,site)<minRadius)break
            if(d>(road?road.width*.87+.045:.05)&&occupied(...q))break
            if(d>.105&&nearby.some(q,([u,v])=>distance(q,closest(q,u,v))<.082))break
            samples.push(q)
            rise+=Math.abs(h-prev);prev=h
          }
          if(samples.length!==24)continue
          const score=rise*7+Math.abs(bend)*.15+roll()*.045
          if(!best||score<best.score)best={samples,score,turn:angle+delta}
        }
        if(!best)break
        line.push(...best.samples)
        const end=line.at(-1)
        angle=best.turn
        const side=roll()<.5?1:-1
        // Both sides share the same centerline and road setbacks.
        const track=[from,...best.samples]
        const clear=verge([...localLines,track],net.strokes,from,1.22)
        for(const s of [side,-side]){
          if(count<target&&parcel(from,end,s,segment===0?road:null,track,clear))used=line.length
        }
        from=end
        if(count===before||count-before>=4&&sorted.length)break
      }
      if(used){
        const track=line.slice(0,used)
        served.push({p,a,road})
        localLines.push(track)
        district.tracks.push(track)
        plan.tracks.push(track)
        for(let i=1;i<track.length;i++)paths.push([track[i-1],track[i]])
        if(road&&served.length===1){
          const other=sorted.findIndex(e=>e.road===road&&distance(e.p,p)<.05&&Math.cos(e.a-a)<-.9)
          if(other>=0)sorted.unshift({...sorted.splice(other,1)[0],p,a:a+Math.PI})
        }
      }
    }
    entryCache?.save()
  }
}
export function drawFarms(ctx,plan){
  ctx.save()
  ctx.globalCompositeOperation='destination-over'
  const entrances=plan.fields.map(f=>f.gate?.approach).filter(Boolean)
  const paths=[...plan.tracks,...entrances,...plan.fields.map(f=>f.drive).filter(Boolean)]
  for(const [width,color] of [[.021,'#f7d093'],[.034,'#936538']]){
    ctx.strokeStyle=color;ctx.lineWidth=width
    for(const track of paths){
      ctx.beginPath()
      for(const p of track)ctx.lineTo(...p)
      ctx.stroke()
    }
  }
  // Lay rows into the terrain atlas. Every furrow follows the same
  // triangulated surface as the road and the ground underneath it.
  for(const field of plan.fields){
    const {poly,crop,rows}=field
    if(field.yard){
      ctx.beginPath()
      for(const q of field.yard)ctx.lineTo(...q)
      ctx.closePath();ctx.fillStyle='#bfbc78';ctx.fill()
    }
    for(const {type,points} of field.edges){
      ctx.beginPath()
      for(const p of points)ctx.lineTo(...p)
      ctx.strokeStyle=edging[type]
      ctx.lineWidth=type==='hedge'?.028:type==='stone'?.02:.011
      ctx.stroke()
    }
    ctx.beginPath()
    for(const p of poly)ctx.lineTo(...p)
    ctx.closePath()
    ctx.strokeStyle='#806135';ctx.lineWidth=.017;ctx.stroke()
    ctx.strokeStyle=crop[1];ctx.lineWidth=.021
    for(const [a,b] of furrows(field)){
      ctx.beginPath()
      ctx.moveTo(...a)
      ctx.lineTo(...b)
      ctx.stroke()
    }
    if(rows){
      ctx.fillStyle=crop[0];ctx.beginPath()
      for(const p of rows)ctx.lineTo(...p)
      ctx.closePath();ctx.fill()
    }
    ctx.fillStyle=rows?'#b1b961':crop[0];ctx.beginPath()
    for(const p of poly)ctx.lineTo(...p)
    ctx.closePath();ctx.fill()
  }
  ctx.restore()
}
