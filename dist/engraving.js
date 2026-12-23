import {mix,groundCut,outcrop,understory,stoneColors} from './landscape-symbols.js'
import {schemes} from './map-colors.js'
import {drawGrid,drawScale} from './print-scale.js'
import {line,oval,trace,stroke} from './map-pen.js'
import {routeMasks} from './route-masks.js'
import * as pen from './black-ink.js'
import {clamp,rand,noise} from './world.js'

export const pigments=schemes.watercolor.colors

// A small repeating fibre texture over a larger, nonrepeating wash.
function grain(seed,{paper,ink}){
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
  const light=rgb(paper),dark=rgb(ink)
  const tile=document.createElement('canvas')
  tile.width=tile.height=477
  const c=tile.getContext('2d'),img=c.createImageData(477,477)
  for(let i=0;i<img.data.length;i+=4){
    const x=i/4%477,y=Math.floor(i/1908)
    const v=(rand(x,y,seed)-.5)*41+(noise(x/9,y/9,seed)-.5)*18
    img.data.set(v>0?light:dark,i)
    img.data[i+3]=Math.abs(v)
  }
  c.putImageData(img,0,0)
  return tile
}

function coast(c,m,p){
  const {paper,sea}=p
  c.fillStyle=mix(paper,sea,.78);c.fillRect(0,0,m.width,m.height)
  const seaInk=p.wave
  for(const {x,y,scale,id,s} of m.water){
    const color=id===18?p.deep:p.shallows
    const r=scale*1.64
    const g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,color+(id===18?'42':'72'));g.addColorStop(1,color+'00')
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
    if(id!==20)continue
    for(let i=0;i<19;i++){
      const u=x+scale*(rand(i,s,4)-.5)*1.45,v=y+scale*(rand(i,s,5)-.5)*.82
      const k=clamp(scale/50,.6,3)
      oval(c,u,v,2*k,k,paper,p.reef,.95)
      if(i%3===0)line(c,[u-k*5,v+k*4,u+k,v+k*3,u+k*8,v+k*4],p.reef,.8)
    }
  }
  for(let i=0;i<m.width*m.height/2550;i++){
    const r=n=>rand(i,n,m.seed)
    const x=m.width*r(0),y=m.height*r(1)
    const w=10+22*r(3)
    c.save();c.translate(x,y);c.scale(w/20,.64+r(4)*.7)
    const color=r(5)>.47?seaInk+'95':paper+'e1'
    line(c,[-12,0,-7,-.4,-4,-2,0,.2,4,-2.3,7,-.5,12,0],color,.87)
    if(r(2)>.53)line(c,[-4,3.5,0,2.6,5,3],color,.7)
    c.restore()
  }
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  for(const [color,w] of [[paper+'57',32],[seaInk+'4a',24],[paper+'aa',22],[seaInk+'85',12],[paper+'ee',10],[p.coast,3.4]])stroke(c,color,w)
  c.fillStyle=p.land;c.fill('evenodd')
  c.save()
  c.clip('evenodd')
  for(const {x,y,r,shade} of m.wash){
    const g=c.createRadialGradient(x,y,0,x,y,r)
    const pigment=shade==='glacier'?mix(p.snow,p.river,.35):shade==='ash'?mix(p.stone,p.lava,.12):p[shade]
    g.addColorStop(0,pigment+(['snow','glacier'].includes(shade)?'cd':shade==='ash'?'68':shade==='forest'?'72':shade==='stone'?'27':'43'))
    g.addColorStop(1,pigment+'00')
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
  }
  c.restore()
}

