import {rand,clamp} from './world.js'

// Pen skeletons on a 16-unit cap line. The optional second stroke
// represents the broad edge of the nib on each downstroke.
const letters={
  A:[13,'M0 16 Q4 9 6 0 L12 16 M2 10 Q6 9 10 10 M10 16 h4','M6 1 L12 16'],
  B:[12,'M0 1 Q10 -2 10 4 Q10 7 3 8 Q12 7 11 12 Q10 17 0 16','M2 1 V16'],
  C:[12,'M11 4 Q10 -2 5 1 Q0 3 1 10 Q2 19 11 14','M4 2 Q-1 9 4 15'],
  D:[13,'M0 0 C17 -1 17 17 0 16','M2 1 L2 16'],
  E:[11,'M10 3 L10 0 Q4 1 0 0 M2 8 L9 7 M0 16 Q5 15 10 16 L11 13','M2 1 V15'],
  F:[11,'M0 1 Q4 0 10 0 L11 3 M2 8 L9 7 M0 16 L4 16','M2 1 V15'],
  G:[14,'M12 4 Q11 -2 5 1 Q0 4 1 10 Q2 18 11 15 M7 9 L14 8','M4 2 Q-1 9 4 15 M11 9 V16'],
  H:[14,'M0 0 L4 1 M10 0 L14 0 M2 9 Q6 7 12 8 M0 16 H4 M10 16 H14','M2 1 L2 15 M12 0 L12 16'],
  I:[5,'M0 0 L5 0 M0 16 H5','M2.5 0 V16'],
  J:[9,'M3 0 L9 0 M6 12 Q6 19 0 15','M6 0 V12'],
  K:[13,'M0 0 L4 0 M12 0 Q6 7 2 8 M0 16 L4 16','M2 0 V16 M5 7 Q9 15 13 16'],
  L:[11,'M0 0 L4 1 M1 16 Q5 15 10 16 L11 13','M2 1 V15'],
  M:[17,'M0 16 Q2 10 2 0 L8 15 L15 0 M13 16 H17','M2 1 L8 15 M15 1 L16 16'],
  N:[14,'M0 0 L2 0 L2 16 M0 16 H4 M12 16 Q11 8 12 0 M10 0 H14','M2 0 Q6 6 12 16'],
  O:[14,'M7 0 C-1 0 -1 16 7 16 C15 16 15 0 7 0','M5 1 Q-1 9 5 15 M10 1 Q15 8 10 15'],
  P:[12,'M0 0 C15 -2 15 10 2 9 M0 16 H5','M2 0 L2 16'],
  Q:[14,'M7 0 C-1 0 -1 16 7 16 C15 16 15 0 7 0 M6 12 Q11 19 16 18','M5 1 Q-1 9 5 15 M10 1 Q15 8 10 15'],
  R:[13,'M0 0 C14 -2 14 9 2 8 M0 16 H4','M2 0 L2 16 M5 8 Q10 16 14 16'],
  S:[11,'M10 4 Q9 -2 3 1 Q-2 5 6 8 Q13 11 9 15 Q3 18 0 13','M2 3 Q0 6 6 8 Q11 10 10 13'],
  T:[14,'M0 3 L1 0 Q7 1 13 0 L14 3 M5 16 H9','M7 1 V16'],
  U:[14,'M0 0 L4 1 M12 0 L12 10 Q12 16 7 16 Q2 16 2 10','M2 1 V11 Q2 15 6 16'],
  V:[13,'M0 0 H4 M7 16 Q11 7 13 0','M1 0 L7 16'],
  W:[19,'M0 0 H4 M5 16 L10 1 M14 16 Q18 7 19 0','M1 0 L5 16 M10 1 L14 16'],
  X:[13,'M12 0 L1 16 M0 0 L4 0 M10 16 H14','M1 0 Q7 9 12 16'],
  Y:[13,'M13 0 Q9 6 7 9 M4 16 H9','M1 0 L7 9 L6 16'],
  Z:[12,'M0 3 L1 0 H11 M1 16 Q6 15 11 16 L12 13','M11 0 L1 16'],
  '-':[7,'M0 9 L7 8'],"'":[3,'M2 0 L0 4'],'’':[3,'M2 0 L0 4'],' ':[6]
}
const paths=new Map()
function shape(char){
  const [width,thin,heavy]=letters[char]
  if(!paths.has(char))paths.set(char,{width,thin:thin&&new Path2D(thin),heavy:heavy&&new Path2D(heavy)})
  return paths.get(char)
}
function script(text){
  if(!/^[A-Za-z '’-]+$/.test(text))return
  let width=0
  const run=Array.from(text,(ch,i)=>{
    const glyph=shape(ch.toUpperCase()),scale=ch===ch.toUpperCase()?1.38:1.04
    const x=width
    width+=glyph.width*scale+3.75
    return {glyph,scale,x,tilt:.04*(rand(i,text.length,3)-.5)}
  })
  return {run,width:width-3.75}
}
function write(c,face,w,{paper,ink}){
  c.save()
  c.scale(w/face.width,1)
  // Put the halo behind the entire word so adjacent strokes remain intact.
  for(const halo of [true,false]){
    c.strokeStyle=halo?paper:ink
    for(const {glyph,scale,x,tilt} of face.run){
      if(!glyph.thin)continue
      const t=x/face.width-.5
      c.save();c.translate(x-face.width*.5,9+Math.min(w*.045,10)*(4*t*t-.5))
      c.rotate(tilt+t*.19);c.transform(scale,0,-.067,scale,0,0);c.translate(0,-16)
      c.lineWidth=halo?7:1.1;c.stroke(glyph.thin)
      if(glyph.heavy){c.lineWidth=halo?7:2.15;c.stroke(glyph.heavy)}
      c.restore()
    }
  }
  c.restore()
}

export function lettering(c,m,p,frame,bar){
  // Preserve accents, numerals and shaping for other writing systems by
  // delegating whole names outside the hand-cut alphabet to the browser.
  c.font='italic 600 24px Fraunces,Georgia,serif'
  c.textAlign='center';c.textBaseline='middle'
  c.lineWidth=6;c.strokeStyle=p.paper;c.fillStyle=p.ink
  const used=[],pad=frame?30:6
  for(const {x,y,text} of m.labels){
    const face=script(text)
    const w=Math.max(1,Math.min(face?.width??c.measureText(text).width,m.width-2*pad,520))
    const u=clamp(x,w/2+pad,m.width-w/2-pad)
    let v
    const nearBar=bar&&u+w/2>bar.left-6&&u-w/2<bar.right+6
    const maxY=nearBar?bar.top-20:m.height-pad-14
    for(const dy of [0,-34,34,-68,68]){
      v=clamp(y+dy,pad+19,maxY-5)
      if(!used.some(b=>Math.abs(b.y-v)<33&&Math.abs(b.x-u)<(b.w+w)*.5+9))break
    }
    used.push({x:u,y:v,w})
    c.save();c.translate(u,v)
    if(face)write(c,face,w,p)
    else{c.strokeText(text,0,0,w);c.fillText(text,0,0,w)}
    c.restore()
  }
}
