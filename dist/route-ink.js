import {clamp} from './world.js'
import {line} from './map-pen.js'
import {mix} from './landscape-symbols.js'
import {clipLand} from './shore-stamps.js'

export function routes(c,m,p,mono,masks,probe){
  if(m.lava.length){
    c.save();clipLand(c,m)
    const bands=[[p.ink,6],[mono?p.paper:p.lava,3]]
    for(const flow of m.lava)masks.lava(c,flow,bands)
    c.restore()
  }
  c.save()
  clipLand(c,m)
  const bands=probe?[[p.river,1.8]]:mono?[[p.paper,2.4],[p.ink,0],[p.paper,-3.2]]:
    [[p.paper,1.8],[p.river,0],[mix(p.river,p.paper,.56),-2.5]]
  const reaches=m.rivers.flatMap(({a,b,size})=>
    masks.behind(a,b,size/2+1.2).map(part=>({...part,size})))
  for(const [color,extra] of bands){
    for(const {a,b,size,cover} of reaches){
      if(extra<0&&size<(mono?5:4))continue
      const w=extra<0&&!mono?size*.34:size+extra
      c.save();masks.clip(c,cover)
      line(c,[a.x,a.y,b.x,b.y],color,w)
      c.restore()
    }
  }
  c.restore()
  c.save()
  if(m.roads.length&&m.sea.length)clipLand(c,m)
  for(const {points,kind,size} of m.roads){
    if(probe){masks.paint(c,points,[[p.road,size+2.3]]);continue}
    const dash=kind==='stone'?null:kind==='trail'?[1,5]:[size*1.62,size*1.25]
    const bands=[[p.paper,size+2.3],[p.road,mono?size*.79:size,dash]]
    if(kind==='stone')bands.push([p.paper,size*.47])
    masks.paint(c,points,bands)
  }
  c.restore()
  for(const bridge of m.bridges){
    const [a,b]=bridge
    const k=clamp(a.scale*.13,6,23),d=Math.hypot(b.y-a.y,b.x-a.x)
    const distance=p=>Math.hypot(p.x-a.x,p.y-a.y)
    for(const run of masks.runs(bridge.deck??bridge,k*.5+1)){
      c.save();masks.clip(c,run.cover)
      c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x))
      const start=distance(run.points[0]),end=distance(run.points.at(-1))
      line(c,[start,0,end,0],probe?p.bridge:p.paper,k)
      for(const y of [-k*.5,k*.5])line(c,[start,y,end,y],p.bridge,1.4)
      for(let i=1;i<end;i+=Math.max(3,d/14))if(i>=start)line(c,[i,-k*.5,i,k*.5],p.bridge,.7)
      c.restore()
    }
  }
}
