import {line,oval,stroke} from './map-pen.js'
import {mix} from './landscape-symbols.js'
import {rand,clamp} from './world.js'

function summit(c,m,p,style,masks){
  const {size,rise,s,snow,type}=m,vent=type==='volcano'
  const r=i=>rand(s,i,136)
  if(style==='survey'&&!vent){
    const k=clamp(size*.09,2.4,6)
    const outline=[-k,-rise+k,k,-rise+k,0,-rise-k,-k,-rise+k]
    masks.add(c,m,outline)
    line(c,outline,p.stone,1.4,p.paper)
    oval(c,0,-rise+k*.26,k*.29,k*.29,p.ink)
    return
  }
  const w=size*(.73+.27*r(3)),h=rise,lip=vent?3:0
  const pen=clamp(32/w,.55,1.8)
  c.scale(w/20,h/24)
  const cap=vent?p.lava:snow?p.snow:p.paper
  const tip=r(1)*6-3
  const crag=style==='brush',rounded=style==='storybook'||style==='portolan'
  const left=[-20,0],right=[20,0]
  for(let i=1;i<=12;i++){
    const t=i/12,v=Math.sin(t*Math.PI)
    const radius=lip+(20-lip)*(rounded?Math.sqrt(1-t):crag?(1-t)**.8:1-t)
    const mid=tip*t+v*(r(i+6)-.5)*(crag?6:rounded?.6:3)
    left.push(mid-radius,-2*i)
    right.push(mid+radius,-2*i)
  }
  const ridge=[tip,-24,tip+1,-19,tip-.7,-16,tip+4,-8,tip+3,-7,8,0]
  // Meet the foothills with a broken edge. The same contour closes the
  // face, its shadow and its occlusion mask.
  const foot=[-14,-.45-r(43),-8,-.33,1,-1.5*r(44),8,0,12,-.6-r(45),16,-.35]
  const slope=[...right]
  for(let i=left.length-2;i>=0;i-=2)slope.push(left[i],left[i+1])
  masks.add(c,m,[...slope,...foot],vent?{x:m.x+tip*w/20,y:m.y-h}:null)
  const block=style==='woodcut',gold=style==='illuminated',night=style==='moonlight'
  const face=mix(p.land,p.stone,night?.18:gold?.36:.26)
  c.save()
  line(c,[...slope,...foot]);c.clip()
  if(crag){
    const g=c.createLinearGradient(0,-24,0,0)
    g.addColorStop(0,snow?p.snow:p.stone);g.addColorStop(.37,p.stone+'d8');g.addColorStop(1,p.paper+'24')
    line(c,slope,null,0,p.picking?p.stone:g)
    for(let i=2;i<12;i++){
      const x=right[2*i],y=-2*i
      line(c,[x,y,x-1-r(i)*3,y+3,x+3,y+4+r(7+i)*8],null,0,p.ink+'49')
    }
    line(c,[-23,-3,0,-5,22,-4,1,-2],null,0,p.paper+'87')
    line(c,[-14,-1,6,-2.3,27,-1.5,9,0],null,0,p.paper+'b6')
  }else{
    line(c,slope,null,0,block?p.paper:face)
    line(c,[...right,...ridge],null,0,block?p.ink:night?p.paper:mix(p.stone,p.ink,gold?.35:.14))
    if(gold)line(c,[...left,tip-2,-16,-8,-4,-17,0],null,0,p.sand)
    if(block||night||style==='portolan'){
      for(let i=2;i<11;i++){
        const x=right[2*i],y=-2*i
        line(c,[x-1,y,x-(12-i)*(.42+.31*r(i)),y+1.8],block?p.paper:night?p.wave:p.ink,.47*pen)
        if(block)line(c,[left[i*2]+1,y,left[i*2]+.43*(12-i),y+2.6],p.ink,.56*pen)
      }
    }
    if(snow||rounded||gold){
      line(c,[...left.slice(16),right[24],-24,right[16],-16,tip+3,-18,tip,-14,tip-3,-17,left[16],-16],p.ink,.55*pen,snow?p.snow:p.paper)
    }
    if(night)line(c,ridge,p.ink,.62*pen)
  }
  c.restore()
  if(!crag)line(c,slope,p.ink,pen*(block?1.5:rounded?1.32:.93))
  if(gold)line(c,[-20,0,...foot,20,0],p.ink,.84*pen)
  if(vent){
    oval(c,tip,-24,lip,1.4,cap,p.ink,pen)
    line(c,[tip,-26,tip+3,-29,tip-1,-31,tip+2,-35],p.ink,pen*1.3)
  }
}

