import {spatialIndex} from './spatial-index.js'
import {fortify} from './fortifications.js'
import {isStronghold,lotFloor,siteFloor} from './biomes.js'
import {distance,bearing,offset,ring,closest,waterfront} from './landmarks.js'
import {expansion} from './expansion.js'
import {inside,inSite} from './outlines.js'
import {between} from './parcels.js'
import {subdivide} from './urban.js'
import {Queue} from './priority-queue.js'
import {rand,hex,key} from './world.js'

const bounds=(poly,i)=>[Math.min(...poly.map(p=>p[i])),Math.max(...poly.map(p=>p[i]))]
const average=ps=>ps.reduce((a,p)=>[a[0]+p[0]/ps.length,a[1]+p[1]/ps.length],[0,0])
const sides=[[1,0],[0,1],[-1,0],[0,-1]]
const directions=[...sides,[1,1],[-1,1],[-1,-1],[1,-1]]
function margin(p,poly){
  let gap=Infinity
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[j],b=poly[i],x=b[0]-a[0],z=b[1]-a[1]
    const u=p[0]-a[0],v=p[1]-a[1]
    const t=Math.max(0,Math.min(1,(x*u+z*v)/(x*x+z*z||1)))
    gap=Math.min(gap,(u-t*x)**2+(v-t*z)**2)
  }
  return Math.sqrt(gap)
}
export function proposeTown(map,land,outline,type,walls,carve=false,level=false){
  const fail=reason=>({reason})
  if(!outline||outline.length<3||outline.some(p=>p.some(v=>Math.abs(v)>30)))return fail('Trace an area inside the map')
  const growth=expansion(map,outline)
  if(growth.reason)return growth
  const {joined,cores,holes=[]}=growth
  if(isStronghold(type)||joined.some(v=>isStronghold(v[2])))return fail('Keep castles and forts outside painted towns')
  if(!joined.length&&map.villages.length>=800)return fail('Settlement limit reached')
  outline=growth.outline
  if(outline.some(p=>p.some(a=>Math.abs(a)>30)))return fail('Stay inside the map edge')
  const ranks=['Village','Town','City']
  for(const v of joined){
    if(ranks.indexOf(v[2])>ranks.indexOf(type))type=v[2]
    walls=walls||!!v[3]
  }
  const [a,b]=bounds(outline,0),[c,d]=bounds(outline,1)
  // Choose an actual buildable anchor for road routing. The centroid of
  // a crescent can be in water or outside the lasso altogether.
  const center=[(a+b)/2,(c+d)/2],step=Math.max(.067,Math.max(b-a,d-c)/48)
  let anchor,score=-Infinity
  for(let x=a+step/2;x<b;x+=step)for(let z=c+step/2;z<d;z+=step){
    const p=[x,z]
    if(!inside(p,outline)||holes.some(h=>inside(p,h))||land.onRiver(x,z)||land.elevation(x,z)<siteFloor)continue
    const rise=Math.abs(land.elevation(x+.06,z)-land.elevation(x-.06,z))+Math.abs(land.elevation(x,z+.06)-land.elevation(x,z-.06))
    const s=Math.min(.36,margin(p,outline))-.24*distance(center,p)-rise*4-
      .55*(land.network.nearest(p,.36)?.d??.36)
    if(s>score){score=s;anchor=p}
  }
  if(!anchor)return fail('Include more dry land')
  const first=joined[0]
  if(first&&!land.onRiver(first[0],first[1])&&land.elevation(first[0],first[1])>=siteFloor)anchor=first.slice(0,2)
  const site=[...anchor,type,walls,first?.[4]||1,outline]
  if(cores){
    const valley=joined.find(v=>v[6]?.valley)?.[6].valley
    const floor=level&&joined.find(v=>v[6]?.level)?.[6].level
    site.push({cores,holes,...(valley?{valley}:floor?{level:floor}:{})})
  }
  const plan=land.previewSite(site,first,joined,carve,level)
  if(!plan)return fail('Include more level ground or trace a wider area')
  if(joined.length&&!plan.lots.some(l=>joined.every(v=>!inSite(v,l.p)))&&
    !plan.lanes.some(line=>line.some(p=>joined.every(v=>!inSite(v,p)))))
    return fail('Extend onto more buildable land')
  return {site,plan,joined}
}

