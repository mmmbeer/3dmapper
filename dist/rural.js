import {orchardGround} from './habitat.js'
import {landform} from './layers.js'
import {inSite} from './outlines.js'
import {roadAccess,detour} from './access.js'
import {distance,offset,bearing,closest} from './landmarks.js'
import {inside,fieldPoint,crops} from './farms.js'
import {growField,verge,farmland,between} from './parcels.js'
import {regionProposal} from './regions.js'
import {homestead} from './homestead.js'
import {enclose,mergeEdges} from './edges.js'
import {rand,hex,key,mix,validRural} from './world.js'

const half=Math.PI/2
export const spacing={Farm:.66,Field:.53,Orchard:.5,Windmill:.31}
const dimensions={Farm:[.52,.41],Field:[.49,.34],Orchard:[.42,.34],Windmill:[.235,.235]}
function frontage(p,poly){
  let best,d=Infinity
  for(let i=0;i<poly.length;i++){
    const q=closest(p,poly[i],poly[(i+1)%poly.length])
    const gap=distance(q,p)
    if(gap<d){best=q;d=gap}
  }
  return best
}
const overlaps=(a,b,pad)=>distance(a.p,b.p)<a.r+b.r+pad&&[a,b].some((f,i)=>{
  const other=i?a:b
  return f.poly.some(p=>inside(p,other.poly,pad))
})

