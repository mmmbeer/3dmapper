import {trace} from './map-pen.js'

// The coastline can contain islands inside bays and inland seas. Raised
// lakes and ponds are separate fills, so overlapping banks must stay wet.
export function clipLand(c,m){
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  c.clip('evenodd')
  for(const ring of m.lakes){
    c.beginPath()
    c.rect(0,0,m.width,m.height)
    trace(c,ring,true)
    c.clip('evenodd')
  }
}

// Sample the projected coast in plate units. These short rows are only
// for finding room for large symbols. The vector clip handles every edge.
function crossings(rings,height,union=false){
  const rows=Array.from({length:Math.ceil(height/2)},()=>[])
  for(const ring of rings){
    const local=union?new Map():null
    let a=ring.at(-1)
    for(const b of ring){
      const end=Math.min(rows.length,Math.ceil(Math.max(a.y,b.y)/2))
      for(let i=Math.max(0,Math.ceil(Math.min(a.y,b.y)/2));i<end;i++){
        if(union&&!local.has(i))local.set(i,[])
        const row=union?local.get(i):rows[i]
        row.push(a.x+(b.x-a.x)*((2*i-a.y)/(b.y-a.y)))
      }
      a=b
    }
    // Preserve each lake's pairs even where the projected banks overlap.
    if(union)for(const [i,values] of local)rows[i].push(...values.sort((a,b)=>a-b))
  }
  if(!union)for(const row of rows)row.sort((a,b)=>a-b)
  return rows
}

export function shoreLayout(m){
  const land=crossings(m.sea,m.height)
  const lakes=m.lakes.length?crossings(m.lakes,m.height,true):null
  // Intersect the allowable center positions along the silhouette. Keep
  // the original anchor in the footprint and never jump a water channel.
  function center(x,top,bottom,radius,peak,shift){
    let left=x-shift,right=x+shift
    const last=Math.min(land.length-1,Math.ceil(bottom/2))
    for(let i=Math.max(0,Math.floor(top/2));i<=last;i++){
      const row=land[i]
      let j=0
      while(j<row.length&&row[j]<x)j++
      if(!(j%2))return
      let lo=row[j-1],hi=row[j]
      if(lakes){
        const banks=lakes[i]
        for(let k=0;k<banks.length;k+=2){
          if(banks[k+1]<x)lo=Math.max(lo,banks[k+1])
          else if(banks[k]>x)hi=Math.min(hi,banks[k])
          else return
        }
      }
      const t=Math.max(0,(2*i-top)/(bottom-top))
      const half=radius*(peak?Math.min(1,.25+.87*Math.sqrt(t)):1)+1
      left=Math.max(left,lo+half)
      right=Math.min(right,hi-half)
      if(left>right)return
    }
    return Math.max(left,Math.min(x,right))
  }
  function fit(mark,radius,above,below,peak){
    const {x,y,anchor}=mark
    const shift=radius*.56
    for(const scale of [1,.85,.7,.55,.4,.28]){
      // Reduce the footprint about the middle of the slopes so a peak
      // with its base offshore can retreat toward its actual summit.
      const base=peak?y-above*(1-scale)*.65:y
      const step=(above+below)*scale*.25
      const tryAt=(cx,v)=>{
        const u=center(cx,v-above*scale-1,v+below*scale+1,radius*scale,peak,shift)
        if(u!==undefined)return {x:u,y:v,scale}
      }
      const near=tryAt(x,base)??tryAt(x,base-step)??tryAt(x,base+step)
      if(near)return near
      // At a tilt an elevated symbol can project out over the sea.
      // Try the same world location on the coastline plane.
      if(anchor?.visible){
        const grounded=tryAt(anchor.x,anchor.y+(peak?step*2:0))??tryAt(anchor.x,anchor.y+step)
        if(grounded)return grounded
      }
    }
    // A very narrow spit may have no room for a whole symbol.
    if(anchor?.visible)return {x:anchor.x,y:anchor.y+(peak?above*.2:0),scale:.4}
    return {x,y,scale:1}
  }
  function relief(mark){
    const {rise,size,type}=mark
    let p
    if(rise)p=fit(mark,size*1.09,rise*1.06,0,true)
    else if(type==='hill'||type==='drifts')p=fit(mark,size*.62,size*.56,0,false)
    else if(['oak','pine','thicket','palms'].includes(type))p=fit(mark,size*.45,size*1.1,0,false)
    else if(['columns','mesa','ridge','ice','boulders','cave','crystals','floating'].includes(type))p=fit(mark,size*.68,size,.08*size,false)
    else return mark
    if(p.scale===1&&p.x===mark.x&&p.y===mark.y)return mark
    const result={...mark,x:p.x,y:p.y,size:size*p.scale}
    if(rise)result.rise=rise*p.scale
    return result
  }
  function settlement(mark,style){
    const {size,type}=mark
    const city=type==='City',large=city||['Fort','Castle','Town'].includes(type)
    if((large||type==='Village')&&style!=='watercolor'&&style!=='ink'){
      const k=Math.max(.7,Math.min(1.72,size/34))*(city?1.12:type==='Village'?.68:1)
      if(['survey','hexcrawl','portolan','moonlight'].includes(style))
        return fit(mark,16*k,16*k,16*k,false)
      return fit(mark,(large?22:11)*k,(large?45:29)*k,6*k,false)
    }
    const k=size/32*(city?1.36:large?1.16:type==='Village'?.9:.54)
    return fit(mark,(large?22:15)*k,(large?43:29)*k,7*k,false)
  }
  return {relief,settlement}
}
