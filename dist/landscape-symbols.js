import {clipFootprint,maskFlank} from './brush-footprint.js'
// Keep the surface and its shadows in the selected export palette.
import {line,oval} from './map-pen.js'
import {rand,clamp} from './world.js'

export function mix(a,b,t){
  return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+
    parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')
}

export function stoneColors(m,p,mono){
  if(mono)return {rim:p.paper,face:p.paper,edge:p.ink}
  const frozen=m.snow||m.type==='ice'
  const rim=m.glacier?mix(p.snow,p.river,.22):frozen?p.snow:m.ash?mix(p.stone,p.land,.52):mix(p.paper,m.dry?p.sand:p.land,m.dry?.4:.5)
  const shade=frozen?p.river:m.ash?mix(p.stone,p.ink,.55):p.stone
  return {rim,face:mix(rim,shade,m.glacier||m.type==='ice'?.46:m.ash?.62:.29),
    edge:frozen?mix(p.river,p.ink,.51):p.ink}
}

// The basis comes from the same world-space axes as the terrain brush.
// Project cuts on the surrounding ground, not at the bottom of the hole.
export function cutPlane(project,x,z,pose,whole,crater){
  const {a,b,stretch}=pose,r=whole?.53:.212
  const p=project(x,z)
  function axis(u,v){
    const q=project(x+u*r,z+v*r)
    return [(q.x-p.x)/(r*p.scale),(q.y-p.y)/(r*p.scale)]
  }
  const u=axis(a,b),v=axis(-b,a)
  if(crater){
    for(let i=0;i<2;i++){
      u[i]/=.96*stretch
      v[i]*=stretch/1.13
    }
  }
  return {...p,u,v}
}

export function groundCut(c,m,p,mono){
  const {size,s,u,v,type,level}=m,{rim,face,edge}=stoneColors(m,p,mono)
  const r=i=>rand(i,s,473)
  const pen=clamp(20/size,.35,1.33)
  c.save();clipFootprint(c,m.clip)
  c.translate(m.x,m.y)
  c.scale(size/20,size/20)
  const at=(x,y)=>[u[0]*x+v[0]*y,u[1]*x+v[1]*y]
  const ink=(pts,w=1)=>line(c,pts,edge,pen*w)
  const fill=(pts,color)=>line(c,pts,null,0,color)
  if(type==='crater'){
    // Begin at the far lip. The exposed inner wall gets the longest
    // hachures. Break the near rim so it reads as a cut in the ground.
    const phase=Math.atan2(-v[1],-u[1]),n=size<26?16:32
    const ring=(i,k)=>{
      const j=(i+n)%n,a=phase+j*2*Math.PI/n
      const d=(9.5+.74*Math.sin(a*3+s)+.64*Math.cos(a*2+s*.73)+.9*(r(j)-.5))*k
      return at(d*Math.cos(a),d*Math.sin(a))
    }
    const arc=(lo,hi,k)=>Array.from({length:hi-lo+1},(_,i)=>ring(lo+i,k)).flat()
    const wall=.84-level*.095+.065*(r(75)-.5)
    fill(arc(0,n,1.04),rim)
    if(!mono){
      fill(arc(0,n,.95),mix(rim,face,.27))
      fill([...arc(-n/4,n/4,.96),...Array.from({length:n/2+1},(_,i)=>ring(n/4-i,wall+.17*Math.abs(1-4*i/n))).flat()],face)
    }
    ink(arc(-n/4,n/4,.98),1.04)
    ink(arc(n/4+1,n/2+1,1.01),.72)
    ink(arc(n/2+2,3*n/4-1,1.02),.74)
    if(size>20){
      ink(arc(-n/8,n/8,wall),.54)
      ink(arc(n/4+3,n/2,1.18),.47)
      for(let i=-n/4+1;i<n/4;i+=size<47?2:1){
        ink([...ring(i,.96),...ring(i,wall+r(i+51)*.18)],.45+r(i+64)*.26)
      }
      if(size>39)for(let j=0;j<5;j++){
        const i=Math.floor((j+r(88+j))*n/5)
        ink([...ring(i,1.07),...ring(i,1.17+r(i)*.18)],.45)
      }
    }
  }else{
    // Taper both ends and follow the bend used by landscapeSample.
    const left=[],right=[],floor=[]
    for(let i=0;i<=16;i++){
      const t=(i-8)/8,x=14*t,y=-1.7*Math.sin(4.2*t)+(r(i)-.5)*1.5
      const d=(1-t*t)*(1.6+level*.42+r(i)*.8)
      left.push(at(x,y-d));right.push(at(x,y+d));floor.push(at(x+.2,y+d*.21))
    }
    fill([...left,...right.slice().reverse()].flat(),rim)
    if(!mono)fill([...left,...floor.slice().reverse()].flat(),face)
    ink(left.flat());ink(right.flat(),.75)
    if(size>22)for(let i=2;i<16;i+=2)ink([...left[i],...floor[i]],.59)
  }
  c.restore()
}