function mountain(c,m,p,masks){
  const {size,rise,s,type,snow}=m,{ink,paper}=p
  const vent=type==='volcano'
  const r=i=>rand(s,i,305)
  const w=size*(.7+r(1)*.38),h=rise,lw=clamp(size*.028,1.08,3.1)
  const x=w*(r(3)-.5)*.51,lip=vent?w*.19:0
  const left=[],right=[]
  for(let i=0;i<=12;i++){
    const t=i/12,bend=Math.sin(t*Math.PI)
    const spread=(w-lip)*t**1.18+lip
    const sx=x*(1-t)+bend*w*(r(i+12)-.5)*.075
    const y=h*(t-1)
    left.push(sx-spread*(.88+r(4)*.14)-bend*r(i+43)*.13*w,y)
    right.push([sx+spread+bend*r(i+29)*w*.125,y])
  }
  const mid=[x,-h,x+.04*w,-.83*h,x-.06*w,-.74*h,x+.09*w,-.5*h,x+.05*w,-.44*h,x+w*.36,-.19*h,w*.44,-.16*h,w*.68,0]
  const side=right.slice().reverse().flat()
  const fill=c.createLinearGradient(0,-h,0,0)
  fill.addColorStop(0,snow?p.snow:mix(paper,p.stone,.15))
  fill.addColorStop(.7,snow?mix(p.snow,paper,.42):paper)
  fill.addColorStop(1,paper+'00')
  const outline=[...left,...side]
  masks.add(c,m,outline)
  line(c,outline,null,0,fill)
  line(c,[...mid,...side],null,0,(snow?mix(p.snow,p.stone,.3):mix(paper,p.stone,.48))+'ce')
  line(c,left,ink,lw);line(c,side,ink,lw*1.25)
  line(c,mid,ink,lw*.73)
  // Broken ribs and parallel hatching climb the shaded slope.
  for(let j=1;j<12;j++){
    const [u,v]=right[j],len=(u-x)*(.39+.39*r(j+73))
    line(c,[u,v,u-.35*len,v-len*.32,u-len,v-len*.49],ink+'ce',lw*.55)
    if(j>4)line(c,[u-len*.15,v+h*.04,u-len*.67,v-len*.23+h*.04],ink+'ad',lw*.4)
  }
  for(const j of [3,5,7,9]){
    const u=left[2*j],v=left[2*j+1],a=w*(.04+.095*r(j+61))
    line(c,[u+a,v-h*.045,u+a*.4,v+h*.08,u+a*.77,v+h*.075,u-a*.6,v+h*.18],ink+'b9',lw*.63)
  }
  if(vent){
    oval(c,x,-h,lip,lw*2,p.lava,ink,lw)
    line(c,[x,-h-4,x+5,-h-9,x-2,-h-17,x,-h-23,x+9,-h-28],ink+'ab',lw*1.2)
  }else if(snow)line(c,[...left.slice(6,8),x-w*.09,-h*.82,x,-h*.67,x+w*.09,-h*.81,...right[3]],ink+'c5',lw*.58)
}

