import {kitCatalog} from '../../dist/path-models.js'

// Read static Fairway exports at build time. Identify renamed files by
// triangle count and verify the mesh proportions before packing.
const check=ok=>{if(!ok)throw Error('Unexpected Fairway GLB geometry')}
export function readTile(buffer){
  const view=new DataView(buffer)
  check(view.byteLength>=28&&view.getUint32(0,true)===0x46546c67&&view.getUint32(4,true)===2)
  const size=view.getUint32(12,true),start=28+size
  check(size<2e6&&start<=buffer.byteLength&&view.getUint32(start-4,true)===0x004e4942)
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,size)))
  function data(index,type){
    const a=doc.accessors[index],chunk=doc.bufferViews[a.bufferView]
    const Type=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType]
    const dim=type==='VEC3'?3:1
    check(Type&&a.type===type&&a.count>0&&a.count<=7000&&chunk.buffer===0&&(!chunk.byteStride||chunk.byteStride===dim*Type.BYTES_PER_ELEMENT))
    const offset=(chunk.byteOffset??0)+(a.byteOffset??0)
    check(offset>=0&&Number.isSafeInteger(offset))
    return new Type(buffer,start+offset,dim*a.count)
  }
  const pieces=doc.meshes.flatMap(m=>m.primitives)
  check(pieces.length>0&&pieces.length<24)
  const vertices=[],faces=[]
  for(const p of pieces){
    check((p.mode??4)===4)
    const coords=data(p.attributes.POSITION,'VEC3')
    check(coords instanceof Float32Array&&coords.every(Number.isFinite))
    const indices=p.indices===undefined?Array.from({length:coords.length/3},(_,i)=>i):data(p.indices,'SCALAR')
    check(indices.length%3===0&&indices.every(i=>Number.isInteger(i)&&i>=0&&3*i<coords.length))
    for(const i of indices)faces.push(i+vertices.length/3)
    vertices.push(...coords)
    check(faces.length<=7000&&vertices.length<=21000)
  }
  const kind=Object.keys(kitCatalog).find(k=>kitCatalog[k].faces*3===faces.length)
  check(kind)
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v)
  vertices.forEach((v,i)=>{lo[i%3]=Math.min(lo[i%3],v);hi[i%3]=Math.max(hi[i%3],v)})
  const extent=hi.map((v,i)=>v-lo[i])
  const axis=[0,1,2].sort((a,b)=>extent[a]-extent[b])
  const [small,medium,large]=axis
  const gate=kind==='gate'
  const y=gate?medium:small
  check(extent[small]>0&&extent[large]/extent[medium]<1.6&&
    (gate?Math.abs(extent[small]/extent[large]-.444)<.06:extent[small]<extent[medium]*.18))
  // Reuse vertices split at UV seams. Keep the original relief, normalized
  // across the brush. Hexgrove supplies the palette and terrain lighting.
  const xyz=[],tri=[],seen=new Map(),x=gate?large:kind==='gravel'?medium:y===0?1:0,z=3-x-y
  for(const i of faces){
    const vertex=[x,y,z].map(a=>Math.round(65535*(vertices[i*3+a]-lo[a])/extent[a]))
    const key=vertex.join(',')
    if(!seen.has(key)){seen.set(key,xyz.length/3);xyz.push(...vertex)}
    tri.push(seen.get(key))
  }
  return {kind,source:kitCatalog[kind].id,xyz:new Uint16Array(xyz),tri:new Uint16Array(tri)}
}

// Pack only quantized terrain geometry. Exclude original files, materials,
// thumbnails, texture sheets and other source pack contents.
export function packTile({source,xyz,tri}){
  const out=new Uint16Array(2+xyz.length+tri.length)
  out.set([source,xyz.length]);out.set(xyz,2);out.set(tri,2+xyz.length)
  return out.buffer
}
