// A center hex of linear scale 1/sqrt(7) leaves six equal-area trapezoids.
// Local coordinates share the pointy-top orientation of the map.
const scale=1/Math.sqrt(7),apothem=Math.sqrt(3)/2
const ring=Array.from({length:6},(_,i)=>{
  const a=(i-.5)*Math.PI/3
  return [Math.cos(a),Math.sin(a)]
})
const core=ring.map(([x,z])=>[scale*x,scale*z])
export const segments=[core,...ring.map((p,i)=>{
  const j=(i+1)%6
  return [core[i],p,ring[j],core[j]]
})]
export const anchors=segments.map((_,i)=>{
  const a=(i-1)*Math.PI/3
  return i?[.61*Math.cos(a),.61*Math.sin(a)]:[0,0]
})
export function segmentAt(dx,dz){
  const x=Math.abs(dx),z=Math.abs(dz)
  if(Math.max(x,x*.5+z*apothem)<=scale*apothem)return 0
  return 1+(Math.round(Math.atan2(dz,dx)*3/Math.PI)+6)%6
}
export function localSegment(k,x,z){
  const [q,r]=k.split(',').map(Number)
  return segmentAt(x-Math.sqrt(3)*(q+r/2),z-r*1.5)
}
export const full=127
export const woods=f=>f?.forest?full^(f.gaps??0):f?.groves??0
export const segmentFields={1:'groves',2:'hills',3:'peaks',14:'pools'}
export const masks=[...Object.values(segmentFields),'gaps']
export function validSegments(base,f){
  for(const field of masks){
    const n=f[field]
    if(n!==undefined&&(!Number.isInteger(n)||n<1||n>full))return false
  }
  if(f.groves&&f.forest||f.gaps&&(!f.forest||f.gaps===full))return false
  if(f.hills&f.peaks||f.relief&&(1&(f.hills|f.peaks)))return false
  if(f.pools&&(base!==4||f.oasis||f.volcano||f.relief||f.pools&(f.hills|f.peaks)))return false
  return !(f.oasis&&(f.hills||f.peaks))
}
function set(f,field,n){
  if(n)f[field]=n
  else delete f[field]
}
export function changeSegment(base,f,id,remove,index){
  const bit=1<<index,field=segmentFields[id]
  if(!field||!Number.isInteger(index)||index<0||index>6)return {reason:'Choose a whole hex'}
  const large=index===0&&(id===14?f.oasis:f.relief===id)
  const present=id===1?woods(f)&bit:large||f[field]&bit
  if(remove&&!present)return {reason:'Feature absent'}
  if(!remove&&present)return {base,f,same:true}
  if(id===1){
    const mask=remove?woods(f)&~bit:woods(f)|bit
    // Keep the original tree distribution when cutting into an existing forest.
    if(f.forest){
      if(!mask)delete f.forest
      set(f,'gaps',mask?full^mask:0)
    }else set(f,'groves',mask)
  }else if(remove){
    if(large)delete f[id===14?'oasis':'relief']
    else set(f,field,f[field]&~bit)
  }else{
    if(f.volcano)return {reason:'Remove the volcano first'}
    if(id===14){
      if(base!==4||f.relief||f.oasis||bit&(f.hills|f.peaks))return {reason:'Choose flat desert'}
    }else{
      if(f.oasis||bit&f.pools)return {reason:'Remove the oasis first'}
      if(index===0)delete f.relief
      const other=id===2?'peaks':'hills'
      set(f,other,f[other]&~bit)
    }
    f[field]=(f[field]??0)|bit
  }
  return {base,f,same:false}
}

// Fade only the exposed edges of a painted patch. Two adjoining segments
// share their full tint, and the unpainted side remains untouched.
const borders=segments.map((poly,i)=>poly.map(([x,z],j)=>{
  const [u,v]=poly[(j+1)%poly.length],length=Math.hypot(u-x,v-z)
  const next=i?[(i+4)%6+1,-1,i%6+1,0][j]:j+1
  return {x,z,nx:(z-v)/length,nz:(u-x)/length,neighbor:next<0?0:1<<next}
}))
export function patchStrength(mask,i,x,z){
  let d=.15
  for(const edge of borders[i]){
    if(mask&edge.neighbor)continue
    d=Math.min(d,(x-edge.x)*edge.nx+(z-edge.z)*edge.nz)
  }
  const t=Math.max(0,d/.15)
  return t*t*(3-2*t)
}