function terrainMark(c,m,p,mono,masks){
  c.save();c.translate(m.x,m.y)
  if(m.rise){mountain(c,m,p,masks);c.restore();return}
  const {size,type,s}=m,{ink,paper}=p
  const forest=type==='grass'?p.grass:type==='bog'||type==='reeds'?p.marsh:p.forest
  const r=i=>rand(i,s,1703)
  const tint=mono?paper:mix(forest,m.snow?p.snow:paper,m.snow?.68:.08+.41*r(1)),pale=mono?ink:mix(forest,paper,.6)
  c.scale(size/20,size/20)
  if(r(3)>.5)c.scale(-1,1)
  const pen=clamp(21/size,.54,1.45)
  const draw=(points,fill,w=1,color=ink)=>line(c,points,color,w*pen,fill)
  const body=(points,fill,w,color)=>{
    masks.add(c,m,points)
    draw(points,fill,w,color)
  }
  switch(type){
    case 'seaIce':{
      const edge=mono?ink:mix(p.river,ink,.31)
      c.rotate((r(8)-.5)*1.65)
      const x=6*r(2)-3,y=6*r(6)-3
      draw([-10,y+2,-5,y-1,x,0,4,-1-r(9)*4,10,-2],null,.59,edge)
      if(r(4)>.18)draw([x,0,x+1,3,3+5*r(10),5],null,.45,edge)
      if(r(5)>.46)draw([-8,4,-5,3,-3,3],null,.44,edge)
      break
    }
    case 'snowdrift':{
      const y=-1.4-r(7)*1.8
      c.beginPath();c.moveTo(-11,0);c.bezierCurveTo(-6,y,1,y,9,y+.9)
      c.fillStyle=mono?paper:p.snow;c.fill();stroke(c,mono?ink:ink+'9c',pen*.69)
      draw([0,1,4,.4,12,.7],null,.47)
      break
    }
    case 'glacier':{
      // Fine flow lines fan out toward the fractured toe of the ice.
      const edge=mono?ink:mix(p.river,ink,.46)
      const bend=3+4*r(5)
      const hair=(x,y,u,v,w)=>{c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x-1,y-5,u,v);stroke(c,edge,pen*w)}
      if(m.fissures){
        for(const sign of [-1,1]){
          const x=sign*(11+2*r(sign)),y=3*r(sign+6)
          draw([x,y+3,x-sign,y+1,x+sign,y-1,x,y-4],null,.54,edge)
          draw([x-sign,y+1,x-3*sign,y+1.5],null,.38,edge)
        }
        break
      }
      if(!m.margin)for(let j=0;j<6;j++){
        const x=-9+3.2*j+r(j),y=2.8+1.6*r(j+7)
        hair(x,y,x*.82+bend,-5-r(j+13)*4,j%2?.48:.3)
      }
      if(!m.margin)for(let i=0;i<3;i++){
        const x=-7+i*3,y=1-i*3
        draw([x,y,x+2,y+.6,x+4,y-.3,x+6,y+.3,x+10-i,y-1,x+6,y+1,x+4,y+.4],mono?paper:p.snow,.4,edge)
      }
      draw([-10,2,-6,4,-3,3,1,5,3,3,7,3,10,1,8,5,4,6,1,8,-4,6,-8,6,-10,2],mono?paper:mix(p.snow,p.river,.45),.65,edge)
      draw([-6,4,-5,5,-4,6,-3,3,1,5,1,8,3,3,7,3,8,5],null,.48,edge)
      break
    }
    case 'iceberg':{
      const top=[null,[-11,-8,-3,-11,10,-9],[-6,-9,-3,-7,2,-18,6,-12],
        [-8,-8,-3,-12,4,-11,9,-6],[-10,-4,1,-6,10,-4]][m.shape]
      const face=[null,[-11,-8,2,-5,10,-9],[2,-18,1,-9,4,-5,6,-12],
        [4,-11,2,-6,9,-6],[-10,-4,2,-2,10,-4]][m.shape]
      draw([-11,0,...top,11,0,3,2,-5,1,-11,0],mono?paper:p.snow,.95)
      draw([...face,11,0,3,2],mono?paper:mix(p.snow,p.river,.47),.65)
      if(size>12)for(let j=0;j<3;j++)draw([4+j*2,-1,4.5+j*2,-2-r(j)*2],null,.56)
      draw([-15,0,-10,1,-4,2],null,.63,mono?ink:p.wave)
      draw([0,4,7,3,14,1],null,.7,mono?ink:p.wave)
      break
    }
    case 'oak':case 'thicket':{
      const a=1.8*r(6)
      body([-6,0,-1,-1,-1,-9,1,-8,1,0,4,0],paper)
      const canopy=c=>{
        c.moveTo(-6,-6);c.bezierCurveTo(-11,-8,-8,-14,-6,-14)
        c.bezierCurveTo(-7,-18,-2,-20-a,1,-18-a)
        c.bezierCurveTo(5,-21,8,-16,7,-13)
        c.bezierCurveTo(12,-10,8,-4,4,-5)
        c.quadraticCurveTo(1,-3,-2,-5);c.quadraticCurveTo(-5,-4,-6,-6)
      }
      masks.add(c,m,canopy)
      c.beginPath();canopy(c)
      c.fillStyle=tint;c.fill();stroke(c,ink,pen)
      draw([-6,-11,-5,-14,-2,-16],null,1.5,pale)
      draw([1,-7,3,-9,4,-8,6,-11],null,.75)
      break
    }
    case 'pine':
      body([-4,0,0,-1,0,-10,1,0,4,0],paper)
      body([0,-21,-4,-13,-2,-14,-6,-8,-3,-9,-7,-4,-1,-5,0,-4,7,-4,3,-10,5,-9,2,-14,4,-13,0,-21],tint)
      draw([0,-18,0,-13,2,-11,0,-12,0,-9,4,-6],null,.76)
      break
    case 'palms':
      body([-2,0,0,-9,-2,-15,1,-10,0,0],paper)
      body([-9,-10,-7,-15,-1,-14,-5,-19,-1,-17,0,-14,5,-19,3,-15,8,-15,10,-11,4,-13,1,-13,5,-9,0,-12,-3,-9,-2,-13,-6,-12,-9,-10],tint,.8)
      break
    case 'hill':case 'drifts':{
      const hill=c=>{
        c.moveTo(-13,0);c.bezierCurveTo(-5,-1,-5,-10,2,-9);c.quadraticCurveTo(7,-9,13,-1)
      }
      masks.add(c,m,hill)
      c.beginPath();hill(c)
      c.fillStyle=m.snow?p.snow:m.ash?stoneColors(m,p,mono).rim:mix(paper,type==='hill'?p.hill:p.sand,.33);c.fill();stroke(c,ink,pen)
      for(let j=0;j<5;j++)draw([j*1.7,-7+j*.75,j*1.9+2,-4+j*.58],null,.56)
      break
    }
    case 'ridge':case 'ice':case 'rock':case 'boulders':case 'mesa':case 'columns':
      outcrop(c,m,p,mono,body,draw)
      break
    case 'deadwood':case 'flowers':case 'fungi':
      understory(c,m,p,mono,body,draw,pen)
      break
    case 'reeds':case 'bog':case 'grass':
      draw([-9,0,-3,-.3,-6,-5,-1,-1,0,-8,1,-1,5,-6,3,0,8,0],tint,.9,mono?ink:ink+'bd')
      if(type!=='grass')draw([-6,3,3,3,9,2],null,1,p.marsh)
      if(type==='bog')draw([-4,5,0,6,6,5],null,.72,p.marsh)
  }
  c.restore()
}

