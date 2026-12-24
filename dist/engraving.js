import {lineInk,seaLines} from './line-ink.js'
import {drawClouds} from './cloud-ink.js'
import {woodland,hillShape,profile} from './symbol-forms.js'
import {mix,groundCut,outcrop,understory,stoneColors} from './landscape-symbols.js'
import {atlasCoast,water,landscapeWash} from './atlas-ground.js'
import {atlasMark,atlasTown} from './atlas-symbols.js'
import {styles,schemes} from './map-colors.js'
import {drawGrid,drawScale} from './print-scale.js'
import {line,oval,trace,stroke} from './map-pen.js'
import {clipLand,shoreLayout} from './shore-stamps.js'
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

export function watercolorWaves(c,m,{paper,wave:seaInk}){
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
}

function coast(c,m,p){
  const {paper,sea}=p
  c.fillStyle=mix(paper,sea,.78);c.fillRect(0,0,m.width,m.height)
  const seaInk=p.wave
  water(c,m,p)
  watercolorWaves(c,m,p)
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  for(const [color,w] of [[paper+'57',32],[seaInk+'4a',24],[paper+'aa',22],[seaInk+'85',12],[paper+'ee',10],[p.coast,3.4]])stroke(c,color,w)
  c.fillStyle=p.land;c.fill('evenodd')
  c.save()
  c.clip('evenodd')
  landscapeWash(c,m,p)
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
  line(c,outline,null,0,p.picking?p.stone:fill)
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
  if(type==='pine'||type==='oak'||type==='thicket'){
    woodland(c,m,p,masks,mono,tint,pale)
    c.restore();return
  }
  if(type==='hill'||type==='drifts'){
    const fill=m.snow?p.snow:m.ash?stoneColors(m,p,mono).rim:mix(paper,type==='hill'?p.hill:p.sand,.33)
    hillShape(c,m,p,masks,mono,fill)
    c.restore();return
  }
  c.scale(size/20,size/20)
  if(r(3)>.5)c.scale(-1,1)
  const pen=clamp(21/size,.54,1.45)
  const shape=profile(s)
  const draw=(points,fill,w=1,color=ink)=>line(c,shape(points),color,w*pen,fill)
  const body=(points,fill,w,color)=>{
    const outline=shape(points)
    masks.add(c,m,outline)
    line(c,outline,color??ink,(w??1)*pen,fill)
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
      const y=-1.4-r(7)*1.8,crest=4*r(9)-2
      c.beginPath();c.moveTo(-9-3*r(8),0);c.bezierCurveTo(-5+crest,y,2+crest,y,8+3*r(10),y+.6*r(2))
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
      // Vary the number and widths of the ice blocks. The hairlines
      // and fractures share endpoints with the front of the glacier.
      const n=4+Math.floor(3*r(32)),rim=[],toe=[]
      for(let j=0;j<=n;j++){
        const outer=!j||j===n,t=j/n
        const x=-10+20*t+(outer?0:2*r(40+j)-1)
        const y=outer?1+r(52+j):2.2+1.4*Math.sin(Math.PI*t)+2*r(52+j)-.9*(j%2)
        const [a,b]=shape([x,y])
        if(!m.margin)hair(a,b,x*.82+bend,-5-r(j+13)*4,j%2?.48:.3)
        rim.push([x,y])
        toe.push(outer?[x,y]:[x*.91+1.25*r(60+j)-.625,y+1.7+2*r(j+68)])
      }
      if(!m.margin)for(let i=0;i<2+Math.floor(2*r(79));i++){
        const x=-8+i*2+3*r(i+81),y=.6-i*2.8+r(i+87)
        draw([x,y,x+2,y+.6,x+4,y-.3,x+6,y+.3,x+8+r(91+i)*2,y-1,x+6,y+1,x+4,y+.4],mono?paper:p.snow,.4,edge)
      }
      draw([...rim,...toe.slice().reverse()].flat(),mono?paper:mix(p.snow,p.river,.45),.65,edge)
      for(let i=1;i<n;i++)draw([...rim[i],...toe[i]],null,.48,edge)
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
    case 'palms':
      body([-2,0,0,-9,-2,-15,1,-10,0,0],paper)
      body([-9,-10,-7,-15,-1,-14,-5,-19,-1,-17,0,-14,5,-19,3,-15,8,-15,10,-11,4,-13,1,-13,5,-9,0,-12,-3,-9,-2,-13,-6,-12,-9,-10],tint,.8)
      break
    case 'cave':case 'crystals':case 'floating':
    case 'ridge':case 'ice':case 'rock':case 'boulders':case 'mesa':case 'columns':
      outcrop(c,m,p,mono,body,draw)
      break
    case 'deadwood':case 'flowers':case 'fungi':
      understory(c,m,p,mono,body,draw,pen,shape)
      break
    case 'reeds':case 'bog':case 'grass':
      draw([-9,0,-3,-.3,-4-3*r(9),-4-3*r(6),-1,-1,2*r(7)-1,-6-4*r(8),1,-1,4+2*r(10),-4-3*r(5),3,0,8,0],tint,.9,mono?ink:ink+'bd')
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
  const r=i=>rand(m.s,i,3641)
  const facing=r(0)>.5?1:-1
  c.save();c.translate(m.x,m.y);c.scale(k*facing,k)
  const pen=clamp(1.55/k,1,2.1)
  const draw=(points,fill,w=1)=>line(c,points,ink,w*pen,fill)
  oval(c,0,2,large?21:13,5,paper+'e0')
  function house(x,y,height,tower=false){
    const roll=i=>r(37+x*31+y*13+i)
    const h=height*(.87+.26*roll(0)),w=4.5+roll(1)
    const peak=-h-(tower?9:4.5)-3*roll(2),tip=roll(3)*2-1
    c.save();c.translate(x,y)
    draw([-w,1,-w,-h,w,-h,w,1,-w,1],paper)
    if(!tower&&roll(4)>.58)draw([2,-h,2,-h-5,3.7,-h-5,3.7,-h],paper,.76)
    draw([-w-1,-h,tip,peak,w+1,-h,-w-1,-h],road)
    const door=roll(5)*2-1
    draw([door-1,0,door-1,-4,door+1,-4,door+1,0],ink,.7)
    if(h>10)draw([0,-h+2,0,-h+4])
    if(tower){
      const pole=peak-5-roll(6)*2
      draw([tip,peak,tip,pole,tip+6+3*roll(7),pole+2,tip,pole+4],road,.7)
    }
    c.restore()
  }
  if(type==='beacon'){
    const base=6.5+r(1),roof=-26-3*r(2),band=-6-2*r(3)
    draw([-base,2,-4,-16,4,-16,base,2,-base,2],paper)
    draw([-5.7,band,5.7,band,5,band-4,-5,band-4,-5.7,band],road)
    draw([-5,-16,-5,-22,5,-22,5,-16,-5,-16],paper)
    draw([-7,-22,0,roof,7,-22,-7,-22],road)
    for(const d of [-1,1])draw([7*d,-19,15*d,-20])
  }else if(type==='watermill'){
    house(-4,0,10)
    oval(c,6,-3,6,6,ink);oval(c,6,-3,4,4,paper)
    draw([1,-3,11,-3]);draw([6,-8,6,2])
  }else if(large){
    house(Math.floor(r(8)*5)-2,-3,city||castle?17:11,true)
    house(-10-Math.floor(2*r(9)),0,castle?14:8);house(10,1,castle?12:8)
    if(walled||castle||fort){
      draw([-18,-7,-13,-7,-13,-4,-8,-4,-8,-7,-3,-7,-3,-4,3,-4,3,-7,8,-7,8,-4,13,-4,13,-7,18,-7,16,4,-16,4,-18,-7],paper)
      draw([-3,4,-3,0,0,-2,3,0,3,4],ink)
    }else house(0,3,7)
  }else if(type==='Village'){
    house(-5,-Math.floor(3*r(10)),10);house(4+Math.floor(2*r(11)),2,7)
  }else if(type==='camp'){
    const x=3*r(1)-1.5,y=-13-4*r(2)
    draw([-10,0,x,y,11,0,-10,0,x,y,3,0],paper)
  }
  else{
    house(0,0,11)
    if(type==='Windmill'||type==='mill'){
      c.translate(0,-11.5);c.rotate((r(8)-.5)*.65)
      draw([-11,-9.5,11,9.5],null,2);draw([-11,9.5,11,-9.5],null,2)
    }
  }
  c.restore()
}

function routes(c,m,p,mono,masks,probe){
  for(const flow of m.lava){
    c.beginPath();trace(c,flow);stroke(c,p.ink,6);stroke(c,mono?p.paper:p.lava,3)
  }
  for(const ring of m.lakes){
    c.beginPath();trace(c,ring,true)
    if(ring[0]?.pond&&!mono&&!probe)stroke(c,p.paper+'a8',4)
    c.fillStyle=probe?p.lake:mono?p.paper:mix(p.lake,p.paper,.35);c.fill();stroke(c,p.ink,mono?2.4:1.2)
    if(mono)pen.lake(c,ring,p)
  }
  c.save()
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  c.clip('evenodd')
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
    if(probe){paint(p.road,size+2.3);continue}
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
      line(c,[start,0,end,0],probe?p.bridge:p.paper,k)
      for(const y of [-k*.5,k*.5])line(c,[start,y,end,y],p.bridge,1.4)
      for(let i=1;i<end;i+=Math.max(3,d/14))if(i>=start)line(c,[i,-k*.5,i,k*.5],p.bridge,.7)
      c.restore()
    }
  }
}

