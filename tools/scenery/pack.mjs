import fs from 'node:fs'
import {MeshoptSimplifier as M} from 'meshoptimizer'
await M.ready
const {models:ids,parts,budgets}=JSON.parse(fs.readFileSync('sources.json'))
const blobs=[],meta={}
for(const [name,n] of Object.entries(budgets)){
 const b=fs.readFileSync(process.argv[2]+'/'+name+'.raw'),v=b.readUInt32LE(),p=new Float32Array(b.buffer,b.byteOffset+4,v*3),c=new Float32Array(b.buffer,b.byteOffset+4+v*12,v*3)
 let idx=new Uint32Array(b.buffer,b.byteOffset+4+v*24,(b.byteLength-4-v*24)/4)
 if(idx.length>n*3)[idx]=M.simplifyWithAttributes(idx,p,3,c,3,[.08,.08,.08],null,n*3,.09,['stall','post'].includes(name)?[]:n>1100?['Prune']:['Permissive','Prune'])
 const [remap,count]=M.compactMesh(idx)
 const pos=new Int16Array(count*3),rgb=new Uint8Array(count*3)
 for(let i=0;i<v;i++)if(remap[i]<count)for(let j=0;j<3;j++){
    pos[remap[i]*3+j]=Math.round(32767*p[i*3+j])
    rgb[remap[i]*3+j]=Math.round(255*c[i*3+j])
 }
 const face=new Uint16Array(idx)
 const data=Buffer.concat([Buffer.from(pos.buffer),Buffer.from(face.buffer),Buffer.from(rgb.buffer),Buffer.alloc(count%2)])
 meta[name]={source:[name,...(parts[name]??[])].map(k=>ids[k]),vertices:count,faces:idx.length/3}
 blobs.push(data)
 console.log(name,count,idx.length/3)
}
const header=Buffer.from(JSON.stringify(meta)),size=Buffer.alloc(4)
size.writeUInt32LE(header.length)
fs.writeFileSync('../../dist/landscape.bin',Buffer.concat([size,header,Buffer.alloc(header.length%2),...blobs]))
