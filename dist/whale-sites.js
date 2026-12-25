import {center,gridCount,hex,inGrid,key,rand,mix} from './world.js'

// Every circuit passes through a Deep water cell. Check the whole swimming
// corridor against actual bed relief, islands, shelves and the map boundary.
function circuit(w,ctx,sea,anchor,a,major,minor){
  function clear(x,z){
    const [q,r]=hex(x,z),k=key(q,r),id=w.cells[k]??7
    return (id===7||id===18)&&!w.features?.[k]&&inGrid(w,q,r)&&
      sea.depth(x,z)>=.46&&sea.distance(x,z)>=2.32&&ctx.ocean(x,z)&&!sea.occupied(x,z,.32)
  }
  return swimLoop(anchor,a,major,minor,.34,clear)
}

// The initial point lies on the loop, so a selected habitat is always visited.
export function swimLoop(anchor,a,major,minor,width,clear){
  const c=Math.cos(a),s=Math.sin(a),p=[anchor[0]+s*minor,anchor[1]-c*minor]
  const path=[]
  let length=0
  for(let i=0;i<=108;i++){
    const t=i*Math.PI/54,u=major*Math.sin(t),v=minor*Math.cos(t)
    const x=p[0]+c*u-s*v,z=p[1]+s*u+c*v
    if(!clear(x,z))return
    const dx=major*Math.cos(t),dz=-minor*Math.sin(t),speed=Math.hypot(dx,dz)
    const tx=(c*dx-s*dz)/speed,tz=(s*dx+c*dz)/speed
    if(!clear(x-width*tz,z+width*tx)||!clear(x+width*tz,z-width*tx))return
    if(i)length+=Math.hypot(x-path[i-1].x,z-path[i-1].z)
    path.push({x,z,tx,tz,length})
  }
  return {p,path,length,reach:major+.64}
}

// Plan only during the idle survey. Limit both search time and density on
// large maps, including maps with many small disconnected patches of sea.
export function* whaleSites(w,ctx,sea,add){
  const pool=[],placed=[],limit=Math.ceil(gridCount(w.gridSize??'standard')/260)
  for(const k in w.cells)if(w.cells[k]===18){
    const [q,r]=k.split(',').map(Number)
    pool.push({q,r,priority:rand(q,r,w.seed+7870)})
  }
  pool.sort((a,b)=>a.priority-b.priority)
  let attempts=0
  for(const {q,r} of pool){
    const anchor=center(q,r)
    if(placed.some(([x,z])=>Math.hypot(x-anchor[0],z-anchor[1])<11))continue
    const roll=i=>rand(q,r,w.seed+7871+i)
    for(let i=0;i<3;i++){
      if(++attempts>96)return
      yield
      const angle=roll(0)*Math.PI*2+i*2.094
      const major=1.74+.46*roll(1)-.21*i
      const route=circuit(w,ctx,sea,anchor,angle,major,major*(.60+.18*roll(2)))
      if(!route)continue
      add('whale',route.p,0,{...route,period:21+roll(3)*9,speed:.21+.065*roll(4)})
      placed.push(route.p)
      if(placed.length>=limit)return
      break
    }
  }
}

// Travel by arc length so that tight turns don't change swimming speed.
export function track({path,length},distance){
  const d=(distance%length+length)%length
  let i=0,j=path.length-1
  while(j-i>1){
    const mid=(i+j)>>1
    if(path[mid].length<d)i=mid
    else j=mid
  }
  const a=path[i],b=path[j],t=(d-a.length)/(b.length-a.length)
  return {x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),yaw:Math.atan2(mix(a.tz,b.tz,t),mix(a.tx,b.tx,t))}
}
