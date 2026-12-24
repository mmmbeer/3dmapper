import * as T from './lib/three.module.min.js'

// Clip a terrain face to the mouth in plan view. Keep the outer pieces
// at their exact interpolated heights and colors, including at grid seams.
function cut(face,edges,back){
  let inside=face
  const pieces=[]
  for(const side of edges){
    const inner=[],outer=[]
    let a=inside.at(-1),da=side(a)
    for(const b of inside){
      const db=side(b)
      if((da<0)!==(db<0)){
        const t=da/(da-db),cross=a.map((v,k)=>v+t*(b[k]-v))
        inner.push(cross)
        outer.push(cross)
      }
      ;(db<0?outer:inner).push(b)
      a=b;da=db
    }
    if(inner.length<3)return
    if(outer.length>=3)pieces.push(outer)
    inside=inner
  }
  // Join only rim edges to the dark interior. Shared triangle edges
  // inside the opening must not create partitions through the tunnel.
  for(let i=0;i<inside.length;i++){
    const a=inside[i],b=inside[(i+1)%inside.length]
    if(edges.some(side=>Math.abs(side(a))<1e-8&&Math.abs(side(b))<1e-8)){
      const shade=([x,y,z,r,g,b])=>[x,y,z,r*.29,g*.27,b*.29]
      pieces.push([shade(a),shade(b),back])
    }
  }
  return pieces
}

const outline=[[-.29,.38],[-.27,-.06],[-.12,-.34],[.09,-.39],[.26,-.12],[.29,.29],[.18,.41],[-.16,.44]]

// Only replace intersected triangles while a cave is visible. Keep the
// height field intact for picking, drainage, road planning and undo.
export function cutCaves(group,ground,roads,n){
  const changes=new Map(),step=64/n
  function visit(geometry,offset,edges,back){
    const index=geometry.index.array,{position,color}=geometry.attributes
    let edits=changes.get(geometry)
    const original=edits?.get(offset)
    function point(i){
      const k=index[offset+i]
      return [position.getX(k),position.getY(k),position.getZ(k),color.getX(k),color.getY(k),color.getZ(k)]
    }
    const faces=original?.faces??[[point(0),point(1),point(2)]]
    let changed=false
    const next=[]
    for(const face of faces){
      const pieces=cut(face,edges,back)
      if(pieces){next.push(...pieces);changed=true}
      else next.push(face)
    }
    if(!changed)return
    if(!edits)changes.set(geometry,edits=new Map())
    edits.set(offset,{faces:next,indices:index.slice(offset,offset+3)})
  }
  for(const mesh of group.children){
    if(mesh.name!=='cave')continue
    const m=mesh.instanceMatrix.array
    for(let i=0;i<mesh.count*16;i+=16){
      const x=m[i+12],z=m[i+14],w=Math.hypot(m[i],m[i+2])
      const rim=outline.map(([s,t])=>[x+s*m[i]+t*m[i+8],z+s*m[i+2]+t*m[i+10]])
      const edges=rim.map(([u,v],j)=>{
        const [a,b]=rim[(j+1)%rim.length]
        return p=>(a-u)*(p[2]-v)-(b-v)*(p[0]-u)
      })
      const back=[x-.16*m[i+8],m[i+13]-.1*w,z-.16*m[i+10],.002,.001,.004]
      const cell=u=>Math.floor((u+32)/step)
      const r=w*.4
      for(let j=cell(z-r);j<=cell(z+r);j++)for(let k=cell(x-r);k<=cell(x+r);k++){
        if(j<0||j>=n||k<0||k>=n)continue
        const id=j*n+k,start=roads?.patch.cache.get(id)
        const div=start===undefined?1:roads.patch.div
        const target=start===undefined?ground.geometry:roads.geometry
        const offset=start===undefined?id*6:start/((div+1)**2)*div*div*6
        for(let t=0;t<div*div*6;t+=3)visit(target,offset+t,edges,back)
      }
    }
  }
  if(!changes.size)return
  const xyz=[],rgb=[]
  for(const [geometry,edits] of changes){
    for(const [offset,{faces}] of edits){
      geometry.index.array.fill(0,offset,offset+3)
      for(const face of faces)for(let j=2;j<face.length;j++){
        for(const [x,y,z,r,g,b] of [face[0],face[j-1],face[j]]){
          xyz.push(x,y,z);rgb.push(r,g,b)
        }
      }
    }
    geometry.index.needsUpdate=true
  }
  const patch=new T.BufferGeometry()
  patch.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  patch.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  const mesh=new T.Mesh(patch,ground.material)
  mesh.name='Cave walls'
  mesh.receiveShadow=mesh.castShadow=true
  group.add(mesh)
  return ()=>{
    for(const [geometry,edits] of changes){
      for(const [offset,{indices}] of edits)geometry.index.array.set(indices,offset)
      geometry.index.needsUpdate=true
    }
    group.remove(mesh)
    patch.dispose()
  }
}
