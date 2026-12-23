// Two pigments only. The dark faces of peaks, woodland and shallow water
// get their value from the spacing of the strokes.
import {clamp,rand} from './world.js'
import {line,oval,trace,stroke} from './map-pen.js'
export {lettering} from './map-script.js'

export const inkColors={paper:'#faf4e3',ink:'#000000'}

function ripples(c,x,y,k,ink,seed){
  c.save()
  c.translate(x,y)
  c.scale(k,k)
  for(let j=0;j<3;j++){
    const r=rand(j,seed,33),a=(r-.5)*21,b=j*4.5
    c.beginPath()
    c.moveTo(a-15,b)
    c.bezierCurveTo(a-2,b+1.5,a-5,b-4*r,a+3,b-1)
    c.quadraticCurveTo(a+6,b+.6,a+14-j*2,b-.4)
    stroke(c,ink,.55+r*.6)
  }
  c.restore()
}

export function coast(c,m,{ink,paper}){
  c.fillStyle=paper
  c.fillRect(0,0,m.width,m.height)
  // Short horizontal currents in the open sea. The land mask below
  // removes the parts of a ripple that would cross a headland.
  for(let i=0;i<m.width*m.height/10300;i++){
    const r=j=>rand(i,j,m.seed)
    ripples(c,m.width*r(1),m.height*r(2),.52+.81*r(3),ink,i)
  }
  for(const {x,y,scale,id,s} of m.water){
    const r=j=>rand(s,j,473)
    if(id===18){
      ripples(c,x,y,clamp(scale*.025,.54,2),ink,s)
    }else{
      for(let j=0;j<(id===20?26:9);j++){
        const u=x+(r(j)-.5)*scale*1.5,v=y+(r(j+50)-.5)*scale
        const k=clamp(scale*.02,.6,2.5)
        if(id===20&&j%3===0)line(c,[u-k*4,v,u-2*k,v-3*k,u,v-k,u+1.4*k,v-2*k,u+4*k,v],ink,1.2)
        else oval(c,u,v,k*.88,k*.63,ink)
      }
    }
  }
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  // Nest broad strokes and cut back their centers to leave fine,
  // interrupted echoes on the seaward side of each contour.
  c.setLineDash([48,15,13,28,82,49,6,31])
  stroke(c,ink,33);stroke(c,paper,31.7)
  c.setLineDash([94,12,46,23,16,10])
  stroke(c,ink,22);stroke(c,paper,20.5)
  c.setLineDash([])
  stroke(c,ink,12);stroke(c,paper,10)
  stroke(c,ink,5.4)
  c.fillStyle=paper;c.fill('evenodd')
}

export function lake(c,ring,{paper,ink}){
  c.save()
  c.clip()
  stroke(c,ink,11)
  stroke(c,paper,9)
  stroke(c,ink,3)
  for(let i=0;i<ring.length;i+=12){
    const a=ring[i]
    ripples(c,a.x+17,a.y+15,.48,ink,i)
  }
  c.restore()
}

// Taper a pen stroke from its first point towards the tip.
function nib(c,x,y,u,v,a,b,width,ink){
  const d=Math.hypot(b-y,a-x)||1,dx=(b-y)*width/d,dy=(x-a)*width/d
  c.beginPath();c.moveTo(x-dx*.5,y-dy*.5)
  c.quadraticCurveTo(u-dx,v-dy,a,b)
  c.quadraticCurveTo(u+dx,v+dy,x+dx*.5,y+dy*.5)
  c.fillStyle=ink;c.fill()
}

