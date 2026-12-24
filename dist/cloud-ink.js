import {cloudBanks} from './cloud-banks.js'
import {clamp,rand} from './world.js'
import {mix} from './landscape-symbols.js'
import {line,stroke,trace} from './map-pen.js'

// Leave open sea between ink marks. Keep the same banks for every palette
// and thin them by seed, so cropping never reshuffles the illustration.
export function cloudMarks(w,project,width,height,banks=cloudBanks(w)){
  const marks=[]
  for(const b of banks){
    if(b.amount<.12||rand(0,b.seed,406)<.32-.23*b.rim)continue
    const p=project(b.x,b.z)
    const size=Math.min(118,p.scale*b.radius*Math.sqrt(b.amount)*.73)
    if(!p.visible||size<12||p.x<-size||p.x>width+size||p.y<-size||p.y>height+size)continue
    marks.push({x:p.x,y:p.y,size,seed:b.seed,tone:b.tone})
  }
  return marks.sort((a,b)=>a.y-b.y)
}

export function drawClouds(c,m,p,mono,probe,frame){
  if(!m.clouds?.length)return
  c.save()
  c.beginPath()
  c.rect(0,0,m.width,m.height)
  for(const ring of m.sea)trace(c,ring,true)
  c.clip('evenodd')
  const ink=mono||probe?p.ink:mix(p.ink,p.wave,.36)
  for(const mark of m.clouds){
    if(probe&&!probe.near(mark))continue
    const {x,y,size,seed}=mark,r=i=>rand(i,seed,120)
    if(frame){
      const edge=Math.min(x-size,m.width-x-size,y-size*.7,m.height-y-size*.28)
      if(edge<24||Math.hypot(x-96,y-m.height+96)<size+82)continue
    }
    const tone=mark.tone??.5
    const wash=mono||probe?p.paper:mix(mix(p.paper,p.snow,.2+.76*tone),p.wave,.13*tone*tone)
    const h=[29,40,50,34,23,45][seed%6],a=r(1)*25-14
    const width=clamp(65/size,.82,2)
    c.save()
    c.translate(x,y)
    c.scale((r(2)<.5?-1:1)*size/80,size/80)
    c.beginPath()
    c.moveTo(-78,9)
    c.bezierCurveTo(-64,6,-72,-5,-53,-4)
    if(seed%3===1){
      c.bezierCurveTo(-62,-12,-49,-19,-42,-14)
      c.quadraticCurveTo(-39,-25,-27,-17)
    }else c.bezierCurveTo(-55,-16,-36,-23,-27,-17)
    c.bezierCurveTo(-21,-h-7,a+18,-h-6,a+24,-h*.53)
    if(seed%3===0)c.bezierCurveTo(36,-h,49,-28,46,-16)
    else c.bezierCurveTo(34,-27,43,-21,44,-11)
    c.bezierCurveTo(62,-16,66,-3,66,2)
    c.quadraticCurveTo(68,7,78,8)
    c.bezierCurveTo(62,11,45,7,32,11)
    c.bezierCurveTo(11,17,-3,10,-17,11)
    c.quadraticCurveTo(-58,13,-78,9)
    c.closePath()
    c.fillStyle=wash
    c.fill()
    stroke(c,ink,width*1.26)
    if(!mono&&!probe){
      c.save()
      c.clip()
      c.beginPath()
      c.moveTo(-80,8)
      c.bezierCurveTo(-36,9,-40,-11,-14,0)
      c.bezierCurveTo(4,9,13,-9,24,-3)
      c.quadraticCurveTo(45,5,80,-7)
      c.lineTo(80,20);c.lineTo(-80,20)
      c.fillStyle=mix(wash,p.wave,.16+.23*tone);c.fill()
      c.restore()
    }
    c.beginPath()
    c.moveTo(-46,3)
    c.bezierCurveTo(-30,3,-33,-11,-20,-7)
    c.bezierCurveTo(-11,-5,-15,2,-21,-1)
    c.moveTo(5,1)
    c.bezierCurveTo(27,5,17,-15,36,-9)
    stroke(c,ink,width*.89)
    for(let j=0;j<(mono?12:6);j++){
      const u=12+j*3.2
      line(c,[u,8-r(45+j)*2,u+4,4-r(56+j)*3],ink,width*.61)
    }
    line(c,[-58,16,-32,15,-12,16],ink,width*.94)
    if(r(6)>.36)line(c,[8,20,33,19,50,19],ink,width*.71)
    c.restore()
  }
  c.restore()
}