function border(c,{width:w,height:h,north},p,style){
  const {frame:ink,paper,accent:road}=p
  c.strokeStyle=ink
  for(const [d,l] of [[10,2.8],[15,.9],[18,.6]]){
    c.lineWidth=l;c.strokeRect(d,d,w-2*d,h-2*d)
  }
  if(['illuminated','woodcut','portolan','moonlight','survey','hexcrawl'].includes(style)){
    c.save()
    c.lineCap='butt'
    c.strokeStyle=paper;c.lineWidth=6;c.strokeRect(14,14,w-28,h-28)
    c.strokeStyle=style==='illuminated'?p.sand:ink
    c.setLineDash(style==='illuminated'?[14,4]:style==='moonlight'?[1,5]:[22,22])
    c.strokeRect(14,14,w-28,h-28)
    c.restore()
  }
  if(style==='illuminated'){
    for(const x of [25,w-25])for(const y of [25,h-25]){
      c.save();c.translate(x,y);c.scale(x===25?1:-1,y===25?1:-1)
      for(let j=0;j<2;j++){
        for(let i=0;i<4;i++){
          const u=i*16+12
          line(c,[u,0,u+6,9,u+16,0,u,0],ink,1,i%2?p.sand:p.forest)
        }
        c.transform(0,1,1,0,0,0)
      }
      for(let i=0;i<8;i++){oval(c,0,9,4,7,p.accent,ink,1);c.rotate(Math.PI/4)}
      oval(c,0,0,6,6,p.sand,ink,1.5)
      c.restore()
    }
  }else for(const x of [15,w-15])for(const y of [15,h-15]){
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

const letteringFonts={
  survey:'600 20px sans-serif',hexcrawl:'bold 22px monospace',
  brush:'italic 24px Georgia,serif',portolan:'italic bold 23px Georgia,serif',
  illuminated:'bold 25px Georgia,serif',storybook:'bold 25px Fraunces,serif'
}
function lettering(c,m,p,frame,bar,style){
  c.font=letteringFonts[style]??'600 23px Fraunces,Georgia,serif'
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
  const mono=style==='ink',atlas=!mono&&style!=='watercolor'&&Object.hasOwn(styles,style)
  if(mono)p={ink:p.ink,paper:p.paper,wall:p.paper,roof:p.ink,bridge:p.ink,road:p.ink,river:p.ink,
    forest:p.ink,marsh:p.ink,stone:p.ink,flower:p.ink}
  else p={...pigments,...p}
  const w=width??Math.max(1,Math.round(m.width*2)),h=height??Math.max(1,Math.round(m.height*2))
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const c=canvas.getContext('2d')
  c.save();c.setTransform(w/m.width,0,0,h/m.height,0,0)
  c.lineJoin=c.lineCap='round'
  if(mono)pen.coast(c,m,p)
  else if(atlas)atlasCoast(c,m,p,style)
  else coast(c,m,p)
  artwork(c,m,p,{labels,frame,style,grid,scale},mono,atlas)
  if(mono||style==='hexcrawl'||style==='survey'||style==='moonlight')c.globalAlpha=.33
  const grainKey=p.paper+p.ink
  if(m.grainKey!==grainKey){
    m.fibre=grain(m.seed,p)
    m.grainKey=grainKey
  }
  c.fillStyle=c.createPattern(m.fibre,'repeat')
  c.fillRect(0,0,m.width,m.height)
  c.restore()
}

// The preview and the region picker share draw order, masks and placement.
export function artwork(c,m,p,{labels,frame,style,grid,scale},mono,atlas,probe){
  const layout=shoreLayout(m)
  seaLines(c,m,p,mono,probe)
  drawClouds(c,m,p,mono,probe,frame)
  for(const mark of m.marks)if(mark.type==='iceberg')terrainMark(c,mark,probe?.stamp(mark)??p,mono)
  c.save()
  clipLand(c,m)
  if(!atlas)for(const chain of m.ridges){
    c.beginPath();trace(c,chain);stroke(c,p.ink+'8a',1.6)
  }
  const masks=routeMasks(m)
  // Ground marks share the shoreline clip. Draw cuts over surface texture
  // and below upright objects, without occluding routes across the floor.
  const ground=[],cuts=[],upright=[]
  for(const mark of m.marks){
    if(probe&&!probe.near(mark))continue
    if(mark.type==='crater'||mark.type==='ravine')cuts.push(mark)
    else if(['glacier','snowdrift','seaIce'].includes(mark.type))ground.push(mark)
    else if(mark.type!=='iceberg')upright.push(layout.relief(mark))
  }
  for(const mark of ground)terrainMark(c,mark,probe?.stamp(mark)??p,mono,masks)
  for(const mark of cuts)groundCut(c,mark,probe?.stamp(mark)??p,mono)
  lineInk(c,m.terrainLines,p,mono,probe)
  for(const mark of upright){
    const colors=probe?.stamp(mark)??p
    if(atlas&&atlasMark(c,mark,colors,style,masks))continue
    if(mono&&pen.landform(c,mark,p,masks))continue
    terrainMark(c,mark,colors,mono,masks)
  }
  for(const {shape,orchard} of m.fieldsOnMap){
    c.save();c.beginPath();trace(c,shape,true)
    if(probe){c.fillStyle=orchard?p.orchard:p.field;c.fill();c.restore();continue}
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
  c.restore()
  if(grid)drawGrid(c,m,p,!!probe)
  routes(c,m,p,mono,masks,probe)
  if(m.places.length){
    c.save();clipLand(c,m)
    for(const place of m.places){
      const {x,y,scale}=layout.settlement(place,style)
      c.save();c.translate(x,y);c.scale(scale,scale)
      const local={...place,x:0,y:0}
      if(!atlas||!atlasTown(c,local,p,style))town(c,local,p)
      c.restore()
    }
    c.restore()
  }
  if(frame)(mono?pen.border:border)(c,m,p,style)
  const bar=scale&&drawScale(c,m,probe?{...p,paper:p.frame}:p,frame)
  if(labels)(mono?pen.lettering:lettering)(c,m,p,frame,bar,style)
}