function town(c,m,p){
  const {wall:paper,ink,roof:road}=p,{type,size,walled}=m
  const city=type==='City',castle=type==='Castle',fort=type==='Fort'
  const large=city||castle||fort||type==='Town'
  const k=size/32*(city?1.36:large?1.16:type==='Village'?.9:.54)
  c.save();c.translate(m.x,m.y);c.scale(k,k)
  const pen=clamp(1.55/k,1,2.1)
  const draw=(points,fill,w=1)=>line(c,points,ink,w*pen,fill)
  oval(c,0,2,large?21:13,5,paper+'e0')
  function house(x,y,h,tower=false){
    c.save();c.translate(x,y)
    draw([-5,1,-5,-h,5,-h,5,1,-5,1],paper)
    draw([-6,-h,0,-h-(tower?11:6),6,-h,-6,-h],road)
    draw([-1,0,-1,-4,1,-4,1,0],ink,.7)
    if(h>10)draw([0,-h+3,0,-h+6])
    if(tower)draw([0,-h-11,0,-h-17,8,-h-15,0,-h-13],road,.7)
    c.restore()
  }
  if(type==='beacon'){
    draw([-7,2,-4,-16,4,-16,7,2,-7,2],paper)
    draw([-6,-7,6,-7,5,-11,-5,-11,-6,-7],road)
    draw([-5,-16,-5,-22,5,-22,5,-16,-5,-16],paper)
    draw([-7,-22,0,-28,7,-22,-7,-22],road)
    for(const d of [-1,1])draw([7*d,-19,15*d,-20])
  }else if(type==='watermill'){
    house(-4,0,10)
    oval(c,6,-3,6,6,ink);oval(c,6,-3,4,4,paper)
    draw([1,-3,11,-3]);draw([6,-8,6,2])
  }else if(large){
    house(0,-3,city||castle?17:11,true)
    house(-11,0,castle?14:8);house(10,1,castle?12:8)
    if(walled||castle||fort){
      draw([-18,-7,-13,-7,-13,-4,-8,-4,-8,-7,-3,-7,-3,-4,3,-4,3,-7,8,-7,8,-4,13,-4,13,-7,18,-7,16,4,-16,4,-18,-7],paper)
      draw([-3,4,-3,0,0,-2,3,0,3,4],ink)
    }else house(0,3,7)
  }else if(type==='Village'){
    house(-5,0,10);house(5,2,7)
  }else if(type==='camp')draw([-10,0,0,-15,11,0,-10,0,0,-15,3,0],paper)
  else{
    house(0,0,11)
    if(type==='Windmill'||type==='mill'){
      draw([-11,-21,11,-2],null,2);draw([-11,-2,11,-21],null,2)
    }
  }
  c.restore()
}

