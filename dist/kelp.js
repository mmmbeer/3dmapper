import * as T from './lib/three.module.min.js'
import {skyTint} from './sunlight.js'
import {clamp,noise,rand} from './world.js'

// Each form shares one indexed mesh across the map. The holdfast is at
// y=0, the highest blade at y=1. X and Z are fractions of the site's radius.
export const forms=[
  {name:'Ribbon kelp',palette:[0x489760,0x5ca459,0x40875b,0x74ad58],height:.57,width:1.05},
  {name:'Golden forks',palette:[0x9b873a,0xb79d3b,0xa6a23d,0xaaa849],height:.46,width:1.07},
  {name:'Giant kelp',palette:[0x4b8644,0x688f38,0x8ba442,0x588946],height:.97,width:.92},
  {name:'Ruffled blades',palette:[0x927443,0xa68a3f,0x978f36,0x859337],height:.71,width:.86},
  {name:'Floating canopy',palette:[0x789e3b,0x58963e,0x84a53b,0x97a847],height:1,width:1.18}
]

const tau=Math.PI*2
const radial=(a,r,y)=>[r*Math.cos(a),y,r*Math.sin(a)]
const offset=(p,a,r,y)=>[p[0]+r*Math.cos(a),p[1]+y,p[2]+r*Math.sin(a)]
export function kelpGeometry(kind){
  const xyz=[],rgb=[],idx=[]
  function vertex(p,shade=1,warm=0){
    const h=p[1]
    xyz.push(...p)
    rgb.push(shade*(.39+.82*h+warm),shade*(.49+.72*h+.26*warm),shade*(.62+.31*h))
    return xyz.length/3-1
  }
  // Twist the ribbon around its midrib. A folded blade keeps a lit face
  // when the camera looks along the narrow edge of the other face.
  function blade(path,angle,width,twist,fold=false,tone=1){
    const stride=fold?3:2
    for(let j=0;j<path.length;j++){
      const t=j/(path.length-1),a=angle+twist*t
      const p=path[j],w=width[j]
      const left=vertex(offset(p,a,-w,0),tone*.88)
      if(fold)vertex(offset(p,a+1.57,w*.34,.012*w),tone*1.12,.09)
      vertex(offset(p,a,w,0),tone)
      if(j)for(let i=left;i<left+stride-1;i++)idx.push(i-stride,i,i+1,i-stride,i+1,i+1-stride)
    }
  }
  function stalk(path,r){
    for(let i=0;i<path.length;i++){
      const n=xyz.length/3
      for(let j=0;j<3;j++)vertex(offset(path[i],tau*j/3,r,0),.75,.38)
      if(i)for(let j=0;j<3;j++){
        const a=n+j,b=n+(j+1)%3
        idx.push(a-3,a,b,a-3,b,b-3)
      }
    }
  }
  function bulb(p,r,h){
    const b=vertex(offset(p,0,0,-h),.92,.45),t=vertex(offset(p,0,0,h),1.2,.65)
    for(let j=0;j<4;j++)vertex(offset(p,tau*j/4,r,0),1.05,.54)
    for(let j=0;j<4;j++){
      const a=t+1+j,c=t+1+(j+1)%4
      idx.push(b,c,a,t,a,c)
    }
  }
  if(kind===0){
    // Compact rosettes of curling straps.
    for(let i=0;i<8;i++){
      const a=i*2.4,h=1-i*.074,reach=.17+.098*i
      const path=Array.from({length:7},(_,j)=>{
        const t=j/6
        return radial(a+.63*Math.sin(t*6+i),t*(reach+.105*Math.sin(9*t+i)),h*t)
      })
      blade(path,a+1.2,[.045,.13,.18,.23,.205,.15,.023],i%2?1.35:-1.65,false,.83+.08*(i%4))
    }
  }else if(kind===1){
    // Flat bifurcating fans with pairs of little floats.
    for(let i=0;i<4;i++){
      const a=i*2.4,h=1-.09*i
      const base=radial(a,.04,0),fork=radial(a,.36,.51*h),elbow=radial(a,.23,.33*h)
      blade([base,elbow,fork],a+1.35,[.065,.093,.075],.25)
      if(i%2===0)bulb(elbow,.115,.087)
      for(const side of [-1,1]){
        const b=a+side*.82,tip=offset(fork,b,.55,.49*h)
        const mid=offset(fork,b,.33,.25*h)
        blade([fork,mid,tip],b+1.6,[.068,.118,.064],side*.43,true)
        blade([mid,offset(mid,b+side*1.45,.24,.12*h),offset(mid,b+side*1.3,.32,.21*h)],b,[.046,.096,.026],side*.6)
      }
    }
  }else if(kind===2){
    // Long climbing stipe with staggered paddle blades.
    const path=Array.from({length:7},(_,j)=>[.13*Math.sin(j*1.48),j*.134,.048*j])
    stalk(path,.057)
    for(let i=0;i<9;i++){
      const j=1+i%6,a=i*2.4,h=.196+.055*Math.sin(i),p=path[j]
      const r=i===5?.55:.62+.1*Math.sin(i*5)
      blade([p,offset(p,a,.24,h*.58),offset(p,a,r*.74,h),offset(p,a+.25,r,h*.84)],a+.94,[.04,.18,.235,.02],1.18)
      if(i<4)bulb(offset(p,a,.14,h*.35),.138,.048)
    }
  }else if(kind===3){
    // Broad blades with a raised spine and alternating scalloped edges.
    for(let i=0;i<3;i++){
      const a=i*2.1,h=1-.13*i
      const path=Array.from({length:9},(_,j)=>{
        const t=j/8
        return radial(a+.52*Math.sin(7*t+i),t*(.48+.16*i+.14*Math.sin(8*t)),t*h)
      })
      blade(path,a+.8,[.037,.076,.27,.205,.33,.248,.364,.232,.03],1.61,true,.84+.13*i)
    }
  }else{
    // A buoyant crown spreads across the surface above a bare whip.
    const top=[-.11,.76,.08],neck=[-.19,.59,.04]
    stalk([[0,0,0],[.12,.23,-.08],neck,top],.052)
    bulb(top,.16,.063)
    for(let i=0;i<9;i++){
      const a=i*2.4,r=.73+.23*Math.sin(i*3.75),stem=i<7?top:neck
      const h=.15+.1*Math.cos(i*3.75)
      blade([stem,offset(stem,a,.19,h*.53),offset(stem,a+.33,r*.49,h*.75),
        offset(stem,a+.24,r*.74,h*.84),offset(stem,a-.17,r,h)],
        a+.93,[.036,.12,.15,.103,.016],1.26,false,.8+.08*(i%4))
    }
  }
  let high=0,reach=0
  for(let i=0;i<xyz.length;i+=3){
    high=Math.max(high,xyz[i+1])
    reach=Math.max(reach,Math.hypot(xyz[i],xyz[i+2]))
  }
  for(let i=0;i<xyz.length;i++)xyz[i]/=i%3===1?high:reach
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

// Patches of related plants cross hex borders. Local recruits mix into
// those stands, with low fans on the shelf and a taller canopy offshore.
export function kelpAt(w,x,z,depth,seed,j){
  const roll=i=>rand(j,i,seed+3817)
  const deep=clamp((depth-.21)/.39)
  const patch=noise(x*1.67,z*1.67,w.seed+213)
  const maturity=clamp(.7*noise(x*2.4,z*2.4,w.seed+834)+.3*roll(1))
  const pick=roll(2)
  const tall=pick<.17+.48*deep+.28*(maturity-.4)
  const band=patch+.4*(roll(4)-.5)
  let kind=tall?(patch+.36*(roll(3)-.5)>.55?4:2):
    band<.37?1:band>.62?3:0
  if(roll(5)<.17)kind=Math.floor(roll(6)*forms.length)
  const {height,width,palette}=forms[kind]
  const tint=clamp(.67*noise(x*1.1,z*1.1,w.seed+57)+.33*roll(7))
  return {kind,color:palette[Math.min(3,Math.floor(4*tint))],
    rise:height*clamp(.52+.51*maturity+.19*roll(8),.54,.99),
    width:width*(.78+.32*maturity+.22*roll(9)),aspect:.66+.34*roll(10)}
}

export function kelpMaterial(time){
  const mat=new T.MeshPhongMaterial({side:T.DoubleSide,depthWrite:false,vertexColors:true,flatShading:true,specular:0})
  mat.onBeforeCompile=s=>{
    s.uniforms.currentTime=time
    s.uniforms.skyTint=skyTint
    s.vertexShader='uniform float currentTime; varying float kelpDepth;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 root=instanceMatrix[3].xz;
      float speed=currentTime*1.18;
      float phase=speed+dot(root,vec2(1.83,2.32));
      float h=position.y;
      // Apply the common current in world space even on rotated instances.
      vec2 flow=vec2(.14+.26*sin(phase+h),.14*cos(.77*speed+dot(root,vec2(2.,-1.))));
      vec2 u=normalize(instanceMatrix[0].xz),v=normalize(instanceMatrix[2].xz);
      vec2 bend=vec2(dot(flow,u),dot(flow,v)*length(instanceMatrix[0].xz)/length(instanceMatrix[2].xz));
      transformed.xz+=h*h*bend+.065*h*position.zx*sin(phase*1.6+4.*position.x+5.*h);
      kelpDepth=-(instanceMatrix*vec4(transformed,1.)).y;`)
    s.fragmentShader='uniform vec3 skyTint; varying float kelpDepth;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      float haze=clamp(.055+kelpDepth*.83,.07,.63);
      outgoingLight=mix(outgoingLight,skyTint*vec3(.012,.31,.35),haze);
      #include <opaque_fragment>`)
  }
  return mat
}