function grove(c,m,p,style,masks){
  const {size,s,type}=m,pine=type==='pine'
  const r=i=>rand(i,s,42)
  const k=size/20,pen=clamp(1.12/k,.65,2)
  c.scale(k,k)
  const tint=mix(p.forest,p.grass,r(5)*.36)
  if(style==='survey'){
    masks.add(c,m,pine?[-3,1,0,-4,3,1]:ctx=>ctx.ellipse(0,0,2.5,2.5,0,0,Math.PI*2))
    if(pine)line(c,[-3,1,0,-4,3,1],p.forest,pen)
    else oval(c,0,0,2.5,2.5,p.forest+'95')
    return
  }
  if(style==='brush'){
    const lean=5*r(3)-2.5
    line(c,[-.9,0,lean,-18,.8,0],null,0,p.ink)
    for(let i=0;i<5;i++){
      const y=-5-i*3,x=-y*lean/18,b=(pine?7-i:6)*(r(i)*.44+.76)
      line(c,[x-b,y+2,x-b*.4,y-2,x+1,y-4,x+b,y+1,x,y],null,0,i%2?p.ink+'b9':p.forest+'d4')
    }
    masks.add(c,m,[-6,-4,lean,-20,6,-4])
    return
  }
  const block=style==='woodcut',book=style==='storybook',gold=style==='illuminated',night=style==='moonlight'
  const fill=block?p.ink:night?p.paper:tint
  const detail=block?p.paper:night?p.wave:gold?p.sand:mix(p.paper,tint,.45)
  line(c,[0,0,0,-10],p.ink,pen*1.55)
  if(pine||block||night){
    const points=book?[-8,-3,-4,-9,-7,-9,-3,-14,-5,-14,0,-22,5,-14,3,-14,7,-9,4,-9,8,-3,-8,-3]:
      [-7,-3,0,-20,7,-3,-7,-3]
    masks.add(c,m,points)
    line(c,points,p.ink,pen,fill)
    line(c,[-4,-5,-.4,-15,-.6,-6],null,0,detail)
    if(block||night)line(c,[2,-10,2,-6,4,-5],detail,pen*.58)
  }else{
    const a=6+r(2)*2,b=gold?10:7
    masks.add(c,m,ctx=>ctx.ellipse(0,-11,a,b,0,0,Math.PI*2))
    oval(c,0,-11,a,b,fill,p.ink,pen*(book?1.32:1))
    if(gold){
      line(c,[0,-4,0,-17],detail,pen)
      for(const y of [-7,-11])line(c,[-4,y-3,0,y,4,y-3],detail,pen*.77)
    }else{
      oval(c,-2,-14,2.9,2.25,detail)
      if(book)oval(c,2,-15,1,1,p.paper)
    }
  }
}

function hill(c,m,p,style,masks){
  const {size,s}=m
  c.scale(size/20,size/20)
  const h=6+rand(s,7,92)*5,b=style==='brush'?16:11,pen=clamp(26/size,.5,1.6)
  const fill=m.snow?p.snow:m.type==='drifts'?p.sand:p.hill
  const arch=ctx=>{ctx.moveTo(-b,0);ctx.bezierCurveTo(-b*.53,-h*1.3,b*.64,-h*1.3,b,0)}
  masks.add(c,m,arch)
  c.beginPath();arch(c)
  c.fillStyle=style==='woodcut'?p.paper:mix(fill,p.land,.35);c.fill()
  stroke(c,style==='brush'?fill:p.ink,pen*(style==='storybook'?1.6:1))
  if(style==='woodcut')for(let j=1;j<=5;j++)line(c,[j,-h+j*.88,j+3,-.5],p.ink,pen*.75)
  else line(c,[1,-h*.78,4,-h*.59,8,-1,5,-2],null,0,style==='moonlight'?p.wave:fill)
}