function routes(c,m,p,mono,masks){
  for(const flow of m.lava){
    c.beginPath();trace(c,flow);stroke(c,p.ink,6);stroke(c,mono?p.paper:p.lava,3)
  }
  for(const ring of m.lakes){
    c.beginPath();trace(c,ring,true)
    if(ring[0]?.pond&&!mono)stroke(c,p.paper+'a8',4)
    c.fillStyle=mono?p.paper:mix(p.lake,p.paper,.35);c.fill();stroke(c,p.ink,mono?2.4:1.2)
    if(mono)pen.lake(c,ring,p)
  }
  c.save()
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  c.clip('evenodd')
  const bands=mono?[[p.paper,2.4],[p.ink,0],[p.paper,-3.2]]:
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
  for(const {points,kind,size} of m.roads){
    const runs=masks.road(points,size/2+1.15)
    const dash=kind==='trail'?[1,5]:[size*1.62,size*1.25]
    function paint(color,w,dashed=false){
      for(const run of runs){
        c.save();masks.clip(c,run.cover)
        c.beginPath();trace(c,run.points)
        if(dashed){
          c.setLineDash(dash)
          c.lineDashOffset=run.distance
        }
        stroke(c,color,w)
        c.restore()
      }
    }
    paint(p.paper,size+2.3)
    paint(p.road,mono?size*.79:size,kind!=='stone')
    if(kind==='stone')paint(p.paper,size*.47)
  }
  for(const [a,b] of m.bridges){
    if(!a.visible||!b.visible)continue
    const k=clamp(a.scale*.13,6,23),d=Math.hypot(b.y-a.y,b.x-a.x)
    for(const part of masks.behind(a,b,k*.5+1)){
      c.save();masks.clip(c,part.cover)
      c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x))
      const start=Math.hypot(part.a.x-a.x,part.a.y-a.y),end=Math.hypot(part.b.x-a.x,part.b.y-a.y)
      line(c,[start,0,end,0],p.paper,k)
      for(const y of [-k*.5,k*.5])line(c,[start,y,end,y],p.bridge,1.4)
      for(let i=1;i<end;i+=Math.max(3,d/14))if(i>=start)line(c,[i,-k*.5,i,k*.5],p.bridge,.7)
      c.restore()
    }
  }
}

function border(c,{width:w,height:h,north},p){
  const {frame:ink,paper,accent:road}=p
  c.strokeStyle=ink
  for(const [d,l] of [[10,2.8],[15,.9],[18,.6]]){
    c.lineWidth=l;c.strokeRect(d,d,w-2*d,h-2*d)
  }
  for(const x of [15,w-15])for(const y of [15,h-15]){
    line(c,[x-10,y,x,y-10,x+10,y,x,y+10,x-10,y],ink,1.4,paper)
    oval(c,x,y,3,3,ink)
  }
  c.save();c.translate(87,h-90);c.rotate(north)
  oval(c,0,0,42,42,paper+'cc',ink,1.2)
  oval(c,0,0,36,36,null,ink,.75)
  for(let i=0;i<32;i++){
    line(c,[0,-37,0,-41],ink,i%4?.75:2)
    c.rotate(Math.PI/16)
  }
  for(let i=0;i<8;i++){
    const t=i%2?32:49
    line(c,[-7,-6,0,-t,7,-6,0,0,-7,-6],ink,1,paper)
    line(c,[0,0,0,-t,7,-6,0,0],null,0,i?ink:road)
    c.rotate(Math.PI/4)
  }
  oval(c,0,0,6,6,paper,ink,1.6);oval(c,0,0,3,3,road)
  c.translate(0,-59);c.rotate(-north)
  c.font='600 18px Fraunces,serif';c.textAlign='center';c.textBaseline='middle'
  c.lineWidth=4;c.strokeStyle=paper;c.strokeText('N',0,0);c.fillStyle=ink;c.fillText('N',0,0)
  c.restore()
}