export function outcrop(c,m,p,mono,body,draw){
  const {rim,face,edge}=stoneColors(m,p,mono)
  const r=i=>rand(m.s,i,1159)
  const shade=(pts,w=.6)=>draw(pts,face,w,edge)
  switch(m.type){
    case 'cave':
      body([-11,0,-8,-8,-4,-12,2,-14,7,-10,11,0],rim,1,edge)
      shade([-11,0,-8,-8,-4,-12,1,-13,-5,-8,-7,-1,-11,0])
      draw([-6,0,-4,-6,-1,-9,2,-8,5,-4,6,0,-6,0],p.ink,.84)
      draw([4,-10,6,-7,8,-2],null,.72)
      draw([-7,1,-2,.3,6,1],null,.65)
      break
    case 'crystals':{
      const lit=mono?p.paper:mix(p.paper,p.river,.3)
      const dark=mono?p.paper:mix(p.stone,p.river,.66)
      for(const [x,y,lean] of m.single?[[0,-18,1]]:[[-5,-10,-5],[5,-12,5],[0,-18,1]]){
        const top=x+lean
        body([x-3,0,top-3,y+4,top,y,top+3,y+4,x+3,0],lit,.85)
        draw([top-3,y+4,top,y+6,top+3,y+4,x+3,0,x,0,top,y+6],dark,.54)
      }
      draw([-9,1,-5,.5,1,1,8,.3],null,.68)
      break
    }
    case 'floating':
      draw([-6,0,0,-1,6,0,0,1,-6,0],face,.54)
      for(const [x,y,k] of m.single?[[0,-13,1]]:[[0,-13,1],[-9,-8,.34],[9,-11,.39]]){
        const at=pts=>pts.map((v,i)=>v*k+(i%2?y:x))
        body(at([-7,-2,-4,-5,4,-6,7,-2,5,2,1,8,-4,4,-7,-2]),rim,.84)
        draw(at([-7,-2,0,0,7,-2,5,2,1,8,-4,4,-7,-2]),face,.63)
        draw(at([0,0,1,7]),null,.53)
      }
      break
    case 'ice':
      body([-10,0,-12,-10,-9,-8,-5,-3,-5,-15,-1,-20,2,-14,1,-5,7,-12,10,-11,6,0],rim,.92,edge)
      shade([-1,-20,2,-14,1,-5,-1,-1,-2,-14,-1,-20])
      shade([7,-12,10,-11,6,0,4,-1,7,-12])
      draw([-9,-8,-6,-1,-10,0],null,.6,edge)
      draw([-12,1,-6,0,-3,1,3,.3,9,1],null,.6,edge)
      break
    case 'boulders':
      for(const [x,y,k] of [[-4,-2,.69+.25*r(1)],[3+2*r(2),0,.48+.23*r(3)],[-8,1,.28+.19*r(4)]]){
        const rock=pts=>pts.map((v,i)=>v*k+(i%2?y:x))
        body(rock([-7,0,-6,-5,-2,-9,4,-8,7,-3,5,1,-2,2,-7,0]),rim,.83,edge)
        shade(rock([4,-8,1,-4,2,1,5,1,7,-3,4,-8]))
      }
      break
    case 'columns':
      for(const [x,y] of [[-6,-8-6*r(1)],[5,-9-6*r(2)],[-1,-14-4*r(3)]]){
        body([x-3,0,x-3,y,x,y-1,x+3,y,x+2,0],rim,.86,edge)
        shade([x-3,y,x,y+1,x+3,y,x+2,0,x,0,x,y+1])
        draw([x-4,0,x,-.7,x+3,0],null,.52,edge)
        if(mono)for(let i=0;i<3;i++)draw([x+.4,y+2+i*1.6,x+2,y+3+i*1.6],null,.46,edge)
      }
      break
    case 'mesa':{
      const top=-12-r(12)*3
      body([-12,0,-9,-4,-8,-12,-4-2*r(1),top,4+2*r(2),top+.4,7,-9,9,-3,12,-1],rim,1,edge)
      shade([-8,-12,-4,-10,7,-11,6,-4,7,-1,-5,-2,-7,-4,-6,-10],.7)
      for(let i=0;i<5;i++)draw([-4+i*2,-10,-3+i*2,-4+rand(i,m.s,55)*2],null,.5,edge)
      break
    }
    default:
      body([-13,0,-7,-4,-5,-9,-3,-7,1,-14,6,-5,7,-7,11,-1],rim,1,edge)
      shade([1,-14,0,-8,3,-5,4,-1,6,0,2,-10],.65)
      if(m.snow)draw([-4,-7,-1,-6,1,-8,4,-6],null,.55,edge)
      if(mono)for(let i=0;i<3;i++)draw([1+i,-8+i*2,3+i,-6+i*2],null,.56,edge)
  }
}

