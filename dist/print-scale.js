import {letteringScale} from './banners.js'
import {Vector3} from './lib/three.module.min.js'
import {center,root,clamp} from './world.js'
import {defaultMiles} from './scale.js'

// An off-axis camera can put the target off center. Intersect the actual
// center ray with the map plane. The screen-right axis is horizontal, so
// a horizontal ruler at this depth has a constant number of miles per pixel.
export function ruler(view,world,width,height){
  const {cam}=view
  const ray=new Vector3(0,0,0).unproject(cam).sub(cam.position)
  const depth=ray.multiplyScalar(-cam.position.y/ray.y).applyQuaternion(cam.quaternion.clone().invert()).z
  const hexMiles=world.hexMiles??defaultMiles
  const pixelsPerMile=root*height*.5*cam.projectionMatrix.elements[5]/(-depth*hexMiles)
  const target=Math.min(width*.27,245)/pixelsPerMile
  const base=10**Math.floor(Math.log10(target))
  const miles=[1,2,2.5,5,10].reduce((a,b)=>Math.abs(a*base-target)<Math.abs(b*base-target)?a:b)*base
  return {hexMiles,miles,length:miles*pixelsPerMile}
}

// Clip each row to the part of the sea-level footprint it can touch.
// A tilted, rotated view can cover a narrow diagonal across a very large sea.
function rowRange(corners,z){
  let lo=Infinity,hi=-Infinity
  function include(x){lo=Math.min(lo,x);hi=Math.max(hi,x)}
  let a=corners.at(-1)
  for(const b of corners){
    if(Math.abs(b.z-z)<=1)include(b.x)
    for(const edge of [z-1,z+1]){
      if((a.z<edge)!==(b.z<edge))include(a.x+(b.x-a.x)*(edge-a.z)/(b.z-a.z))
    }
    a=b
  }
  return [lo,hi]
}

// Only the three right-hand sides belong to this cell. The other sides
// are supplied by adjacent cells even outside the editable world.
export function* hexLines(project,width,height,corners){
  const zs=corners.map(p=>p.z)
  const start=Math.ceil((Math.min(...zs)-1)/1.5),end=Math.floor((Math.max(...zs)+1)/1.5)
  for(let r=start;r<=end;r++){
    const [lo,hi]=rowRange(corners,r*1.5)
    for(let q=Math.ceil(lo/root-.5-r/2);q<=hi/root-r/2;q++){
      const [x,z]=center(q,r)
      let a=project(x,z-1)
      for(const b of [project(x+root/2,z-.5),project(x+root/2,z+.5),project(x,z+1)]){
        if(Math.min(a.x,b.x)<=width&&Math.max(a.x,b.x)>=0&&Math.min(a.y,b.y)<=height&&Math.max(a.y,b.y)>=0)
          yield [a.x,a.y,b.x,b.y]
        a=b
      }
    }
  }
}

export function drawGrid(c,m,p,picking=false){
  c.save()
  // Bound the path size on wide and low-angle exports. The decorative
  // frame and compass are drawn over the grid later.
  function stroke(){
    if(picking){c.strokeStyle=p.grid;c.lineWidth=1.16;c.stroke();return}
    c.strokeStyle=p.paper;c.globalAlpha=.36;c.lineWidth=2.65;c.stroke()
    c.strokeStyle=p.grid??p.ink;c.globalAlpha=.39;c.lineWidth=1.16;c.stroke()
  }
  let count=0
  c.beginPath()
  for(const [x,y,u,v] of m.grid){
    c.moveTo(x,y);c.lineTo(u,v)
    if(++count===8192){stroke();c.beginPath();count=0}
  }
  if(count)stroke()
  c.restore()
}

export function drawScale(c,m,p,frame){
  const {length,miles,hexMiles}=m.ruler
  const distance=Number(miles.toPrecision(6))+' mi'
  const caption=hexMiles+' mi / hex'
  c.save()
  const margin=frame?36:16
  const w=Math.max(165,length+32)
  const bottom=m.height-margin,right=m.width-margin
  // Favor the bottom right but slide toward clear water before obscuring
  // coast, towns or names. Leave room on the left for the compass.
  let left=right-w,best=Infinity
  if(m.sea){
    for(let x=left;x>=(frame?178:margin);x-=24){
      const inside=({x:u,y:v},pad=8)=>v>=bottom-69-pad&&v<=bottom+pad&&u>=x-pad&&u<=x+w+pad
      let cost=0
      for(const ring of m.sea)if(ring.some(a=>inside(a)))cost+=20
      for(const a of m.places)if(inside(a,26))cost+=40
      for(const a of m.labels)if(inside(a,35))cost+=60
      for(const a of m.marks)if(inside(a))cost+=1
      if(cost<best){best=cost;left=x}
      if(!cost)break
    }
  }
  c.translate(left+w/2,bottom-24)
  c.fillStyle=p.paper;c.strokeStyle=p.frame??p.ink;c.lineWidth=1
  c.fillRect(-w/2,-46,w,69)
  c.strokeRect(-w/2,-46,w,69)
  c.fillStyle=p.frame??p.ink;c.font='600 18px Fraunces,Georgia,serif'
  c.textAlign='left';c.fillText('0',-length/2,-21)
  c.textAlign='right';c.fillText(distance,length/2,-21)
  c.textAlign='center';c.fillText(caption,0,15,w-14)
  c.lineWidth=1.5;c.strokeRect(-length/2,-15,length,9)
  for(let i=0;i<4;i+=2)c.fillRect(-length/2+i*length/4,-15,length/4,9)
  c.restore()
  return {left,right:left+w,top:bottom-70}
}

// Leave room for enlarged lettering on the plate, including mixed sizes,
// the frame and the scale bar. Positions stay in logical export units.
export function placeLettering(c,m,frame,bar,ink=false){
  const used=[],pad=ink?(frame?30:6):(frame?24:5)
  const half=ink?19:14,step=ink?34:28
  return (label,natural)=>{
    const base=Math.max(1,Math.min(natural,m.width-2*pad,ink?520:430))
    const k=Math.min(letteringScale(c,label),(m.width-2*pad)/base,(m.height-2*pad)/(2*half))
    const w=base*k,h=half*k
    const x=clamp(label.x,w/2+pad,m.width-w/2-pad)
    const nearBar=bar&&x+w/2>bar.left-6&&x-w/2<bar.right+6
    const maxY=nearBar?bar.top-h-6:m.height-pad-h
    let y
    for(const i of [0,-1,1,-2,2]){
      y=clamp(label.y+i*step*k,pad+h,maxY)
      if(!used.some(b=>Math.abs(b.y-y)<(step-1)*(b.k+k)/2&&Math.abs(b.x-x)<(b.w+w)/2+9))break
    }
    used.push({x,y,w,k})
    return {x,y,k,base}
  }
}
