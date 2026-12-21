export const catalog={
  stone:{id:5855,faces:1370,aspect:296.8/300.6,relief:.039},
  snow:{id:5661,faces:1896,aspect:296.8/300.6,relief:.055},
  dirt:{id:5945,faces:32,aspect:300/300.3,relief:.034},
  gravel:{id:6650,faces:164,aspect:394.6/320.4,relief:.059}
}
export const kitCatalog={...catalog,gate:{id:6197,faces:2210}}
const check=ok=>{if(!ok)throw Error('Invalid bundled road or gate geometry')}
export function unpackTile(buffer){
  const raw=new Uint16Array(buffer),[source,n]=raw
  const kind=Object.keys(kitCatalog).find(k=>kitCatalog[k].id===source)
  check(kind&&n%3===0&&n>0&&raw.length===2+n+kitCatalog[kind].faces*3)
  const xyz=raw.slice(2,2+n),tri=raw.slice(2+n)
  check(tri.every(i=>i<n/3))
  return {source,kind,xyz,tri}
}

export function loadKit(packed){
  const kit={}
  for(const item of packed){
    const tile=unpackTile(Uint8Array.from(atob(item),c=>c.charCodeAt(0)).buffer)
    check(!kit[tile.kind])
    kit[tile.kind]=tile
  }
  check(Object.keys(kitCatalog).every(kind=>kit[kind]))
  return Object.freeze(kit)
}
