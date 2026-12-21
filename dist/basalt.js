import * as T from './lib/three.module.min.js'
import {clamp,rand,mix} from './world.js'
import {smoke} from './volcanoes.js'

// Use the original water surface to define a bounded apron. Deposits
// never become new lava sources or move the next drainage calculation.
export function deposits(flows,pos,color,n,ocean,blocked){
  const step=64/n,vertices=new Map(),outlets=[]
  for(const flow of flows){
    const c=flow.at(-1).contact
    if(!c)continue
    const {x,z,dx,dz,seed}=c
    const roll=rand(Math.round(x*87),Math.round(z*87),seed)
    let length=0
    // At most 0.20 world units (one mesh step) beyond the first wet
    // sample. Most of the cooling front spreads along the waterline.
    if(c.sea)for(let j=1;j<=3+Math.floor(roll*2);j++){
      const u=x+j*.05*dx,v=z+j*.05*dz
      if(Math.max(Math.abs(u),Math.abs(v))>31.65||!ocean(u,v)||blocked(u,v))break
      length=j*.05
    }
    const outlet={...c,length,progress:-1,flow}
    outlets.push(outlet)
    if(!length)continue
    const col=Math.round((32+x)/step),row=Math.round((32+z)/step)
    for(let j=Math.max(0,row-3);j<=Math.min(n,row+3);j++)
    for(let i=Math.max(0,col-3);i<=Math.min(n,col+3);i++){
      const k=j*(n+1)+i,u=pos.getX(k),v=pos.getZ(k)
      const along=(u-x)*dx+(v-z)*dz,across=(v-z)*dx-(u-x)*dz
      if(along<-.15||along>length+.06||Math.abs(across)>.35)continue
      if(pos.getY(k)>.09||blocked(u,v)||(!ocean(u,v)&&along>.12))continue
      const jitter=rand(i,j,seed+818)
      const width=.243+.084*jitter
      const edge=Math.hypot(across/width,along/(length+.09))
      if(edge>=1)continue
      const start=clamp(edge-.24,0,.64)
      const lift=(.085+.074*jitter)*(1-.6*edge)*(1-.34*clamp(along/length))
      if(!vertices.has(k))vertices.set(k,{h:pos.getY(k),base:new T.Color().fromBufferAttribute(color,k),parts:[]})
      vertices.get(k).parts.push({outlet,start,lift})
    }
  }
  const rock=new T.Color('#38363b'),tint=new T.Color()
  function update(now){
    let changed=false
    for(const c of outlets){
      const progress=c.length&&c.since?clamp((now-c.since)/18000):1
      if(progress===c.progress)continue
      c.progress=progress
      changed=true
    }
    if(!changed)return false
    for(const [k,{h,base,parts}] of vertices){
      let top=h,amount=0
      for(const {outlet,start,lift} of parts){
        const f=clamp((outlet.progress-start)/.36)
        top=Math.max(top,lift*f)
        amount=Math.max(amount,f)
      }
      pos.setY(k,top)
      tint.copy(base).lerp(rock,amount)
      color.setXYZ(k,tint.r,tint.g,tint.b)
    }
    if(vertices.size)pos.needsUpdate=color.needsUpdate=true
    return true
  }
  function reset(){
    for(const [k,{h,base}] of vertices){
      pos.setY(k,h)
      color.setXYZ(k,base.r,base.g,base.b)
    }
  }
  return {outlets,update,reset,get growing(){return outlets.some(c=>c.progress<1)}}
}

const basalt=new T.DodecahedronGeometry(1,0)
const stone=new T.MeshPhongMaterial({color:0x24242b,specular:0x16151c,flatShading:true})
const melt=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{seconds:{value:0}},
  vertexShader:`
    varying vec2 flow;
    void main(){
      flow=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    uniform float seconds;
    varying vec2 flow;
    void main(){
      float d=flow.x-seconds*.072;
      float wave=.5+.5*sin(d*14.+sin(d*8.+flow.y)*1.3);
      float hot=smoothstep(.26,.95,wave);
      float edge=1.-smoothstep(.45,1.,abs(flow.y));
      vec3 ink=mix(vec3(.44,.016,.003),vec3(1.,.71,.085),hot);
      gl_FragColor=vec4(ink,edge*(.51+.45*hot));
      #include <colorspace_fragment>
    }`
})

// Sample both banks of each hot seam so it hugs the same triangles as
// the static cooled crust. Arc length keeps the pulses moving downhill.
function ribbons(group,paths,height){
  const xyz=[],uv=[],index=[]
  for(const path of paths){
    let run=0,prev
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)
      if(len<.001)continue
      const steps=Math.ceil(len/.032)
      for(let j=i===1?0:1;j<=steps;j++){
        const t=j/steps,x=mix(a.x,b.x,t),z=mix(a.z,b.z,t),h=height(x,z)
        if(prev)run+=Math.hypot(x-prev.x,z-prev.z,h-prev.h)
        const r=mix(a.width??b.width,b.width,t)*.31/len
        const k=xyz.length/3
        for(const side of [-1,1]){
          const u=x+side*r*dz,v=z-side*r*dx
          xyz.push(u,height(u,v)+.012,v)
          uv.push(run,side)
        }
        if(prev)index.push(k-2,k-1,k,k,k-1,k+1)
        prev={x,z,h}
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index)
  const mesh=new T.Mesh(g,melt)
  mesh.name='Moving lava'
  mesh.layers.set(1)
  mesh.renderOrder=-1
  group.add(mesh)
}

// The steam follows the advancing shore. Older rock stays in place.
export function volcanicEffects(group,flows,outlets,height){
  for(const m of group.children){
    if(m.isInstancedMesh)m.dispose()
    else m.geometry.dispose()
  }
  group.clear()
  if(!flows.length)return
  const fronts=[],extensions=new Map(),rocks=[]
  for(const c of outlets){
    const {x,z,dx,dz,seed}=c,length=c.length*c.progress
    const front={x:x+dx*length,z:z+dz*length,seed}
    fronts.push(front)
    if(length>.01)extensions.set(c.flow,[...c.flow,{...front,width:.108}])
    for(let i=0;i<6+Math.floor(length*13);i++){
      const along=i<6?(i-3)*.023:(i-6)/13
      const side=(i%2?1:-1)*(.05+.093*rand(i,6,seed))
      const u=x+dx*along-dz*side,v=z+dz*along+dx*side
      const size=.041+.057*rand(i,3,seed)
      rocks.push(new T.Matrix4().makeScale(size,size*(.58+.47*rand(i,9,seed)),size*.87)
        .setPosition(u,height(u,v)-.016,v))
    }
  }
  if(rocks.length){
    const mesh=new T.InstancedMesh(basalt,stone,rocks.length)
    mesh.name='Cooled basalt'
    rocks.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
    group.add(mesh)
  }
  const paths=flows.map(f=>extensions.get(f)??f)
  ribbons(group,paths,height)
  const steam=smoke(group,fronts,height,true)
  const v=new T.Vector3()
  return {
    visible(cam){
      return steam?.visible(cam)||paths.some(path=>path.some(({x,z})=>{
        v.set(x,height(x,z),z).project(cam)
        return v.z>=-1&&v.z<=1&&Math.abs(v.x)<1.1&&Math.abs(v.y)<1.1
      }))
    },
    update(seconds){melt.uniforms.seconds.value=seconds;steam?.update(seconds)}
  }
}
