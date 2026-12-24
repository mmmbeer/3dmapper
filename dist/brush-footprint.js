import {segments} from './segments.js'
import {trace} from './map-pen.js'

// A partial erasure of a continuous brush removes a sector of the same
// landform. Keep the original center, rotation and extent for the rest.
export function footprints({levels,main,parts,name},x,z,project){
  const continuous=levels[0]&&['ridge','crater','ravine'].includes(name)
  const groups=[]
  for(let i=0;i<7;i++){
    const level=levels[i+1],pose=parts?.[i]??main
    if(!level)continue
    let group=levels[0]&&groups.find(g=>g.pose===pose&&g.level===level)
    if(!group)groups.push(group={pose,level,indices:[]})
    group.indices.push(i)
  }
  return groups.flatMap(({pose,level,indices})=>{
    if(indices.length===7)return [{pose,level,i:0,whole:true}]
    if(!continuous)return indices.map(i=>({pose,level,i,whole:false}))
    const clip=indices.map(i=>segments[i].map(([u,v])=>project(x+u,z+v)))
    return [{pose,level,i:0,whole:true,clip}]
  })
}

export function clipFootprint(c,clip){
  if(!clip)return
  c.beginPath()
  for(const ring of clip)trace(c,ring,true)
  c.clip()
}

// Intersect each flank with the same convex sectors used for drawing.
// Otherwise an erased part of a ridge could still hide a road or village.
export function maskFlank(c,m,masks,outline){
  if(!m.clip){masks.add(c,m,outline);return}
  for(const ring of m.clip){
    let poly=outline
    const winding=Math.sign(ring.reduce((area,a,i)=>{
      const b=ring[(i+1)%ring.length]
      return area+a.x*b.y-b.x*a.y
    },0))
    for(let i=0;i<ring.length&&poly.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length]
      const side=(x,y)=>winding*((b.x-a.x)*(y+m.y-a.y)-(b.y-a.y)*(x+m.x-a.x))
      const result=[]
      let x=poly.at(-2),y=poly.at(-1),d=side(x,y)
      for(let j=0;j<poly.length;j+=2){
        const u=poly[j],v=poly[j+1],e=side(u,v)
        if((d<0)!==(e<0)){
          const t=d/(d-e)
          result.push(x+t*(u-x),y+t*(v-y))
        }
        if(e>=0)result.push(u,v)
        x=u;y=v;d=e
      }
      poly=result
    }
    if(poly.length>=6)masks.add(c,m,poly)
  }
}