// Sample a clearance mask inside the lasso. A bank, impassable ridge or
// inlet can divide one settlement into independently accessible quarters.
function survey(poly,height,river,net,w,holes,valley){
  const [a,b]=bounds(poly,0),[c,d]=bounds(poly,1)
  const span=Math.max(b-a,d-c)
  const step=span<.72 ? .026 : Math.max(.043,span/200)
  const width=Math.ceil((b-a)/step)+4,rows=Math.ceil((d-c)/step)+4
  const origin=[(a+b-step*(width-1))/2,(c+d-step*(rows-1))/2]
  const point=(x,z)=>[origin[0]+step*x,origin[1]+step*z]
  const index=p=>Math.round((p[0]-origin[0])/step)+width*Math.round((p[1]-origin[1])/step)
  const cells=Array(width*rows)
  const land=p=>height(...p)>lotFloor&&!river(...p)&&!holes.some(h=>inside(p,h))
  const dry=p=>inside(p,poly)&&land(p)
  const open=p=>dry(p)&&margin(p,poly)>.045&&ring(p,.043,8).every(land)
  const edge=(span<.72 ? .048 : .057)+step*.73
  for(let z=2;z<rows-2;z++)for(let x=2;x<width-2;x++){
    const p=point(x,z)
    if(!dry(p)||margin(p,poly)<edge||holes.some(h=>inside(p,h,edge)))continue
    const h=height(...p)
    const biome=w.cells?.[key(...hex(...p))]
    if(biome===6||(!valley&&(h>1.82||[3,15,16].includes(biome))))continue
    const probes=ring(p,edge,8)
    if(probes.some(q=>!land(q)))continue
    const grade=Math.max(...probes.map(q=>Math.abs(height(...q)-h)))/edge
    if(grade>.46)continue
    const i=x+z*width
    cells[i]={i,x,z,p,h,grade,cost:Infinity,gap:Infinity,road:net.nearest(p,step*.82)}
  }
  const groups=[]
  const neighbor=(v,[x,z])=>cells[v.i+x+z*width]
  for(const cell of cells){
    if(!cell||cell.group)continue
    const group=[cell],queue=[]
    cell.group=group
    for(const v of group){
      for(const dir of sides){
        const u=neighbor(v,dir)
        if(!u){if(!v.depth){v.depth=1;queue.push(v)};continue}
        if(!u.group){u.group=group;group.push(u)}
      }
    }
    for(const v of queue)for(const dir of directions){
      const u=neighbor(v,dir)
      if(u&&u.group===group&&!u.depth){u.depth=v.depth+1;queue.push(u)}
    }
    if(group.length*step*step>.054)groups.push(group)
  }
  groups.sort((a,b)=>b.length-a.length)
  return {cells,groups,point,index,step,width,neighbor,dry,open,poly,height,net}
}

// Walk exposed cell sides in order, then remove the grid stair steps
// without smoothing across a concavity or into the river.
function ramparts(group,g){
  const edges=new Map(),stride=g.width+1
  function add(x,z,u,v){
    const k=x+stride*z
    if(!edges.has(k))edges.set(k,[])
    edges.get(k).push(u+stride*v)
  }
  for(const v of group){
    const {x,z}=v
    if(!g.neighbor(v,sides[3]))add(x,z,x+1,z)
    if(!g.neighbor(v,sides[0]))add(x+1,z,x+1,z+1)
    if(!g.neighbor(v,sides[1]))add(x+1,z+1,x,z+1)
    if(!g.neighbor(v,sides[2]))add(x,z+1,x,z)
  }
  const loops=[]
  while(edges.size){
    const first=edges.keys().next().value,loop=[]
    let k=first
    do{
      loop.push(g.point(k%stride-.5,Math.floor(k/stride)-.5))
      const e=edges.get(k)
      if(!e)break
      const next=e.pop()
      if(!e.length)edges.delete(k)
      k=next
    }while(k!==first)
    if(loop.length<4)continue
    const smooth=loop.map((p,i)=>{
      const q=average([loop.at(i-1),p,loop[(i+1)%loop.length]])
      return g.open(q)?q:p
    })
    const out=[]
    // Long straight runs use one wall span. Keep turns along both banks.
    function simplify(a,b){
      const u=smooth[a],v=smooth[b%smooth.length]
      let m=g.step*.53,cut
      for(let i=a+1;i<b;i++){
        const d=distance(smooth[i],closest(smooth[i],u,v))
        if(d>m){m=d;cut=i}
      }
      if(!cut&&b-a>1)for(let i=1;i<b-a;i++){
        if(!g.open(between(u,v,i/(b-a)))){cut=a+i;break}
      }
      if(cut){simplify(a,cut);simplify(cut,b)}
      else out.push(u)
    }
    const mid=Math.floor(smooth.length/2)
    simplify(0,mid);simplify(mid,smooth.length)
    if(out.length>=3)loops.push(out)
  }
  return loops
}

