import {Vector3} from './lib/three.module.min.js'
import {center,root,bound,inGrid,hex} from './world.js'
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

// Three successive sides per hex draw each shared edge once. Project
// onto the sea-level plane, keeping the lattice straight over ridges.
export function hexLines(project,width,height,world){
  const lines=[]
  for(let r=-Math.floor(bound/1.5);r<=bound/1.5;r++){
    const reach=bound/root
    for(let q=Math.ceil(-reach-r/2);q<=reach-r/2;q++){
      if(!inGrid(world,q,r))continue
      const [x,z]=center(q,r)
      const corners=[[0,-1],[root/2,-.5],[root/2,.5],[0,1],[-root/2,.5],[-root/2,-.5]]
      for(let i=0;i<6;i++){
        const [u,v]=corners[i],[a,b]=corners[(i+1)%6]
        if(i>=3&&inGrid(world,...hex(x+u+a,z+v+b)))continue
        const p=project(x+u,z+v),t=project(x+a,z+b)
        if(!p.visible&&!t.visible)continue
        if(Math.min(p.x,t.x)>width||Math.max(p.x,t.x)<0||Math.min(p.y,t.y)>height||Math.max(p.y,t.y)<0)continue
        lines.push([p.x,p.y,t.x,t.y])
      }
    }
  }
  return lines
}

export function drawGrid(c,m,p,frame){
  c.save()
  if(frame){
    c.beginPath();c.rect(21,21,m.width-42,m.height-42);c.clip()
  }
  c.beginPath()
  for(const [x,y,u,v] of m.grid){
    c.moveTo(x,y);c.lineTo(u,v)
  }
  c.strokeStyle=p.paper;c.globalAlpha=.36;c.lineWidth=2.65;c.stroke()
  c.strokeStyle=p.grid??p.ink;c.globalAlpha=.39;c.lineWidth=1.16;c.stroke()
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
