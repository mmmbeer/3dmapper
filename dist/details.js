import {symbolScale} from './scale.js'
import * as T from './lib/three.module.min.js'
import {distance,bearing,offset} from './landmarks.js'

function arch(){
  const s=new T.Shape()
  s.moveTo(-.5,0)
  s.lineTo(-.5,1)
  s.lineTo(.5,1)
  s.lineTo(.5,0)
  s.lineTo(.36,0)
  s.lineTo(.36,.39)
  s.bezierCurveTo(.36,.89,-.36,.89,-.36,.39)
  s.lineTo(-.36,0)
  s.closePath()
  return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false,curveSegments:10}).translate(0,0,-.5)
}
function hull(){
  const s=new T.Shape()
  s.moveTo(-.5,0)
  for(const p of [[-.34,-.43],[.13,-.5],[.36,-.32],[.5,0],[.36,.32],[.13,.5],[-.34,.43]])s.lineTo(...p)
  s.closePath()
  return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false}).rotateX(-Math.PI/2)
}
function sail(sign){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0, 1,.08,0, .29,.36,.19,
    1,.08,0, 0,1,0, .29,.36,.19,
    0,1,0, 0,0,0, .29,.36,.19
  ],3))
  g.scale(sign,1,1)
  g.computeVertexNormals()
  return g
}
export const sceneryShapes={arch:arch(),hull:hull(),sail:sail(1),mainSail:sail(-1)}
export function details(plan,height,place,mills=[],models){
  for(const {p,q,stronghold} of plan.gates??[]){
    const a=-bearing(p,q),x=(p[0]+q[0])/2,z=(p[1]+q[1])/2
    const y=Math.max(height(...p),height(...q),height(x,z)),w=distance(p,q)
    const scale=stronghold?symbolScale:1
    const base=Math.min(height(...p),height(...q),height(x,z))-.018*scale
    const h=y-base+.12*scale
    if(models?.gate){
      place('gate',stronghold==='Fort'?0xc09d79:0xffffff,x,base,z,w+.034*scale,h+(stronghold==='Castle'?.045:stronghold==='Fort'?-.012:.018)*scale,.068*scale,a)
      continue
    }
    place('arch',0xd5cbbb,x,base,z,w,h,.052,a)
    if(models?.wall)place('wall',0xffffff,x,y+.088,z,w+.004,.059,.054,a)
    else place('cube',0xc6bba7,x,y+.127,z,w+.008,.026,.056,a)
    place('cube',0xa63728,x,y+.108,z,.018,.027,.058,a)
    place('cube',0xe9ba63,x,y+.116,z,.022,.005,.061,a)
  }
  for(const {base,end,boat,angle,kind,width} of plan.ports??[]){
    const river=kind==='river',sea=kind==='sea'
    const a=bearing(base,end),len=distance(base,end),deck=river?.055:.082
    const count=Math.max(3,Math.ceil(len/.032))
    const level=t=>height(...base)*(1-t)+height(...end)*t+.023
    for(let i=0;i<count;i++){
      const t=(i+.5)/count,p=offset(base,a,len*t)
      place('cube',i%2?0xc7884d:0xe0aa68,p[0],level(t),p[1],deck,.013,len/count*.95,Math.PI/2-a,0,level((i+1)/count)-level(i/count))
      if(i%3===0||i===count-1)for(const side of [-1,1]){
        const [x,z]=offset(p,a+Math.PI/2,deck*.47*side),y=level(t)
        const h=Math.max(.065,y-height(x,z)+.047)
        place('trunk',0x70402a,x,y+.028-h/2,z,.008,h,.008)
        place('trunk',0xffda9a,x,y+.029,z,.009,.006,.009)
      }
    }
    const l=river?Math.min(.143,width*1.48):sea?.243:.187
    const b=river?Math.min(l*.33,width*.44):l*.39
    const y=height(...boat)+.005
    function part(shape,tint,u,v,h,w,sy,d){
      const [x,z]=offset(offset(boat,angle,u*l),angle+Math.PI/2,v*b)
      place(shape,tint,x,y+h*l,z,w*l,sy*l,d*b,-angle)
    }
    part('hull',0x623227,0,0,-.045,1,.146,1)
    part('hull',0xf7c579,0,0,.092,1.02,.031,1.03)
    part('hull',0x9a5933,0,0,.121,.89,.009,.78)
    if(river){
      for(const u of [-.24,.06,.28])part('cube',0xf8d898,u,0,.14,.078,.035,.76)
    }else{
      part('cube',0x5a3626,.02,0,.57,.036,.94,.09)
      part('mainSail',0xfff5cd,0,0,.24,.46,.67,1.5)
      part('sail',sea?0xe4593c:0xffad4c,.05,0,.24,.38,.54,.94)
      part('mainSail',0xda3625,.02,0,.93,.25,.115,.21)
      part('cube',0xf2b555,-.23,0,.214,.53,.027,.08)
    }
  }
  for(const {role,p:[x,z],size:s,angle:a,tint,high,low,halfW,halfD} of [...plan.lots,...(plan.farms??[])]){
    const y=high??height(x,z)
    if(high-low>.006){
      place('cube',0x96806b,x,(high+low)/2-.003,z,halfW*1.82,high-low+.006,halfD*1.82,a)
    }
    if(role==='camp'){
      for(const side of [-1,1]){
        const X=x+.2*s*side,Z=z-.09*s*side
        place('roof',side===1?0xc55137:0xffdb93,X,height(X,Z)+.139*s,Z,.284*s,.39*s,.28*s,a)
      }
      place('crag',0x685447,x,y,z+.24*s,.134*s,.065*s,.112*s)
      place('pine',0xff8724,x,y+.114*s,z+.24*s,.079*s,.185*s,.079*s)
    }else if(role==='mill'){
      const X=x+.324*s*Math.sin(a),Z=z+.324*s*Math.cos(a)
      place('trunk',0xf5d7a2,x,y+.33*s,z,.24*s,.82*s,.24*s,a)
      place('trunk',0x9e6848,x,y+.063*s,z,.247*s,.13*s,.247*s,a)
      place('millCap',0x9e3623,x,y+.89*s,z,.26*s,.34*s,.26*s,a)
      place('cube',0x653e2f,x+.225*s*Math.sin(a),y+.121*s,z+.225*s*Math.cos(a),.105*s,.255*s,.042*s,a)
      place('cube',0x694431,x+.23*s*Math.sin(a),y+.64*s,z+.23*s*Math.cos(a),.065*s,.065*s,.22*s,a)
      mills.push({x:X,y:y+.64*s,z:Z,angle:a,size:s,tint})
      place('rock',0x784336,X,y+.64*s,Z,.083*s,.083*s,.083*s)
    }
  }
}
