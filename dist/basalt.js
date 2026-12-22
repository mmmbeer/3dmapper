import * as T from './lib/three.module.min.js'
import {clamp,rand,mix} from './world.js'
import {smoke} from './volcanoes.js'

// Use the original water surface to define a bounded apron. Deposits
// never become new lava sources or move the next drainage calculation.
export function deposits(flows,pos,color,n,ocean,blocked){
  const step=64/n,vertices=new Map(),outlets=[]
  function vertex(k){
    if(!vertices.has(k))vertices.set(k,{h:pos.getY(k),base:new T.Color().fromBufferAttribute(color,k),parts:[],char:0,crust:0})
    return vertices.get(k)
  }
  // Bake a soft scorch into dry terrain only. Combine overlapping reaches
  // by maximum heat so a bend or a junction never doubles the burn.
  for(const flow of flows){
    for(let m=2;m<flow.length;m++){
      const a=flow[m-1],b=flow[m],dx=b.x-a.x,dz=b.z-a.z
      const reach=b.width*.5+.26
      const left=Math.max(0,Math.ceil((32+Math.min(a.x,b.x)-reach)/step))
      const right=Math.min(n,Math.floor((32+Math.max(a.x,b.x)+reach)/step))
      const top=Math.max(0,Math.ceil((32+Math.min(a.z,b.z)-reach)/step))
      const bottom=Math.min(n,Math.floor((32+Math.max(a.z,b.z)+reach)/step))
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const k=j*(n+1)+i,u=pos.getX(k),v=pos.getZ(k)
        if(pos.getY(k)<=.001||blocked(u,v))continue
        const t=clamp(((u-a.x)*dx+(v-a.z)*dz)/(dx*dx+dz*dz||1))
        const x=a.x+dx*t,z=a.z+dz*t
        const dist=Math.hypot(u-x,v-z)-b.width*.5
        if(dist>=.26||blocked((x+u)/2,(z+v)/2))continue
        const f=clamp(1-dist/(.18+.08*rand(i,j,617)))
        if(!f)continue
        const point=vertex(k)
        point.char=Math.max(point.char,f*f*(3-2*f)*(.48+.17*b.heat))
      }
    }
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
    const col=Math.round((32+x)/step),row=Math.round((32+z)/step)
    for(let j=Math.max(0,row-3);j<=Math.min(n,row+3);j++)
    for(let i=Math.max(0,col-3);i<=Math.min(n,col+3);i++){
      const k=j*(n+1)+i,u=pos.getX(k),v=pos.getZ(k)
      const along=(u-x)*dx+(v-z)*dz,across=(v-z)*dx-(u-x)*dz
      // Fresh water gets a fan of cooled basalt on the approach bank.
      // Do not raise the mesh or plug a channel with new land.
      if(!c.sea){
        if(along>0||pos.getY(k)<=.001||blocked(u,v))continue
        const radius=.25+.065*rand(i,j,seed+818)
        const d=Math.hypot((along+.085)/.255,across/radius)
        if(d>=1||blocked((x+u)/2,(z+v)/2))continue
        const point=vertex(k)
        point.crust=Math.max(point.crust,clamp((1-d)*2.7))
        continue
      }
      if(!length)continue
      if(along<-.15||along>length+.06||Math.abs(across)>.35)continue
      if(pos.getY(k)>.09||blocked(u,v)||(!ocean(u,v)&&along>.12))continue
      const jitter=rand(i,j,seed+818)
      const width=.243+.084*jitter
      const edge=Math.hypot(across/width,along/(length+.09))
      if(edge>=1)continue
      const start=clamp(edge-.24,0,.64)
      const lift=(.085+.074*jitter)*(1-.6*edge)*(1-.34*clamp(along/length))
      vertex(k).parts.push({outlet,start,lift})
    }
  }
  const rock=new T.Color('#302e34'),burn=new T.Color('#502c20'),tint=new T.Color()
  let first=true
  function update(now){
    const initial=first
    let changed=initial&&vertices.size>0
    first=false
    for(const c of outlets){
      const progress=c.length&&c.since?clamp((now-c.since)/18000):1
      if(progress===c.progress)continue
      c.progress=progress
      changed=true
    }
    if(!changed)return false
    for(const [k,{h,base,parts,char,crust}] of vertices){
      if(!initial&&!parts.length)continue
      let top=h,amount=crust
      for(const {outlet,start,lift} of parts){
        const f=clamp((outlet.progress-start)/.36)
        top=Math.max(top,lift*f)
        amount=Math.max(amount,f)
      }
      pos.setY(k,top)
      tint.copy(base).lerp(burn,char).lerp(rock,amount)
      color.setXYZ(k,tint.r,tint.g,tint.b)
    }
    if(vertices.size)pos.needsUpdate=color.needsUpdate=true
    return true
  }
  function reset(){
    first=true
    if(vertices.size)pos.needsUpdate=color.needsUpdate=true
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

// Pool coordinates run from the vent to its shoreline, independently
// of the terrain grid and the size of the cone.
const magma=new T.ShaderMaterial({
  depthWrite:false,uniforms:melt.uniforms,
  vertexShader:`
    varying vec2 p;
    varying float phase;
    void main(){
      p=uv;
      phase=position.x*.57+position.z*.31;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    uniform float seconds;
    varying vec2 p;
    varying float phase;
    void main(){
      float t=seconds*.66+phase;
      vec2 q=p+.11*sin(p.yx*5.+vec2(t,-t));
      float fold=sin(q.x*9.+t)*cos(q.y*8.-t)+.36*sin(dot(q,vec2(19.,13.))+t);
      float heat=smoothstep(-.68,.87,fold+.35-length(p)*.37);
      vec3 lava=mix(vec3(.64,.022,.002),vec3(1.,.78,.09),heat);
      lava=mix(lava,vec3(.35,.008,.001),smoothstep(.64,.96,length(p)+.065*fold));
      gl_FragColor=vec4(lava,1.);
      #include <colorspace_fragment>
    }`
})
const cinder=new T.Color(0x8e321c)
const scoria=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0x171318})
function lavaLakes(group,vents,flows,height){
  const xyz=[],uv=[],wall=[],tints=[],count=32
  const outlets=new Map()
  for(const [vent,next] of flows){
    const key=vent.x+','+vent.z
    if(!outlets.has(key))outlets.set(key,[])
    outlets.get(key).push(Math.atan2(next.z-vent.z,next.x-vent.x))
  }
  for(const {x,z,level,radius,floor,seed} of vents){
    const exits=outlets.get(x+','+z)??[]
    const ring=[]
    // Break up the rim at several scales. Both sides of the shoreline
    // share vertices so the animated surface meets the static rock.
    const phase=rand(seed,3,7)*Math.PI*2
    for(let i=0;i<count;i++){
      const a=i*Math.PI*2/count+phase
      const d=.9+.048*Math.sin(3*a+phase)+.028*Math.cos(5*a-phase)+.042*(rand(i,4,seed)-.5)
      const at=r=>[x+r*Math.cos(a),z+r*Math.sin(a)]
      const [u,v]=at(floor*d),[m,n]=at(radius*(.78+.07*rand(i,5,seed)))
      const [p,q]=at(radius*(1.01+.12*rand(i,7,seed)))
      const gap=exits.some(b=>Math.cos(a-b)>.965)
      const top=gap?height(m,n)-.035:Math.max(height(m,n),level+.026)+.012+.04*rand(i,6,seed)
      ring.push({shore:[u,level,v],crest:[m,top,n],foot:[p,height(p,q)-.036,q],
        uv:[Math.cos(a),Math.sin(a)],rock:new T.Color(0x625958).multiplyScalar(.68+.53*rand(i,2,seed))})
    }
    for(let i=0;i<count;i++){
      const a=ring[i],b=ring[(i+1)%count]
      xyz.push(x,level,z,...b.shore,...a.shore)
      uv.push(0,0,...b.uv,...a.uv)
      for(const [inner,outer] of [['shore','crest'],['crest','foot']]){
        for(const [point,k] of [[a,inner],[b,inner],[a,outer],[a,outer],[b,inner],[b,outer]]){
          wall.push(...point[k])
          const c=k==='shore'?cinder:point.rock
          tints.push(c.r,c.g,c.b)
        }
      }
    }
  }
  const rim=new T.BufferGeometry()
  rim.setAttribute('position',new T.Float32BufferAttribute(wall,3))
  rim.setAttribute('color',new T.Float32BufferAttribute(tints,3))
  rim.computeVertexNormals()
  const lip=new T.Mesh(rim,scoria)
  lip.name='Caldera rim'
  group.add(lip)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const mesh=new T.Mesh(g,magma)
  mesh.name='Caldera lava'
  mesh.layers.set(1)
  group.add(mesh)
}

