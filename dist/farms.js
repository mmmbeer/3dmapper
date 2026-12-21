import {spatialIndex} from './spatial-index.js'
import {inSite} from './outlines.js'
import {homestead} from './homestead.js'
import {roadAccess,shoulder} from './access.js'
import {rand,clamp} from './world.js'
import {radiusOf} from './biomes.js'
import {distance,offset,bearing,closest} from './landmarks.js'

import {inside,fieldPoint,between,furrows,growField,sliceField,farmland,verge} from './parcels.js'
import {enclose,edging,mergeEdges} from './edges.js'
export {inside,fieldPoint} from './parcels.js'
const half=Math.PI/2
export const crops=[['#dfac48','#ffda74'],['#a3b747','#daea71'],['#b67946','#e8ac60'],['#76993e','#b9ce57']]

// Start on a real street outside the ramparts, or on a road served by
// that street. Grow a track in short steps and parcel its two shoulders.
export function countryside(plan,w,net,height,occupied,river,districts,cache){
  const arable=farmland(w)
  for(const district of districts){
    const {index,arms,hub,rank,local}=district,site=w.villages[index]
    const radius=radiusOf(site),reach=radius+1.52
    let serial=0
    const roll=()=>rand(local,serial++,317)
    const near=p=>distance(p,site)<reach+1.2
    const entryCache=cache?.begin(plan,district,site,reach,near)
    if(entryCache?.reused)continue
    const neighbors=w.villages.filter(v=>v[5]||near(v))
    const walls=plan.boundaries.filter(poly=>near(poly[0]))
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
    const outside=p=>!walls.some(poly=>inside(p,poly,.063))
    const usable=p=>{
      if(Math.max(Math.abs(p[0]),Math.abs(p[1]))>31.7||distance(site,p)>reach)return false
      const y=height(...p)
      return y>.118&&y<1.32&&!river(...p)&&outside(p)&&
        !neighbors.some(v=>v!==site&&inSite(v,p,.095))&&
        !obstacles.some(p,l=>distance(l.p,p)<l.r+.023)&&!ports.some(d=>distance(d.base,p)<.12)&&
        !cropsIndex.some(p,f=>distance(f.p,p)<f.r+.025&&inside(p,f.poly,.021))
    }
    function entrance(p,a,road){
      const candidate=road?join(p,road,a):{p,a}
      if(!candidate)return
      p=candidate.p;a=candidate.a
      if(distance(p,site)>radius+1.03||!usable(p)||entrances.some(e=>distance(e.p,p)<.19&&Math.cos(e.a-a)>.25))return
      // Prefer a broad, continuous apron of workable ground. Slivers
      // against a cliff or river should not attract a new farm lane.
      let area=0
      for(const t of [.24,.52,.82])for(const u of [-.27,0,.27]){
        const q=offset(offset(p,a,t),a+half,u)
        if(arable(q)&&usable(q)&&!occupied(...q))area+=1-Math.min(1,Math.abs(height(...q)-height(...p))*4)
      }
      if(area<1.5)return
      entrances.push({...candidate,road,score:area+roll()*.75+(road?1.8:0)+(candidate.cross?3:0)-distance(site,p)*2.5})
    }
    const roads=new Set()
    for(const line of arms){
      const p=line.at(-1)
      const road=net.nearest(p,.04)
      if(road)roads.add(road.road)
      else if(distance(site,p)>radius*.68)entrance(p,bearing(line[Math.max(0,line.length-6)],p))
    }
    // A road passing through the plaza can have no separate approach.
    const direct=net.nearest(hub,radius*.14)
    if(direct)roads.add(direct.road)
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
    let count=0
    const target=3+rank+Math.floor(roll()*2)
    function parcel(start,end,side,road,track){
      const axis=bearing(start,end),out=axis+side*half
      const length=distance(start,end)
      const inset=road?road.width*.73+.04:.018
      const frontage=length-inset-.018
      const depth=.45+.31*roll(),splay=(roll()-.5)*.25,bow=(roll()-.5)*.27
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
      const clear=verge([...localLines,track],net.strokes,start,1.22)
      const fits=q=>arable(q)&&usable(q)&&!occupied(...q)&&clear(q)&&distance(q,site)>radius*.8
      const poly=growField(frontage,point,limits,fits,height)
      if(!poly)return
      const p=fieldPoint(poly,.5,.5),r=Math.max(...poly.map(q=>distance(p,q)))
      if(!fits(p)||distance(p,site)<radius+.095)return
      const orchard=count===1||count>3&&roll()<.3
      const t=roll(),crop=orchard?['#7fa848','#a9bc51']:crops[count===0?0:Math.floor(t*crops.length)]
      const field={poly,p,r,crop,orchard,trees:[]}
      const building=count===0?'barn':count===2?'mill':null
      if(building){
        const mill=building==='mill',size=mill?.181:.159
        const front=fieldPoint(poly,.246,0)
        const span=distance(front,fieldPoint(poly,.246,1))
        if(span<.158||distance(poly[0],fieldPoint(poly,1,0))<.257)return
        const point=fieldPoint(poly,.246,Math.min(.46,.105/span))
        if([0,1,2,3].some(i=>!inside(offset(point,axis+i*half,.052),poly)))return
        const h=height(...point)
        const levels=[h,...[0,1,2,3].map(i=>height(...offset(point,axis+i*half,.046)))]
        const low=Math.min(...levels),high=Math.max(...levels)
        if(high-low>.042)return
        const lot={role:building,p:point,angle:-out-half,size,tint:t,low,high,halfW:.047,halfD:.043}
        plan.farms.push(lot)
        field.building=lot
        // Leave a level yard facing the track. Keep crop rows clear of
        // the barn and rotor rather than planting through a foundation.
        field.rows=sliceField(poly,.47,.985,.012,.99)
      }
      if(orchard)for(let i=0;i<4;i++)for(let j=0;j<3;j++){
        const q=fieldPoint(poly,(i+.44+.12*roll())/4,(j+.42+.16*roll())/3)
        field.trees.push({p:q,size:.05+.013*roll(),tint:roll()})
      }
      const entry=fieldPoint(poly,building?.25:.5,0)
      const foot=track.map((b,i)=>i&&closest(entry,track[i-1],b)).slice(1)
        .sort((a,b)=>distance(a,entry)-distance(b,entry))[0]
      enclose(field,w.seed,entry,[foot,entry])
      const cottage=homestead(field,height,[...plan.farms,...planted.flatMap(f=>f.farms)],w.seed)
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
    while(sorted.length&&count<target&&served.length<3){
      const {p,a,road}=sorted.shift()
      if(road&&served.some(s=>s.road&&distance(p,s.p)>.005&&distance(p,s.p)<1.13))continue
      if(served.some(s=>distance(p,s.p)<.43&&Math.cos(a-s.a)>-.82))continue
      const line=[p],before=count
      let from=p,angle=a,used=0
      const phase=roll()*Math.PI*2
      const nearby=spatialIndex()
      for(const edge of paths){
        const [u,v]=edge
        if(distance(p,closest(p,u,v))<1.55)nearby.insert(edge,u,v,.082)
      }
      for(let segment=0;segment<3&&count<target;segment++){
        const len=.372+.17*roll()
        let best
        const minRadius=distance(from,site)-.03
        for(const bend of [0,-.29,.29,-.57,.57]){
          const delta=bend+.29*Math.sin(phase+segment*1.7)
          const samples=[]
          let rise=0,prev=height(...from),q=from
          for(let i=1;i<=24;i++){
            const t=(i-.5)/24
            q=offset(q,angle+delta*t,len/24)
            const h=height(...q),d=distance(q,p)
            if(!usable(q)||Math.abs(h-prev)>.013||distance(q,site)<minRadius)break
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
        for(const s of [side,-side]){
          if(count<target&&parcel(from,end,s,segment===0?road:null,[from,...best.samples]))used=line.length
        }
        from=end
        if(count-before>=3&&sorted.length)break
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