// Terrain-weighted shortest paths from the square. Reuse drawn roads
// as the spine and stop each new branch at the first existing street.
function network(group,g,rank,anchor,roll,inherited){
  const {step,neighbor,open,net}=g
  // Rasterize retained streets into the same shortest-path graph as
  // user roads, so new branches end on the old street centerlines.
  const streets=[]
  for(const district of inherited.districts)for(const line of district.lanes){
    let part=[]
    function finish(){
      if(part.length>1)streets.push(part)
      part=[]
    }
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],steps=Math.ceil(distance(a,b)/.022)
      for(let j=i===1?0:1;j<=steps;j++){
        const p=between(a,b,j/steps),v=g.cells[g.index(p)]
        if(v?.group!==group||!g.dry(p)){finish();continue}
        part.push(p)
        const d=distance(p,v.p)
        if(!v.road||v.road.local&&d<v.road.d)v.road={local:true,road:line,district,p,d}
      }
    }
    finish()
  }
  const oldHub=inherited.plazas.find(s=>g.cells[g.index(s.center)]?.group===group)
  const center=oldHub?.center??average(group.map(v=>v.p))
  let root,score=Infinity
  for(const v of group){
    const s=distance(center,v.p)*(oldHub?4:.45)+distance(anchor,v.p)*.26+.6*v.grade+
      .45/v.depth+(v.road?-.23:0)+roll()*.023
    if(s<score){score=s;root=v}
  }
  const queue=new Queue()
  root.cost=0;queue.push(root,0)
  while(queue.items.length){
    const {value:v,cost}=queue.pop()
    if(v.cost!==cost)continue
    for(const dir of directions){
      const u=neighbor(v,dir)
      if(!u||u.group!==group||u.cost<=cost)continue
      const diagonal=dir[0]&&dir[1]
      if(diagonal&&(!neighbor(v,[dir[0],0])||!neighbor(v,[0,dir[1]])))continue
      const climb=Math.abs(v.h-u.h)
      if(climb>.49*step)continue
      const bend=v.prev&&v.i-v.prev.i!==u.i-v.i ? .19 : 0
      const next=cost+step*(diagonal?1.414:1)*(u.road ? .24 : 1+.8/u.depth+bend)+climb*4.5
      if(next<u.cost){u.cost=next;u.prev=v;queue.push(u,next)}
    }
  }
  const streetNodes=[],rootPoint=root.road?.p??root.p
  const candidates=group.filter(v=>v.prev&&v.depth===1)
  const bins=new Map(),size=.55
  const binKey=p=>Math.floor(p[0]/size)*1024+Math.floor(p[1]/size)
  function mark(v,p){
    if(v.street)return
    const k=binKey(p)
    if(!bins.has(k))bins.set(k,[])
    bins.get(k).push(v)
    v.street=p
    streetNodes.push(v)
    for(const t of candidates){
      const dx=p[0]-t.p[0]
      if(dx*dx<t.gap)t.gap=Math.min(t.gap,dx*dx+(p[1]-t.p[1])**2)
    }
  }
  mark(root,rootPoint)
  function branch(t,exit){
    const path=[]
    let v=t
    while(v&&!v.street){path.push(v);v=v.prev}
    if(!v||!path.length)return
    path.reverse()
    let line=[v.street]
    const points=path.map((n,i)=>{
      const p=n.road?.p??n.p
      if(n.road||i===path.length-1)return p
      const q=average([i?path[i-1].p:v.street,p,path[i+1].p])
      return open(q)?q:p
    })
    if(exit&&!t.road){
      // Continue a main approach just through the ramparts to form a gate.
      const side=sides.find(dir=>!neighbor(t,dir))
      if(side){
        const q=offset(t.p,Math.atan2(side[1],side[0]),step*.82)
        if(g.dry(q)&&margin(q,g.poly)>.022)points.push(q)
      }
    }
    function close(){
      if(line.length>1&&line.some(p=>distance(p,line[0])>.067))streets.push(line)
    }
    for(let i=0;i<points.length;i++){
      const q=points[i],node=path[i],prev=line.at(-1)
      if(distance(prev,q)<.0001){if(node)mark(node,prev);continue}
      const len=distance(prev,q),n=Math.ceil(len/.02)
      if(len>step*2.6||Array.from({length:n},(_,k)=>between(prev,q,(k+1)/n)).some(p=>!g.dry(p)||margin(p,g.poly)<.018))break
      const before=(i?path[i-1]:v).road
      if(node?.road&&before&&before.road===node.road.road){
        close();line=[q]
      }else line.push(q)
      if(node)mark(node,q)
    }
    close()
  }
  const roadNodes=group.filter(v=>v.road&&v.prev).sort((a,b)=>a.cost-b.cost)
  const throughRoad=roadNodes.some(v=>!v.road.local)
  const seen=new Set()
  for(const v of roadNodes){
    const id=v.road.local?v.road.district:v.road.road
    if(!seen.has(id)){branch(v,false);seen.add(id)}
    mark(v,v.road.p)
  }
  // Ordinary street endpoints have access already. Only route spurs
  // into new frontage, not through the occupied center of an old block.
  const area=group.length*step*step
  const limit=Math.min(44,Math.ceil(Math.sqrt(area)*[4,6,8][rank])+1)
  for(let j=0;j<limit;j++){
    let end,priority=0
    const minGap=!throughRoad&&j<2 ? .10 : [.36,.28,.22][rank]
    for(const v of candidates){
      if(v.street||v.gap<minGap**2)continue
      const s=Math.sqrt(v.gap)/(1+v.grade*2)*(.92+roll()*.16)
      if(s>priority){end=v;priority=s}
    }
    if(!end)break
    branch(end,!throughRoad&&j<2+rank)
    end.gap=0
  }
  // Link adjacent branches where a short cross street stays on open
  // ground and does not cut across another street or a road.
  const spacing=[.51,.38,.32][rank]
  const linked=[]
  for(const v of streetNodes.filter((_,i)=>i%3===0)){
    if(!rank||v.road||v.depth<3||distance(v.p,rootPoint)<.23||linked.some(p=>distance(p,v.p)<spacing))continue
    let best
    const k=binKey(v.street),local=[]
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const nodes=bins.get(k+1024*i+j)
      if(nodes)local.push(...nodes)
    }
    for(const u of local){
      if(Math.abs(v.street[0]-u.street[0])>spacing*1.38||Math.abs(v.street[1]-u.street[1])>spacing*1.38)continue
      const d=distance(v.street,u.street)
      if(u.depth<2||d<.18||d>spacing*1.38||best&&d>best.d)continue
      const mid=between(v.street,u.street,.5)
      if(local.some(n=>(n.street[0]-mid[0])**2+(n.street[1]-mid[1])**2<(d*.39)**2))continue
      const count=Math.ceil(d/.026),line=[v.street]
      for(let i=1;i<=count;i++){
        const p=between(v.street,u.street,i/count)
        if(!open(p)||g.cells[g.index(p)]?.group!==group||Math.abs(g.height(...p)-g.height(...line.at(-1)))>.012)break
        line.push(p)
      }
      if(line.length===count+1)best={d,line}
    }
    if(best){streets.push(best.line);linked.push(v.p,best.line.at(-1))}
  }
  return {hub:rootPoint,streets}
}