function crag(c,m,{ink,paper},masks){
  const {s,size,rise,type,snow}=m
  const r=i=>rand(i,s,977)
  const h=rise*(.96+.15*r(1)),w=size*(.64+.25*r(2)),lean=w*(r(3)-.5)*.67
  const volcano=type==='volcano',lip=volcano?.19*w:0
  const pen=clamp(size*.036,1.12,3.9)
  const left=[],right=[],rib=[]
  const base=.1+r(11)*.28
  for(let i=0;i<=14;i++){
    const t=i/14,y=-h*(1-t),x=lean*(1-t)
    const shoulder=w*t**1.39+lip*(1-t)
    const variation=w*Math.sin(t*Math.PI)*.12
    left.push([x-shoulder-variation*r(i+20),y])
    right.push([x+shoulder+variation*r(i+49),y])
    rib.push([x+w*t*t*base+variation*(r(i+72)-.7),y])
  }
  const outline=[...left.slice().reverse(),...right].flat()
  masks.add(c,m,outline)
  line(c,outline,ink,pen*.8,paper)
  const lower=snow?4:1
  // The shadow side is built from fans of variable-length descending
  // ribs. Avoid a solid gray triangle beneath the pen work.
  for(let j=lower;j<=13;j++){
    const [x,y]=rib[j],end=Math.min(j+2+Math.floor(3*r(100+j)),14)
    const [u,v]=right[end]
    const count=Math.ceil(clamp((u-x)/7,2,7))
    for(let i=0;i<count;i++){
      const t=i/count
      const a=x+(right[j][0]-x)*t,b=y+t*h*.04
      const dx=(u-a)*(.53+.43*r(i+142*j)),dy=(v-b)*(.89-.46*t)
      nib(c,a,b,a+dx*.37,b+dy*.35,a+dx,b+dy,pen*(i?.36:.64),ink)
    }
  }
  line(c,rib.slice(0,12).flat(),ink,pen*.67)
  for(const i of [3,6,8,10]){
    const [a,b]=left[i]
    nib(c,a+w*.065,b,a-w*.02,b+h*.18,a-w*(.22+.23*r(i)),b+h*.24,pen*.52,ink)
  }
  if(snow)line(c,[...left[4],lean*.77-w*.065,-h*.77,...rib[5],...right[3]],ink,pen*.53)
  if(volcano){
    oval(c,lean,-h,lip,lip*.25,ink,ink,pen*.6)
    for(let i=0;i<3;i++){
      c.beginPath();c.moveTo(lean+i*3,-h-4)
      c.bezierCurveTo(lean-21,-h-15,lean+30,-h-22,lean+i*9,-h-38)
      stroke(c,ink,pen*.6)
    }
  }
}

function wood(c,m,{ink,paper},masks){
  const {s,size,type}=m
  const r=i=>rand(s,28,i)
  const k=size/20
  c.scale(k*(.83+.45*r(3)),k)
  const w=clamp(1.18/k,.7,1.8)
  const trunk=[-3,0,0,-.6,.5,-10,1.2,0,4,0]
  masks.add(c,m,trunk)
  line(c,trunk,ink,w)
  if(type==='pine'){
    const lean=3*r(9)-1.5
    const crown=[lean,-21,-4,-13,-2,-14,-5,-9,-3,-10,-7,-4,-2,-5,0,-4,6,-5,3,-10,5,-9,2,-15,4,-14,lean,-21]
    masks.add(c,m,crown)
    line(c,crown,ink,w,paper)
    line(c,[lean,-20,0,-9,-2,-6,5,-5,2,-10,4,-10,1,-14,3,-14],null,0,ink)
    return
  }
  // Asymmetric, overlapping scallops and a forked trunk.
  const a=r(7)*3
  const canopy=c=>{
    c.moveTo(-5,-5)
    c.bezierCurveTo(-11,-5,-10,-12,-7,-13)
    c.bezierCurveTo(-8,-17,-4,-19-a,-1,-18)
    c.bezierCurveTo(1,-21-a,7,-18,6,-14)
    c.bezierCurveTo(11,-12,9,-6,6,-6)
    c.quadraticCurveTo(5,-3,1,-5);c.quadraticCurveTo(-1,-3,-5,-5)
  }
  masks.add(c,m,canopy)
  c.beginPath();canopy(c)
  c.fillStyle=paper;c.fill();stroke(c,ink,w)
  line(c,[-4,-11,0,-6,3,-12],ink,w*.81)
  for(let j=0;j<4;j++)line(c,[3+j,-7-j*.88,4+j,-9-j*.87],ink,w*.7)
}

