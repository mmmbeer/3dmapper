import {distance,closest,bearing,offset} from './landmarks.js'
import {between,inside} from './parcels.js'
import {rand} from './world.js'

const styles=['hedge','fence','stone']
export const edging={hedge:'#456d29',fence:'#825333',stone:'#8c8876'}

// Split the perimeter by arc length. A gate at a corner trims both
// adjoining runs. Leave part of each field open to the surrounding land.
export function enclose(field,seed,entry,approach){
  const {poly,p}=field
  const value=rand(Math.round(p[0]*271),Math.round(p[1]*271),seed+266)
  const style=styles[Math.floor(value*3)]
  const ring=poly.concat([poly[0]]),arc=[0]
  let nearest=Infinity,at=0
  for(let i=1;i<ring.length;i++){
    const a=ring[i-1],b=ring[i]
    if(entry){
      const foot=closest(entry,a,b),d=distance(entry,foot)
      if(d<nearest){nearest=d;at=arc[i-1]+distance(a,foot)}
    }
    arc.push(arc.at(-1)+distance(a,b))
  }
  const length=arc.at(-1)
  function point(t){
    t=(t+length)%length
    const i=arc.findIndex(s=>s>t)
    return between(ring[i-1],ring[i],(t-arc[i-1])/(arc[i]-arc[i-1]))
  }
  const material=seed=>rand(Math.floor(value*1e6),seed,501)
  if(!entry)at=material(7)*length
  const gap=entry?.047:0
  if(entry){
    const left=point(at-gap),right=point(at+gap),center=point(at)
    field.gate={left,right,center,approach}
  }
  // Keep orchard crowns out of the gates and avoid crowding the
  // tapered end of a field when its rows become very short.
  if(field.orchard){
    const trees=[]
    for(const tree of field.trees){
      if(entry&&distance(entry,tree.p)<.058)continue
      if(trees.some(t=>distance(tree.p,t.p)<.45*(tree.size+t.size)))continue
      if(poly.some((v,i)=>distance(tree.p,closest(tree.p,v,poly[(i+1)%poly.length]))<tree.size*.46))continue
      trees.push(tree)
    }
    field.trees=trees
  }
  const edges=field.edges=[]
  function run(start,end,type){
    if(end-start<.075)return
    const a=at+start,b=at+end,points=[point(a)]
    for(const turn of [0,length])for(let i=0;i<poly.length;i++){
      const t=arc[i]+turn
      if(t>a+.0001&&t<b-.0001)points.push(poly[i])
    }
    points.push(point(b))
    edges.push({type,points})
  }
  if(field.pasture){
    run(gap,length-gap,'fence')
    return
  }
  const reach=length*(.30+.13*material(3))
  run(gap,reach,style)
  run(length-length*(.23+.15*material(4)),length-gap,material(5)<.7?style:'fence')
  if(material(6)<.33)run(.46*length,.59*length,style==='hedge'?'stone':'hedge')
}