// Sample both banks of each hot seam so it hugs the same triangles as
// the static cooled crust. Arc length keeps the pulses moving downhill.
function ribbons(group,paths,height){
  const xyz=[],uv=[],index=[]
  for(const path of paths){
    let run=0,prev
    const contact=path.at(-1).contact
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)
      if(len<.001)continue
      const steps=Math.ceil(len/.032)
      for(let j=i===1?0:1;j<=steps;j++){
        const t=j/steps,x=mix(a.x,b.x,t),z=mix(a.z,b.z,t),h=height(x,z)
        if(prev){
          const ds=Math.hypot(x-prev.x,z-prev.z),drop=Math.max(0,prev.h-h)
          // The same pulse traverses a steep reach faster than a flat.
          run+=Math.hypot(ds,drop)/(.68+1.15*clamp(drop/(ds+.0001)))
        }
        const glow=contact&&!contact.sea?clamp((Math.hypot(x-contact.x,z-contact.z)-.06)/.14):1
        const r=mix(a.width??b.width,b.width,t)*.31*glow/len
        const k=xyz.length/3
        for(const side of [-1,1]){
          const u=x+side*r*dz,v=z-side*r*dx
          const surface=Math.max(height(u,v),a.level??-Infinity)
          xyz.push(u,surface+.012,v)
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
export function volcanicEffects(group,flows,outlets,height,vents=[]){
  for(const m of group.children){
    if(m.isInstancedMesh)m.dispose()
    else m.geometry.dispose()
  }
  group.clear()
  if(!flows.length&&!vents.length)return
  if(vents.length)lavaLakes(group,vents,flows,height)
  const fronts=[],extensions=new Map(),rocks=[]
  for(const c of outlets){
    const {x,z,dx,dz,seed}=c,length=c.length*c.progress
    const front={x:x+dx*length,z:z+dz*length,seed}
    fronts.push(front)
    if(length>.01)extensions.set(c.flow,[...c.flow,{...front,width:.108}])
    for(let i=0;i<6+Math.floor(length*13);i++){
      const along=c.sea?(i<6?(i-3)*.023:(i-6)/13):-.055-.021*i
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
  if(paths.length)ribbons(group,paths,height)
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