// Reserve the access lane before subdividing blocks and building walls.
// A pier can cross the edge of the painted region, buildings stay inside.
function quays(site,w,height,river,water,prior,streets,group){
  const fronts=[],index=spatialIndex()
  const offer=p=>{
    if(index.some(p,q=>distance(q,p)<.16))return
    index.insert(p,p,p,.16)
    fronts.push(p)
  }
  for(const line of streets){
    for(let i=line.length-1;i>=0;i--)offer(line[i])
  }
  for(const v of group)if(v.road&&!v.road.local)offer(v.road.p)
  const docks=waterfront(site,w,height,river,water,prior,fronts)
    .filter(d=>!prior.some(p=>p.kind===d.kind&&distance(p.base,d.base)<.85))
  for(const dock of docks){
    const {start,base}=dock
    const n=Math.max(1,Math.ceil(distance(start,base)/.02))
    streets.push(Array.from({length:n+1},(_,i)=>between(start,base,i/n)))
  }
  return docks
}

export function paintedDistrict(site,w,net,height,occupied,river,plan,roll,rank,local,inherited,water,previous){
  const poly=site[5],fortified=site[3],g=survey(poly,height,river,net,w,site[6]?.holes??[],site[6]?.valley)
  const district={index:w.villages.indexOf(site),painted:true,rank,local,arms:[],lots:[],lanes:[],fields:[],tracks:[],ports:[],boundaries:[]}
  const firstGate=plan.gates.length
  const area=g.groups.reduce((s,a)=>s+a.length*g.step*g.step,0)
  for(const group of g.groups){
    const areaHere=group.length*g.step*g.step
    if(areaHere<area*.015&&!inherited.lots.some(l=>g.cells[g.index(l.p)]?.group===group))continue
    const {hub,streets}=network(group,g,rank,site.slice(0,2),roll,inherited)
    if(!streets.length&&!group.some(v=>v.road))continue
    const radius=Math.max(...group.map(v=>distance(v.p,hub)))+.13
    const plaza=Math.min(.09,Math.sqrt(areaHere)*.087,margin(hub,poly)*.7)
    const loops=fortified?ramparts(group,g):[]
    const within=(p,pad=0)=>{
      const v=g.cells[g.index(p)]
      return v?.group===group&&v.depth*g.step>pad+.012&&g.dry(p)
    }
    const build=p=>within(p)&&(!fortified||loops.every(loop=>margin(p,loop)>.051))
    const retained=inherited.lots.filter(l=>within(l.p))
    const target=Math.min(380+Math.min(380,retained.length),Math.ceil(areaHere*[30,51,74][rank]))
    const compact=areaHere<.29
    const zone={within,retained,compact,target,step:compact ? .015 : Math.max(.025,radius/115),
      build:p=>{
        if(!build(p))return false
        const road=net.nearest(p,.19)
        return !road||road.d>road.road.width*.54+.004
      }}
    const docks=quays(site,w,height,river,water,[...previous,...plan.ports,...district.ports],streets,group)
    const block=subdivide({level:site[6]?.level,origin:hub,hub,radius,plaza,rank,style:Math.floor(roll()*4),roll,rotation:roll()*6.28,
      streets,net,height,occupied,dry:g.dry,ports:docks,fortified,zone})
    if(block.lots.length<2)continue
    district.ports.push(...docks)
    district.hub??=hub
    district.lots.push(...block.lots)
    district.lanes.push(...streets)
    plan.plazas.push({center:hub,r:plaza})
    if(fortified)for(const loop of loops){
      // Interior cutouts wind in the opposite direction. No defenses
      // around courtyards or along the boundaries of former quarters.
      if(loop.reduce((sum,p,i)=>sum+p[1]*loop.at(i-1)[0]-p[0]*loop.at(i-1)[1],0)<=0)continue
      district.boundaries.push(loop)
      fortify(loop,streets,net,plan,g.dry,occupied,block.lots)
    }
  }
  if(!district.lots.length)return
  district.gates=plan.gates.slice(firstGate)
  plan.districts.push(district)
  plan.ports.push(...district.ports)
  plan.lots.push(...district.lots)
  plan.lanes.push(...district.lanes)
  plan.boundaries.push(...district.boundaries)
}
