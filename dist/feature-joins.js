import {featureScale} from './peak-levels.js'
import {anchors} from './segments.js'
import {center,key,mix,noise,clamp} from './world.js'
import {ease} from './climate.js'
import {featureBins} from './coast.js'

// Pairs that share a side, in the same order as the six outer segments.
// Visit each shared side once, regardless of stroke or insertion order.
const directions=[[1,0],[0,1],[-1,1]]
export function featureJoins(w){
  const cells=new Map(),links=[]
  for(const k of Object.keys(w.cells)){
    const f=w.features?.[k],base=w.cells[k]
    if(f?.volcano)continue
    const whole=f?.oasis||base===14?14:f?.relief||([2,3].includes(base)?base:0)
    if(!whole&&!(f?.hills|f?.peaks|f?.pools))continue
    const [q,r]=k.split(',').map(Number),[x,z]=center(q,r)
    const nodes=anchors.map(([u,v],i)=>{
      const bit=1<<i
      const id=f?.pools&bit?14:f?.peaks&bit?3:f?.hills&bit?2:0
      if(id)return {x:x+u,z:z+v,id,small:true,scale:featureScale(f.heights?.[i])}
      if(!i&&whole)return {x,z,id:whole,scale:featureScale(f?.heights?.peak),natural:!f?.relief&&whole!==14}
    })
    const body=whole?nodes[0]:null
    cells.set(k,{q,r,nodes,body})
    for(let i=1;i<=6;i++){
      join(nodes[0],nodes[i])
      join(nodes[i],nodes[i%6+1])
    }
  }
  for(const {q,r,nodes,body} of cells.values()){
    directions.forEach(([a,b],i)=>{
      const neighbor=cells.get(key(q+a,r+b))
      if(neighbor)join(nodes[i+1]||body,neighbor.nodes[i+4]||neighbor.body)
    })
  }
  return featureBins(links,1.5)

  function join(a,b){
    if(!a||!b||a.natural&&b.natural)return
    if((a.id===14)!==(b.id===14))return
    // Mountain ranges already own the ridge between two full peaks.
    if(a.id===3&&b.id===3&&!a.small&&!b.small)return
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz)
    const width=n=>n.small?(n.id===14?.42:.32):.63
    const rise=n=>n.id===3?n.scale*(n.small?.37:.49):(n.small?.14:.23)
    links.push({x:(a.x+b.x)/2,z:(a.z+b.z)/2,u:dx/length,v:dz/length,length,
      start:width(a),end:width(b),low:rise(a),high:rise(b),water:a.id===14})
  }
}

// Bend the shared shoulder or waterline in world space. Taper both ends
// into their own source. Max keeps a three-way junction from piling up.
export function joinSurface(links,x,z,seed,rough){
  let pool=0,rise=0
  for(const link of links){
    const dx=x-link.x,dz=z-link.z
    const t=.5+(dx*link.u+dz*link.v)/link.length
    if(!link.water&&(t<=0||t>=1))continue
    const radius=mix(link.start,link.end,clamp(t))
    const across=dz*link.u-dx*link.v
    if(Math.abs(across)>radius*1.35)continue
    const middle=clamp(4*t*(1-t))
    const bend=noise(x*1.25,z*1.25,seed+851)-.5
    // Leave two broad pools with a narrower, asymmetric passage.
    const width=link.water?mix(radius,.42,middle*(.82+.3*rough)):radius
    const warp=middle*(.47*bend+.18*rough)
    const dist=Math.abs(across/width+warp*(link.water?.5:1))
    if(link.water){
      // Round caps overlap the snapped water vertices even on a diagonal.
      const beyond=Math.max(0,-t,t-1)*link.length/width
      const neck=ease((1-Math.hypot(dist,beyond))*(2.7+rough*.48))
      pool=Math.max(pool,neck)
    }else{
      const shoulder=ease(1-dist)*ease(middle*1.55)
      rise=Math.max(rise,shoulder*mix(link.low,link.high,t)*(1+.26*rough-.21*middle))
    }
  }
  return {pool,rise}
}
