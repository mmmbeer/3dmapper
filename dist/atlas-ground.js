import {line,oval,stroke,trace} from './map-pen.js'
import {mix} from './landscape-symbols.js'
import {rand,clamp} from './world.js'

export function water(c,m,p){
  for(const cell of m.water){
    const {x,y,scale,id}=cell
    const color=id===18?p.deep:p.shallows
    const r=scale*1.64
    const g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,color+(id===18?'42':'72'));g.addColorStop(1,color+'00')
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
    if(id!==20)continue
    reefDots(c,p,cell)
  }
}

export function reefDots(c,p,{x,y,scale,s,dots}){
  const {paper}=p
  for(const [i,point] of (dots??[{x,y}]).entries()){
    const u=point.x+scale*(rand(i,s,4)-.5)*.13,v=point.y+scale*(rand(i,s,5)-.5)*.12
    const k=clamp(scale/50,.6,3)
    oval(c,u,v,2*k,k,paper,p.reef,.95)
    if(i%3===0)line(c,[u-k*5,v+k*4,u+k,v+k*3,u+k*8,v+k*4],p.reef,.8)
  }
}

export function landscapeWash(c,m,p,strength){
  for(const {x,y,r,shade} of m.wash){
    const g=c.createRadialGradient(x,y,0,x,y,r)
    const pigment=shade==='glacier'?mix(p.snow,p.river,.35):shade==='ash'?mix(p.stone,p.lava,.12):p[shade]
    const ice=shade==='snow'||shade==='glacier'
    const opacity=ice?'cd':shade==='ash'?'68':shade==='forest'?'72':shade==='stone'?'27':'43'
    const alpha=ice?.72:shade==='stone'?strength*.42:strength
    g.addColorStop(0,pigment+(strength?Math.round(255*alpha).toString(16).padStart(2,'0'):opacity))
    g.addColorStop(1,pigment+'00')
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
  }
}

// Distances are in the logical 1600-unit plate, independent of PNG size.
function rhumbs(c,{width:w,height:h,north},p){
  const reach=Math.hypot(w,h)
  for(const [x,y] of [[w*.17,h*.32],[w*.83,h*.68]]){
    c.save();c.translate(x,y);c.rotate(north)
    for(let i=0;i<16;i++){
      line(c,[-reach,0,reach,0],i%4?p.wave+'63':p.accent+'91',i%2?.65:1)
      c.rotate(Math.PI/16)
    }
    for(const r of [16,21,74])oval(c,0,0,r,r,null,p.accent+'aa',.9)
    for(let i=0;i<16;i++){
      const d=i%2?13:i%4?23:36
      line(c,[-3,0,0,-d,3,0],p.frame,.8,i%4?p.paper:p.accent)
      c.rotate(Math.PI/8)
    }
    oval(c,0,0,4,4,p.frame)
    c.restore()
  }
}

export function openWater(c,m,p,style){
  const {width:w,height:h,seed}=m
  if(style==='portolan')return rhumbs(c,m,p)
  if(style==='survey'||style==='hexcrawl'){
    const step=style==='survey'?42:68
    for(let y=step/2;y<h;y+=step)for(let x=step/2;x<w;x+=step){
      if(style==='survey'){
        line(c,[x-2,y,x+2,y],p.wave+'80',.8)
        line(c,[x,y-2,x,y+2],p.wave+'80',.8)
      }else line(c,[x-8,y+1,x-5,y-1,x-2,y+1,x+1,y-1,x+4,y+1,x+7,y-1],p.wave+'97',1.4)
    }
    return
  }
  if(style==='illuminated'){
    for(let j=0;j<h/15+1;j++){
      c.beginPath()
      for(let x=j%2?-25:0;x<w+26;x+=50){
        c.moveTo(x-25,j*15)
        c.quadraticCurveTo(x,j*15-18,x+25,j*15)
        c.moveTo(x-13,j*15)
        c.quadraticCurveTo(x,j*15-9,x+13,j*15)
      }
      stroke(c,j%3?p.wave+'94':p.paper+'85',1.3)
    }
    return
  }
  if(style==='woodcut'){
    for(let j=0;j<h/6;j++){
      c.beginPath()
      let x=-60
      while(x<w){
        const y=j*6+rand(j,x,seed)*2,d=12+rand(x,j,seed)*84
        c.moveTo(x,y);c.quadraticCurveTo(x+d*.58,y-2,x+d,y)
        x+=d+4+rand(j,x,42)*18
      }
      stroke(c,p.wave+'af',.7+rand(j,13,seed)*1.15)
    }
    return
  }
  const stars=style==='moonlight',mist=style==='brush'
  for(let i=0;i<w*h/(stars?1120:mist?6100:3900);i++){
    const r=k=>rand(i,k,seed),x=w*r(3),y=h*r(4),d=1+4*r(2)
    if(stars){
      if(r(5)<.12){
        const b=d*1.65
        line(c,[x-b,y,x-1,y-1,x,y-b*1.3,x+1,y-1,x+b,y,x+1,y+1,x,y+b*1.3,x-1,y+1],null,0,r(6)>.5?p.accent:p.ink)
      }else oval(c,x,y,d*.3,d*.3,r(6)>.5?p.wave:p.snow+'ce')
    }else if(mist){
      const a=d*15
      line(c,[x-a,y,x,y-r(7)*3,x+a,y-1,x,y+.5],null,0,r(6)>.5?p.paper+'aa':p.wave+'60')
    }else{
      c.beginPath();c.moveTo(x-d*3,y)
      c.quadraticCurveTo(x-d,y+4,x,y-2)
      c.quadraticCurveTo(x+d,y+4,x+d*3,y)
      stroke(c,p.wave+'cc',2)
    }
  }
}