export function understory(c,m,p,mono,body,draw,pen,shape){
  const r=i=>rand(i,m.s,499)
  const {paper,ink}=p
  if(m.type==='deadwood'){
    const {rim,edge}=stoneColors(m,p,mono)
    body([-5,0,-1,-2,0,-8,-5,-11,-6,-16,-4,-12,0,-10,-1,-18,.4,-17,1,-12,6,-15,8,-19,6.5,-14,1.4,-9,1,-3,4,0],rim,.76,edge)
    draw([0,-1,1,-6,.6,-9],null,.51,edge)
    draw([6,-14,6,-18,5,-20],null,.6,edge)
    draw([-5,-12,-9,-13,-10,-15],null,.7,edge)
  }else if(m.type==='fungi'){
    for(const [x,y,w] of [[2,-7-r(1)*2,4+1.5*r(2)],[-5,-3-r(3)*2,2.6+r(4)]]){
      draw([x-1,0,x,y,x+1,0],paper,.8)
      body([x-w,y,x-w*.6,y-w*.72,x,y-w,x+w*.66,y-w*.66,x+w,y,x,y+.6,x-w,y],mono?paper:p.flower,.86)
      oval(c,...shape([x-1,y-w*.45]),.68,.55,mono?ink:paper)
    }
  }else{
    for(const [x,y] of [[-6,-4-r(1)*4],[0,-8-r(2)*3],[6,-5-r(3)*4]]){
      draw([x*.4,0,x,y],null,.8,mono?ink:p.grass)
      oval(c,...shape([x,y]),2.3,2,mono?paper:p.flower,ink,pen*.73)
    }
  }
}

// Match the long axis and sinuous crest used by landscapeSample. A ridge
// has two sloping flanks even when seen end-on or from directly above.
export function ridgeInk(c,m,p,mono,masks){
  const {u=[1,0],v=[0,1],level=2,size,s}=m
  const {rim,face,edge}=stoneColors(m,p,mono)
  const r=i=>rand(i,s,831)
  const count=clamp(Math.ceil(size/7),8,24)
  const right=[],left=[],crest=[]
  const at=(x,z,h)=>[size*(u[0]*x+v[0]*z),size*(u[1]*x+v[1]*z-h)]
  for(let i=0;i<=count;i++){
    const t=i/count,x=t-.5,z=-.068*Math.sin(7.75*x)+.025*(r(i)-.5)
    const fade=Math.sin(t*Math.PI)**.6
    const width=fade*(.12+.04*level)
    const height=width*(.38+.43*r(i+47))*Math.abs(v[1])
    left.push(at(x,z-width*(.76+.24*r(i+65)),0))
    right.push(at(x,z+width*(.77+.23*r(i+92)),0))
    crest.push(at(x,z,height))
  }
  c.save();clipFootprint(c,m.clip);c.translate(m.x,m.y)
  const pen=clamp(size*.022,.85,1.8)
  for(const flank of v[1]>0?[left,right]:[right,left]){
    const lit=flank===(v[1]>0?left:right)
    const outline=[...crest,...flank.slice().reverse()].flat()
    maskFlank(c,m,masks,outline)
    line(c,outline,null,0,lit?rim:face)
    for(let i=1;i<count;i++){
      if(lit&&i%3)continue
      const [x,y]=crest[i],[a,b]=flank[i],t=(lit?.32:.52)+r(i+134)*.32
      line(c,[x,y,x+(a-x)*t,y+(b-y)*t],edge,pen*(lit?.44:.61))
    }
  }
  line(c,crest.flat(),edge,pen)
  c.restore()
}