// Secondary symbols such as ice, palmettos, rocks and custom terrain
// brushes keep their existing silhouettes and route masks.
export function atlasMark(c,m,p,style,masks){
  const tree=['oak','pine','thicket'].includes(m.type)
  const mound=m.type==='hill'||m.type==='drifts'
  if(style==='hexcrawl'&&!m.painted&&(tree||m.type==='hill'||m.type==='peak'||m.type==='grass'))return true
  if(style==='survey'&&(m.type==='hill'&&!m.painted||m.type==='grass'))return true
  if(!m.rise&&!tree&&!mound)return false
  c.save();c.translate(m.x,m.y)
  if(m.rise)summit(c,m,p,style,masks)
  else if(tree)grove(c,m,p,style,masks)
  else hill(c,m,p,style,masks)
  c.restore()
  return true
}

export function atlasTown(c,m,p,style){
  const {type,size,walled}=m
  const city=type==='City',keep=type==='Castle'||type==='Fort'
  if(!city&&!keep&&type!=='Town'&&type!=='Village')return false
  const k=clamp(size/34,.7,1.72)*(city?1.12:type==='Village'?.68:1)
  c.save();c.translate(m.x,m.y);c.scale(k,k)
  const pen=clamp(1.6/k,1,2.1)
  if(['survey','hexcrawl','portolan','moonlight'].includes(style)){
    if(style==='moonlight'||style==='portolan'||walled||city)oval(c,0,0,12,12,p.wall,p.ink,pen)
    if(keep)line(c,[-9,7,-9,-8,-5,-8,-5,-4,-2,-4,-2,-8,2,-8,2,-4,5,-4,5,-8,9,-8,9,7,-9,7],p.ink,pen,p.roof)
    else if(city||style==='moonlight'){
      const star=[]
      for(let i=0;i<=10;i++){
        const a=i*Math.PI/5,b=i%2?4:10
        star.push(Math.sin(a)*b,-Math.cos(a)*b)
      }
      line(c,star,p.ink,pen*.75,p.roof)
    }else oval(c,0,0,7,7,p.roof,p.ink,pen)
    if(walled||keep)oval(c,0,0,15,15,null,p.ink,pen)
  }else{
    const gold=style==='illuminated',brush=style==='brush',book=style==='storybook'
    const towers=city||keep?3:type==='Town'?2:1
    const half=towers*6
    oval(c,0,2,half+3,3,p.wall,p.ink,pen*.7)
    for(let i=0;i<towers;i++){
      const x=(i-(towers-1)/2)*12,h=13+(i===1?9:0)+3*rand(i,m.s,3)
      line(c,[x-6,2,x-6,-h,x+6,-h,x+6,2,x-6,2],p.ink,pen,p.wall)
      if(gold)oval(c,x,-h-2,6,7,p.sand,p.ink,pen)
      if(brush){
        for(let j=0;j<(keep||city?2:1);j++){
          const y=-h-j*6
          line(c,[x-10,y-2,x-6,y-1,x,y-6,x+6,y-1,x+10,y-2,x+6,y+1,x-6,y+1,x-10,y-2],p.ink,pen,p.roof)
        }
      }else line(c,[x-8,-h,x,-h-(book?12:7),x+8,-h,x-8,-h],p.ink,pen,p.roof)
      if((city||keep)&&i===1)line(c,[x,-h-9,x,-h-19,x+10,-h-17,x,-h-14],p.ink,pen*.8,p.accent)
      line(c,[x-1.7,1,x-1.7,-5,x,-7,x+1.7,-5,x+1.7,1],p.ink,pen,p.ink)
      oval(c,x,-h+3,1.25,1.25,p.ink)
    }
    if(keep||walled){
      line(c,[-half-1,-5,-half-1,3,half+1,3,half+1,-5,-half-1,-5],p.ink,pen,p.wall)
      for(let x=-half;x<half;x+=5)line(c,[x,-6,x+2,-6],p.ink,pen*1.5)
      line(c,[-2,3,-2,0,0,-2,2,0,2,3],p.ink,pen,p.ink)
    }
  }
  c.restore()
  return true
}