export function hexTerrain(c,m,p,masks){
  for(const tile of m.hexes??[]){
    const {ring,shade,trees,relief,x,y,scale}=tile
    c.beginPath();trace(c,ring,true)
    if(!masks){
      const tint=mix(p.land,p[shade],shade==='stone'?.36:.64)
      c.fillStyle=tint;c.fill();stroke(c,tint,.85)
      continue
    }
    if(tile.volcano||tile.cut)continue
    c.save();c.clip();c.translate(x,y)
    // Fit the symbol to the foreshortened hex as well as its width.
    const k=Math.min(4,scale/30,Math.max(...ring.map(q=>Math.abs(q.y-y)))/26)
    if(!(k>0)){c.restore();continue}
    const mark={x,y,front:tile.front,size:38*k,ridge:true}
    c.scale(k,k)
    const pen=clamp(1.4/k,1,2)
    if(relief==='stone'){
      for(const [u,v,d] of [[0,4,17],[-10,10,10],[9,11,11]]){
        const outline=[u-d,v,u,v-d*1.38,u+d,v,u-d,v]
        masks.add(c,mark,outline)
        line(c,outline,p.ink,pen,p.stone)
        line(c,[u-d,v,u,v-d*1.38,u-.2*d,v-.53*d,u+.15*d,v],null,0,p.paper)
        line(c,[u-d*.4,v-d*.85,u,v-d*1.38,u+d*.4,v-d*.85,u+.08*d,v-d*.96,u-d*.15,v-d*.72],null,0,p.snow)
      }
    }else if(relief==='hill'){
      for(const [u,v] of [[0,0],[-8,9],[9,10]]){
        const arch=ctx=>{ctx.moveTo(u-11,v);ctx.quadraticCurveTo(u,v-20,u+11,v)}
        masks.add(c,mark,arch)
        c.beginPath();arch(c)
        c.fillStyle=p.hill;c.fill();stroke(c,p.ink,pen)
      }
    }else if(shade==='marsh'){
      for(const u of [-9,0,9])line(c,[u-4,-6,u,3,u+4,-6,u,3,u,-9],p.ink,pen)
      line(c,[-15,5,15,5],p.marsh,2);line(c,[-8,10,8,10],p.marsh,2)
    }else if(shade==='sand'){
      for(let i=0;i<16;i++)oval(c,29*rand(i,x,y)-15,19*rand(i,y,x)-9,1,1,p.ink)
    }else if(!trees&&shade==='grass'){
      line(c,[-6,2,-3,6,-3,0],p.grass,1.9);line(c,[2,-3,3,1,7,-5],p.grass,2)
    }
    if(trees)for(const [u,v] of (relief?[[-13,13],[11,14]]:[[0,0],[-9,12],[9,12]])){
      line(c,[u,v-5,u,v+4],p.ink,pen*1.6)
      const outline=[u-8,v,u,v-16,u+8,v,u-8,v]
      masks.add(c,mark,outline)
      line(c,outline,p.ink,pen,p.forest)
      line(c,[u-4,v-3,u,v-12],p.paper,pen*.7)
    }
    c.restore()
  }
}

function survey(c,m,p){
  for(const [i,rings] of (m.elevationBands??[]).entries()){
    if(!rings.length)continue
    c.beginPath()
    for(const ring of rings)trace(c,ring,true)
    c.fillStyle=(i<4?p.hill:i<10?p.stone:p.snow)+(i<10?'1c':'54')
    c.fill('evenodd')
    stroke(c,p.stone+(i%3?'91':'d6'),i%3?.85:1.65)
  }
}

const shore={
  woodcut:[['coast',24],['paper',22],['coast',15],['paper',13],['coast',7]],
  portolan:[['wave',29],['paper',27],['accent',16],['sand',13],['paper',9],['coast',3]],
  illuminated:[['coast',23],['paper',19],['accent',15],['sand',10],['ink',5]],
  survey:[['shallows',14],['coast',2.6]],
  hexcrawl:[['shallows',10],['coast',4]],
  storybook:[['shallows',32],['wave',21],['shallows',16],['paper',11],['coast',5]],
  moonlight:[['shallows',25],['wave',14],['sea',12],['coast',3]],
  brush:[['shallows',18],['wave',4],['paper',3],['coast',1.6]]
}

export function atlasCoast(c,m,p,style){
  const {width:w,height:h}=m
  c.fillStyle=style==='portolan'?mix(p.paper,p.sea,.28):p.sea
  c.fillRect(0,0,w,h)
  water(c,m,p)
  openWater(c,m,p,style)
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  for(const [key,width] of shore[style])stroke(c,p[key],width)
  c.fillStyle=p.land;c.fill('evenodd')
  c.save();c.clip('evenodd')
  if(style==='hexcrawl')hexTerrain(c,m,p)
  else{
    const strength={woodcut:.13,portolan:.16,illuminated:.42,survey:.51,storybook:.74,moonlight:.58,brush:.29}[style]
    landscapeWash(c,m,p,strength)
    if(style==='survey')survey(c,m,p)
  }
  c.restore()
}