export function landform(c,m,p,masks){
  if(!m.rise&&!['pine','oak','thicket','hill','drifts','ridge','grass'].includes(m.type))return false
  c.save();c.translate(m.x,m.y)
  if(m.rise)crag(c,m,p,masks)
  else if(m.type==='ridge')crag(c,{...m,rise:m.size*.63},p,masks)
  else if(m.type==='hill'||m.type==='drifts'){
    const w=m.size*.63,h=m.size*(m.type==='hill'?.48:.3),x=(rand(7,m.s,19)-.5)*w*.46
    const hill=c=>{
      c.moveTo(-w,0);c.bezierCurveTo(x-w*.24,-h*.53,x-w*.22,-h,x,-h)
      c.bezierCurveTo(x+w*.46,-h,w*.52,-h*.22,w,0)
    }
    masks.add(c,m,hill)
    c.beginPath();hill(c)
    c.fillStyle=p.paper;c.fill()
    stroke(c,p.ink,clamp(w*.09,1.1,2.25))
    if(m.snow)line(c,[x-w*.39,-h*.63,x-w*.14,-h*.51,x,-h*.6,x+w*.23,-h*.46,x+w*.52,-h*.56],p.ink,.86)
    for(let i=m.snow?3:0;i<6;i++){
      const y=h*(i/9-1),a=x+i*w*.068
      nib(c,a,y,a+w*.1,y+h*.12,a+w*.23,y+h*.32,.78,p.ink)
    }
  }else if(m.type==='grass'){
    if(rand(8,m.s,51)>.45){
      const u=m.size*.29
      line(c,[-u,0,-2,0,-u*.65,-u,0,0,u*.65,-u*.8,2,0,u,0],p.ink,.9)
    }
  }else wood(c,m,p,masks)
  c.restore()
  return true
}

export function border(c,{width:w,height:h,north},{ink,paper}){
  c.save()
  c.strokeStyle=ink
  for(const [d,k] of [[11,2.5],[15,1],[21,1.1]]){
    c.lineWidth=k;c.strokeRect(d,d,w-2*d,h-2*d)
  }
  // Looped leaves turned inward from the corners of the rules.
  for(const x of [0,w])for(const y of [0,h]){
    c.save();c.translate(x,y);c.scale(x?-1:1,y?-1:1)
    for(let i=0;i<2;i++){
      c.beginPath();c.moveTo(12,12)
      c.bezierCurveTo(56,48,74,12,90,21)
      c.bezierCurveTo(70,25,44,49,12,12)
      c.fillStyle=ink;c.fill();stroke(c,ink,1)
      c.beginPath();c.moveTo(25,25);c.bezierCurveTo(68,55,37,25,37,40)
      stroke(c,ink,1.6)
      c.transform(0,1,1,0,0,0)
    }
    oval(c,16,16,7,7,paper,ink,1.6);oval(c,16,16,3,3,ink)
    c.restore()
  }
  c.translate(100,h-102);c.rotate(north)
  oval(c,0,0,47,47,paper,ink,1.2)
  oval(c,0,0,42,42,null,ink,1.1)
  for(let i=0;i<32;i++){
    line(c,[0,-43,0,-47],ink,i%4?.85:2.2)
    c.rotate(Math.PI/16)
  }
  for(let i=0;i<8;i++){
    const t=i===0?60:i%2?33:52
    line(c,[-6,-6,0,-t,6,-6,0,0,-6,-6],ink,1.3,paper)
    line(c,[0,-t,6,-6,0,0],null,0,ink)
    c.rotate(Math.PI/4)
  }
  oval(c,0,0,8,8,paper,ink,1.5);oval(c,0,0,4,4,ink)
  c.translate(0,-68);c.rotate(-north)
  c.font='italic bold 20px Georgia,serif';c.textAlign='center';c.textBaseline='middle'
  c.lineWidth=4;c.strokeStyle=paper;c.strokeText('N',0,0);c.fillStyle=ink;c.fillText('N',0,0)
  c.restore()
}
