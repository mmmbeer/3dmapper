import * as T from './lib/three.module.min.js'

// Broken ledges, a grass cap and a tapered keel. Detached fragments share
// the parent transform, so an entire field needs just one draw call.
export function floatingRock(){
  const positions=[],colors=[]
  function face(a,b,c,tint){
    positions.push(...a,...b,...c)
    const color=new T.Color(tint)
    for(let j=0;j<3;j++)colors.push(color.r,color.g,color.b)
  }
  function shard(x,y,z,size,n){
    const at=(u,v,w)=>[x+u*size,y+v*size,z+w*size]
    let last
    for(const [r,h,offset,tint] of [[.09,.09,.05,0x494359],[.32,.48,-.04,0x695f76],[.49,.79,0,0x93879a],[.43,.91,.01,0xb7afb3]]){
      const ring=Array.from({length:n},(_,i)=>{
        const a=i*2*Math.PI/n,d=r*(1+.12*Math.sin(i*13.5+h))
        return at(offset+d*Math.cos(a),h+.043*Math.sin(i*4+h),d*Math.sin(a))
      })
      for(let i=0;i<n;i++){
        const j=(i+1)%n
        if(last){
          face(last[i],ring[i],last[j],tint)
          face(last[j],ring[i],ring[j],i%3?tint:0x807990)
        }else face(ring[i],ring[j],at(.12,0,-.03),tint)
        if(h===.91)face(ring[i],at(.04,1,0),ring[j],size<1?0xbab3bb:i%3?0xacc878:0xd3df8d)
      }
      last=ring
    }
  }
  shard(.42,.15,-.02,.2,5)
  shard(-.39,.24,.15,.12,5)
  shard(.24,.05,.18,.08,4)
  // Draw the cap and keel last so the small shards stay behind them.
  shard(0,0,0,1,8)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

export function hover(mesh){
  if(!mesh)return
  mesh.layers.set(1)
  const matrix=mesh.instanceMatrix.setUsage(T.DynamicDrawUsage),data=matrix.array
  const bases=new Float32Array(mesh.count),phase=new Float32Array(mesh.count)
  for(let i=0;i<mesh.count;i++){
    bases[i]=data[i*16+13]
    phase[i]=data[i*16+12]*4+data[i*16+14]*7
  }
  const p=new T.Vector3()
  function visible(cam){
    for(let i=0;i<mesh.count;i++){
      p.fromArray(data,16*i+12).project(cam)
      if(Math.abs(p.z)<=1&&Math.abs(p.x)<1.15&&Math.abs(p.y)<1.25)return true
    }
    return false
  }
  function update(t){
    for(let i=0;i<mesh.count;i++){
      const j=16*i
      data[j+13]=bases[i]+.067*data[j+5]*Math.sin(t*.72+phase[i])
    }
    matrix.needsUpdate=true
  }
  return {visible,update}
}

// A soft occlusion patch keeps the air gap visible even with sun shadows
// disabled. Sample the ground once per edit, never during the bob animation.
const shade=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
  side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
export function rockShadows(group,part,height){
  if(!part)return
  const {count,matrices:m}=part,positions=[],colors=[],faces=[]
  function add(x,z,alpha){
    positions.push(x,height(x,z)+.008,z)
    colors.push(.023,.016,.055,alpha)
  }
  for(let j=0;j<count*16;j+=16){
    const x=m[j+12],z=m[j+14],r=Math.hypot(m[j],m[j+2])*.64
    const start=positions.length/3
    add(x,z,.41)
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,dx=r*Math.cos(a),dz=r*Math.sin(a)
      add(x+dx*.57,z+dz*.57,.27)
      add(x+dx,z+dz,0)
      const u=start+1+2*i,v=start+1+2*((i+1)%12)
      faces.push(start,v,u,u,v,u+1,v,v+1,u+1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  g.setIndex(faces)
  const patch=new T.Mesh(g,shade)
  patch.dispose=()=>g.dispose()
  group.add(patch)
}