function lettering(c,m,p,frame,bar){
  c.font='600 23px Fraunces,Georgia,serif'
  c.textAlign='center';c.textBaseline='middle'
  c.lineWidth=6;c.strokeStyle=p.paper;c.fillStyle=p.label
  const used=[],pad=frame?24:5
  for(const {x,y,text} of m.labels){
    const w=Math.min(c.measureText(text).width,m.width-2*pad,430)
    const u=clamp(x,w/2+pad,m.width-w/2-pad)
    let v
    const nearBar=bar&&u+w/2>bar.left-6&&u-w/2<bar.right+6
    const maxY=nearBar?bar.top-20:m.height-pad-14
    for(const dy of [0,-28,28,-56,56]){
      v=clamp(y+dy,pad+14,maxY)
      if(!used.some(b=>Math.abs(b.y-v)<27&&Math.abs(b.x-u)<(b.w+w)*.5+9))break
    }
    used.push({x:u,y:v,w})
    c.strokeText(text,u,v,w);c.fillText(text,u,v,w)
  }
}

// Render the same logical plate at preview or download resolution.
export function illustrate(canvas,m,p,{labels=true,frame=true,style='watercolor',grid=false,scale=false,width,height}={}){
  const mono=style==='ink'
  if(mono)p={ink:p.ink,paper:p.paper,wall:p.paper,roof:p.ink,bridge:p.ink,road:p.ink,river:p.ink,
    forest:p.ink,marsh:p.ink,stone:p.ink,flower:p.ink}
  else p={...pigments,...p}
  const w=width??Math.max(1,Math.round(m.width*2)),h=height??Math.max(1,Math.round(m.height*2))
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const c=canvas.getContext('2d')
  c.save();c.setTransform(w/m.width,0,0,h/m.height,0,0)
  c.lineJoin=c.lineCap='round'
  if(mono)pen.coast(c,m,p)
  else coast(c,m,p)
  for(const chain of m.ridges){
    c.beginPath();trace(c,chain);stroke(c,p.ink+'8a',1.6)
  }
  const masks=routeMasks(m)
  // Ground marks share the shoreline clip. Draw cuts over surface texture
  // and below upright objects, without occluding routes across the floor.
  const ground=[],cuts=[],upright=[]
  for(const mark of m.marks){
    if(mark.type==='crater'||mark.type==='ravine')cuts.push(mark)
    else if(['glacier','snowdrift','seaIce'].includes(mark.type))ground.push(mark)
    else upright.push(mark)
  }
  if(ground.length||cuts.length){
    c.save();c.beginPath()
    for(const ring of m.sea)trace(c,ring,true)
    c.clip('evenodd')
    for(const mark of ground)terrainMark(c,mark,p,mono,masks)
    for(const mark of cuts)groundCut(c,mark,p,mono)
    c.restore()
  }
  for(const mark of upright){
    if(mono&&pen.landform(c,mark,p,masks))continue
    terrainMark(c,mark,p,mono,masks)
  }
  for(const {shape,orchard} of m.fieldsOnMap){
    c.save();c.beginPath();trace(c,shape,true)
    c.fillStyle=mono?p.paper:mix(p.paper,orchard?p.orchard:p.field,.51);c.fill();stroke(c,p.ink+'a0',.8)
    c.clip()
    const xs=shape.map(a=>a.x),ys=shape.map(a=>a.y)
    const y=Math.min(...ys),d=Math.max(...ys)-y
    const start=Math.min(...xs)-d,end=Math.max(...xs)
    if(orchard)c.setLineDash([1,4])
    for(let x=start;x<end;x+=Math.max(5,(end-start)/60))
      line(c,[x,y,x+d,y+d],p.ink+'88',orchard?2:.65)
    c.restore()
  }
  if(grid)drawGrid(c,m,p,frame)
  routes(c,m,p,mono,masks)
  for(const place of m.places)town(c,place,p)
  if(frame)(mono?pen.border:border)(c,m,p)
  const bar=scale&&drawScale(c,m,p,frame)
  if(labels)(mono?pen.lettering:lettering)(c,m,p,frame,bar)
  if(mono)c.globalAlpha=.33
  const grainKey=p.paper+p.ink
  if(m.grainKey!==grainKey){
    m.fibre=grain(m.seed,p)
    m.grainKey=grainKey
  }
  c.fillStyle=c.createPattern(m.fibre,'repeat')
  c.fillRect(0,0,m.width,m.height)
  c.restore()
}