// A compact version of slope-weighted parcel growth (Emilien et al.,
// 2012). Test road and contour bearings first, then contract the plot
// to a usable size between existing boundaries.
export function ruralProposal(item,plan,w,net,height,occupied,river,prior=plan.rural??[]){
  const [x,z,kind]=item,p=[x,z],y=height(x,z)
  const fail=reason=>({item,p,reason})
  if(!validRural(item))return fail('Too close to the map edge')
  if(!(y>.115)||river(x,z))return fail('Choose dry ground')
  if(y>1.55||[3,5,6,15,16].includes(landform(w,key(...hex(x,z)),x,z)))return fail('Choose gentler, open terrain')
  const near=v=>distance(p,v)<2.3
  const lots=plan.lots.filter(l=>near(l.p))
  const walls=plan.boundaries.filter(poly=>near(poly[0]))
  const sites=w.villages.filter(v=>v[5]||near(v))
  const plots=prior.filter(f=>!f.reason&&near(f.p))
  const lanes=plan.lanes.filter(line=>line.some(near))
  const shared=plots.filter(f=>f.to).map(f=>f.tracks.at(-1))
  const {join}=roadAccess(net,[...lanes,...shared],p,1.8)
  const ends=[],walkups=[],seen=new Set()
  let roadBearing
  // Use projected points on the actual drawn curves, even for long,
  // two-point strokes. Try another frontage when a river divides them.
  for(let i=0;i<3;i++){
    const match=net.nearest(p,1.23,r=>!seen.has(r))
    if(!match)break
    seen.add(match.road)
    const a=bearing(match.p,p)
    roadBearing??=a+Math.PI
    const entry=join(match.p,match.road,a)
    // If the neighboring access is too short to branch from, a field
    // right on the shoulder can open straight onto the road instead.
    if(!entry&&match.d<.56&&!net.junctions.some(j=>distance(match.p,j.p)<.19))
      walkups.push({p:match.p,width:match.road.width,to:'road',walkup:true})
    if(entry&&distance(p,entry.p)<1.34)ends.push({...entry,d:distance(p,entry.p),to:'road',width:match.road.width})
  }
  for(const line of lanes){
    let q
    for(let i=1;i<line.length;i++){
      const a=closest(p,line[i-1],line[i])
      if(!walls.some(poly=>inside(a,poly,.046))&&(!q||distance(a,p)<distance(q,p)))q=a
    }
    if(q&&distance(q,p)<1.18)ends.push({p:q,d:distance(q,p),to:'town'})
  }
  for(const plot of plots){
    if(!plot.to)continue
    const line=plot.tracks.at(-1)
    let q
    for(let j=1;j<line.length;j++){
      const a=closest(p,line[j-1],line[j])
      if(distance(a,line.at(-1))<.09||inside(a,plot.poly,.035))continue
      if(!q||distance(a,p)<distance(q,p))q=a
    }
    if(q&&distance(q,p)<.77)ends.push({p:q,d:distance(q,p),to:plot.to,shared:true})
  }
  ends.sort((a,b)=>a.d-b.d)
  const targets=[]
  for(const end of ends)if(targets.length<7&&!targets.some(e=>distance(e.p,end.p)<.085))targets.push(end)
  const clear=q=>height(...q)>.106&&!river(...q)&&!walls.some(poly=>inside(q,poly,.05))&&
    !lots.some(l=>distance(q,l.p)<l.r+.018)&&!plan.ports.some(d=>distance(q,d.base)<.12)
  if(!clear(p)||sites.some(v=>inSite(v,p,.035)))return fail('Choose land outside town')
  if(occupied(...p))return fail('Move off the road or river')
  if(plots.some(f=>inside(p,f.poly,.022)))return fail('Already planted here')
  if(kind==='Orchard'&&!orchardGround(w,p))return fail('Choose fertile, unfrozen land for fruit trees')
  const arable=farmland(w)
  if(kind!=='Windmill'&&!arable(p))return fail('Choose open land outside the forest')
  const vergeClear=verge([...lanes,...plots.flatMap(f=>f.tracks)],net.strokes,p,.93)
  const seed=rand(Math.round(x*47),Math.round(z*47),w.seed+179)*1e8|0
  let serial=0
  const roll=()=>rand(seed,serial++,259)
  const mill=kind==='Windmill',farm=kind==='Farm',orchard=kind==='Orchard'
  const width=dimensions[kind][0]*(mill?1:.91+.15*roll()),depth=dimensions[kind][1]*(mill?1:.92+.13*roll())
  const dx=height(x+.18,z)-height(x-.18,z),dz=height(x,z+.18)-height(x,z-.18)
  const grade=Math.hypot(dx,dz),contour=Math.atan2(dz,dx)+half
  const approach=roadBearing??(targets.length?bearing(p,targets[0].p):grade>.025?contour:roll()*2*Math.PI)
  const row=plots.filter(f=>distance(p,f.p)<.68).sort((a,b)=>distance(p,a.p)-distance(p,b.p))[0]
  const bearings=[approach,approach+.31,approach-.31,contour,contour+Math.PI,approach+half]
  if(row)bearings.unshift(row.face)
  const skew=[roll(),roll(),roll(),roll()].map(t=>(t-.5)*(mill?0:.19))
  let best
  const heights=mill?.042:farm?.081:.112
  const free=q=>!sites.some(v=>v[5]&&inSite(v,q,.045))&&Math.abs(height(...q)-y)<heights&&clear(q)&&!occupied(...q)&&vergeClear(q)&&
    (mill||arable(q))&&(!orchard||orchardGround(w,q))&&!plots.some(f=>distance(q,f.p)<f.r+.03&&inside(q,f.poly,.028))
  if(!mill&&!farm){
    // A painted seed can claim extra ground up to a bank or roadside.
    // In tight corners try the alternate bearings and favor usable area.
    for(const face of [...new Set(bearings)]){
      const span=width*(orchard?1.2:1.39)
      const pos=(u,v)=>offset(offset(p,face+half,(u-.5)*span),face,-v)
      const limits=u=>{
        const bulge=Math.sin(u*Math.PI)
        return [-depth*(.85+mix(skew[0],skew[1],u)+skew[2]*bulge),
          depth*(.99+1.55*mix(skew[2],skew[3],u)+skew[0]*bulge)]
      }
      const poly=growField(span,pos,limits,free,height,true)
      if(!poly||!inside(p,poly))continue
      const r=Math.max(...poly.map(q=>distance(p,q)))
      let area=0
      for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length]
        area+=a[0]*b[1]-a[1]*b[0]
      }
      area=Math.abs(area)*.5
      const score=area-.09*(1-Math.cos(face-approach))-.38*grade*Math.abs(Math.sin(face-contour))-
        (row?.09*(1-Math.cos(2*(face-row.face))):0)
      if(!best||score>best.score)best={poly,p,r,face,size:Math.min(1,Math.sqrt(area/.17)),score}
      if(score>span*depth*1.67)break
    }
  }else for(const size of mill?[1]:[1,.88]){
    for(const face of bearings){
      const w=width*size,d=depth*size
      const pos=(u,v)=>offset(offset(p,face+half,u*w),face,v*d)
      const poly=[pos(-.5,.5+skew[0]),pos(.5,.5+skew[1]),pos(.5+skew[2],-.5),pos(-.5+skew[3],-.5)]
      const r=Math.max(...poly.map(q=>distance(p,q)))
      const candidate={poly,p,r,face,size}
      if(plots.some(f=>overlaps(candidate,f,.021)||inside(f.p,poly,.02)))continue
      const score=grade*1.9*Math.abs(Math.sin(face-contour))+(targets.length?.25:.045)*(1-Math.cos(face-approach))+
        (row?.065*(1-Math.cos(2*(face-row.face))):0)+.05*(1-size)
      if(best&&score>=best.score)continue
      if(!poly.every(free))continue
      const nx=Math.ceil(w/.021),nz=Math.ceil(d/.021)
      let ok=true
      for(let i=0;i<=nx&&ok;i++)for(let j=0;j<=nz;j++){
        if(!free(fieldPoint(poly,i/nx,j/nz))){ok=false;break}
      }
      if(ok)best={...candidate,score}
    }
    if(best)break
  }
  if(!best)return fail('Needs more open, level ground')
  const {poly,r,face}=best
  const at=(u,v)=>fieldPoint(poly,u,v)
  const result={item,p,r,poly,face,fields:[],farms:[],tracks:[],lanes:[],lots:[],ports:[],walls:[]}
  function building(role,q,size){
    const levels=[height(...q)]
    for(let i=0;i<8;i++)levels.push(height(...offset(q,face+i*half/2,.3*size)))
    const low=Math.min(...levels),high=Math.max(...levels)
    if(high-low>.046)return false
    result.farms.push({p:q,role,low,high,halfW:size*.3,halfD:size*.28,size,tint:roll(),angle:half-face})
    return true
  }
  if(mill){
    if(!building('mill',p,.203))return fail('Needs a level foundation')
  }else{
    const crop=orchard?['#83a744','#acbe5d']:crops[Math.floor(roll()*crops.length)]
    let soil=poly
    if(farm){
      // Preserve the yard and extend the crop side into the available
      // space. The internal path reaches the actual side of the crop.
      const pos=(u,v)=>between(at(0,.5+v),at(1,.5+v),.49+.82*u)
      const patch=growField(width*.82,pos,u=>[-.48-u*.23,.47+u*.31],free,height)
      soil=patch??[at(.49,.035),at(.98,.035),at(.98,.97),at(.49,.97)]
      result.poly=[poly[0],at(.49,0),...soil,at(.49,1),poly[3]]
      result.r=Math.max(...result.poly.map(q=>distance(p,q)))
    }
    const center=fieldPoint(soil,.5,.5)
    const field={p:center,r:Math.max(...soil.map(q=>distance(center,q))),poly:soil,crop,orchard,trees:[]}
    if(farm){
      if(!building('barn',at(.21,.64),.173)||!building('cottage',at(.19,.23),.138))return fail('Needs level building sites')
      const turn=at(.31,.49),entry=fieldPoint(soil,0,.5)
      result.tracks.push([at(.35,0),at(.365,.32),turn,at(.22,.5)],[turn,entry])
      enclose(field,w.seed,entry)
    }
    if(orchard){
      const cols=best.size<.8?3:4,rows=best.size<.8?3:4
      for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
        const tree=at((i+.44+.12*roll())/cols,(j+.42+.16*roll())/rows)
        if(orchardGround(w,tree))field.trees.push({p:tree,size:.058+.018*roll(),tint:roll()})
      }
    }
    result.fields.push(field)
  }

  // Adapt Galin et al. (2010) to short farm tracks. Compare curved
  // alternatives by length, total climb and bend. Water and walls block
  // the whole candidate, even if both endpoints are otherwise reachable.
  let link
  function passable(q,target){
    const d=distance(q,target.p)
    if(d>(target.width??0)*.75+.025&&occupied(...q))return false
    if(d>.042&&shared.some(line=>line.some(v=>distance(q,v)<.026)))return false
    return clear(q)&&!inside(q,result.poly)&&!plots.some(f=>distance(q,f.p)<f.r+.02&&inside(q,f.poly,.015))
  }
  for(const target of [...targets,...walkups]){
    if(target.walkup&&link)break
    const end=target.p,start=farm?at(.35,0):frontage(end,poly)
    const length=distance(start,end),a=bearing(start,end)
    if(length<.008||length>(target.walkup?.215:1.3))continue
    const n=Math.ceil(length/.016)
    for(const curve of [.08,-.08,0,.25,-.25,.4,-.4]){
      const line=[start]
      let cost=length*(1+curve*curve*2)+(curve===0?.017:0)+(target.shared?-.21:target.cross?-.12:0),prev=height(...start)
      if(link&&cost>=link.cost)continue
      for(let i=1;i<=n;i++){
        const t=i/n
        // A neighboring street fixes the tangent at an aligned crossroads.
        const control=target.a===undefined?a+Math.PI:target.a
        const drift=offset(end,control,length*.43)
        const mid=[mix(start[0],drift[0],t),mix(start[1],drift[1],t)]
        const spine=[mix(mid[0],mix(drift[0],end[0],t),t),mix(mid[1],mix(drift[1],end[1],t),t)]
        const q=i===n?end:offset(spine,a+half,16*t*t*(1-t)*(1-t)*length*curve)
        const h=height(...q),rise=Math.abs(h-prev)
        if(rise>distance(q,line.at(-1))*.63+.001||!passable(q,target))break
        cost+=rise*3
        if(link&&cost>=link.cost)break
        line.push(q);prev=h
      }
      if(line.length===n+1&&(!link||cost<link.cost))link={line,cost,to:target.to}
    }
  }
  if(!link)for(const target of targets.slice(0,3)){
    const start=farm?at(.35,0):frontage(target.p,poly)
    const line=detour(start,target.p,q=>passable(q,target),height)
    if(line){link={line,to:target.to};break}
  }
  if(link){
    if(mill){
      const direction=bearing(p,link.line[0])
      result.farms[0].angle=half-direction
      link.line.unshift(offset(p,direction,.043))
    }
    result.tracks.push(link.line)
    result.to=link.to
  }
  if(!mill&&!farm){
    const field=result.fields[0]
    enclose(field,w.seed,link?.line[0])
    const house=homestead(field,height,plots.flatMap(f=>f.farms),w.seed)
    if(house)result.farms.push(house)
  }
  if(!mill)mergeEdges(result.fields,plots.flatMap(f=>f.fields))
  return result
}

export function plant(plan,w,net,height,occupied,river){
  plan.rural=[]
  for(const item of w.rural??[]){
    const create=item[3]?regionProposal:ruralProposal
    const f=create(item,plan,w,net,height,occupied,river)
    if(f.reason){
      plan.rural.push({item,p:item.slice(0,2),reason:f.reason})
      continue
    }
    plan.rural.push(...(f.plots??[f]))
    plan.fields.push(...f.fields)
    plan.tracks.push(...f.tracks)
    plan.farms.push(...f.farms)
  }
}