// Subdivide long edges on the terrain and keep true turns in the line.
// Dense contour samples alone must not create posts every few inches.
export function fieldDetails(field,height,place){
  let serial=0
  const roll=()=>rand(Math.round(field.p[0]*700),serial++,Math.round(field.p[1]*700))
  function beam(a,b,y,h,w,color,rise=0){
    const ya=height(...a),yb=height(...b)
    place('cube',color,(a[0]+b[0])/2,(ya+yb)/2+y,(a[1]+b[1])/2,w,h,
      distance(a,b)+.001,Math.atan2(b[0]-a[0],b[1]-a[1]),0,yb-ya+rise)
  }
  function post(p,gate=false){
    const h=gate?.043:.032,s=gate?.012:.008,y=height(...p)
    place('cube',gate?0x634020:0x755032,p[0],y+h*.44,p[1],s,h,s)
    if(gate)place('cube',0xf5d092,p[0],y+h*.96,p[1],s+.002,.004,s+.002)
  }
  for(const {type,points} of field.edges??[]){
    const size=type==='hedge'?.034:type==='fence'?.079:.039
    let last=points[0]
    if(type==='fence')post(last)
    for(let i=1;i<points.length;i++){
      const p=points[i]
      if(i<points.length-1&&distance(last,p)<size*.84&&
        Math.cos(bearing(last,p)-bearing(p,points[i+1]))>.88)continue
      const n=Math.max(1,Math.round(distance(last,p)/size))
      const start=last
      for(let j=1;j<=n;j++){
        const end=between(start,p,j/n),q=between(last,end,.5),d=distance(last,end)
        if(type==='hedge'){
          const h=.025+.015*roll()
          place('rock',[0x4b772b,0x688f32,0x7e9e38,0x55832c][Math.floor(roll()*4)],
            q[0],height(...q)+h*.42,q[1],.017+.006*roll(),h*.65,d*.72+.004,
            Math.atan2(end[0]-last[0],end[1]-last[1]))
        }else if(type==='fence'){
          post(end)
          for(const level of [.011,.022])beam(last,end,level,.005,.005,0xc88e53)
        }else{
          beam(last,end,.008,.023,.021,0x847e70)
          beam(last,end,.021,.007+.006*roll(),.023,roll()<.5?0xbab5a0:0xcfc7ad)
        }
        last=end
      }
    }
  }
  if(!field.gate)return
  const {left,right,center}=field.gate
  // Set the timber leaves partway open, with the central wheel track clear.
  for(const hinge of [left,right]){
    post(hinge,true)
    const axis=bearing(hinge,center)
    let end=offset(hinge,axis+1.08,.037)
    if(!inside(end,field.poly))end=offset(hinge,axis-1.08,.037)
    beam(hinge,end,.012,.005,.005,0xf1c689)
    beam(hinge,end,.03,.005,.005,0xf1c689)
    beam(hinge,end,.021,.004,.004,0xcf9151,.018)
    place('cube',0x9e6438,end[0],height(...end)+.021,end[1],.005,.024,.005)
  }
}

// Each shared boundary has one owner. Index short sections, not just
// vertices, because adjacent lots can have unequal sampling and length.
// Keep gate openings clear even when the other field ends mid-fence.
export function mergeEdges(fields,existing=[]){
  const bins=new Map(),unit=.075
  const key=(x,z)=>x*4096+z
  function add(p,record){
    const k=key(Math.floor(p[0]/unit),Math.floor(p[1]/unit))
    if(!bins.has(k))bins.set(k,[])
    bins.get(k).push(record)
  }
  function pieces(points,fn){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],n=Math.ceil(distance(a,b)/.026)
      for(let j=0;j<n;j++)fn(between(a,b,j/n),between(a,b,(j+1)/n))
    }
  }
  function register(field){

    for(const e of field.edges)pieces(e.points,(a,b)=>add(between(a,b,.5),{a,b}))
  }
  function duplicate(a,b,owner){
    const p=between(a,b,.5),x=Math.floor(p[0]/unit),z=Math.floor(p[1]/unit)
    for(let u=x-1;u<=x+1;u++)for(let v=z-1;v<=z+1;v++){
      const nearby=bins.get(key(u,v))
      if(!nearby)continue
      for(const e of nearby){
        if(e.gate){if(e.gate!==owner&&distance(e.p,p)<.069)return true;continue}
        if(distance(p,closest(p,e.a,e.b))<.055&&Math.abs(Math.cos(bearing(a,b)-bearing(e.a,e.b)))>.85)return true
      }
    }
    return false
  }
  for(const field of [...existing,...fields])if(field.gate)add(field.gate.center,{gate:field,p:field.gate.center})
  for(const field of existing)register(field)
  for(const field of fields){
    const edges=[]
    for(const {points,type} of field.edges){
      let run
      pieces(points,(a,b)=>{
        if(duplicate(a,b,field)){run=null;return}
        if(!run){run=[a];edges.push({type,points:run})}
        run.push(b)
      })
    }
    field.edges=edges.filter(e=>e.points.length>2||distance(...e.points)>.016)
    register(field)
  }
}
