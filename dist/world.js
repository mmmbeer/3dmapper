// Pointy-top hexes, axial coordinates. The saved model consists of brush
// decisions and strokes only. All geometry can be rebuilt from this data.
export const root=Math.sqrt(3), span=64, bound=30
export const roadKinds=['dirt','stone','cart','trail']
import {biomes,settlementSizes} from './biomes.js'
export {biomes}
export function hex(x,z){
  const y=z/1.5,u=x/root-y/2,v=-u-y
  let q=Math.round(u),r=Math.round(y),s=Math.round(v)
  const a=Math.abs(q-u),b=Math.abs(r-y),c=Math.abs(s-v)
  if(a>b && a>c)q=-r-s
  else if(b>c)r=-q-s
  return [q,r]
}
export const center=(q,r)=>[root*(q+r/2),r*1.5]
export const key=(q,r)=>q+','+r
export function brush(q,r,radius){
  const out=[]
  for(let i=-radius;i<=radius;i++)for(let j=-radius;j<=radius;j++){
    if(Math.abs(i+j)>radius)continue
    const [x,z]=center(q+i,r+j)
    if(Math.max(Math.abs(x),Math.abs(z))<=bound)out.push([q+i,r+j])
  }
  return out
}
export function rand(a,b,c){
  let v=Math.imul(a,1597334677)^Math.imul(b,3812015801)^Math.imul(c,2798796415)
  v=Math.imul(v^v>>>16,2146121005)
  v=Math.imul(v^v>>>15,2221713035)
  return ((v^v>>>16)>>>0)/4294967296
}
export const mix=(a,b,f)=>a+(b-a)*f
export const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n))
export function noise(x,z,k){
  const i=Math.floor(x),j=Math.floor(z)
  let a=x-i,b=z-j
  a=a*a*(3-2*a);b=b*b*(3-2*b)
  return mix(mix(rand(i,j,k),rand(i+1,j,k),a),mix(rand(i,j+1,k),rand(i+1,j+1,k),a),b)
}
export function generate(seed=931,mode='example'){
  const world={version:1,name:mode==='example'?'Emerald Reach':'Untitled map',seed,cells:{},paths:[],villages:mode==='example'?[[3.8,.2,'City',true],[-5.4,1.74,'Town',false],[7.1,-1.46,'Village',false]]:[]}
  if(mode==='blank')return world
  for(let r=-20;r<=20;r++)for(let q=-30;q<=30;q++){
    const [x,z]=center(q,r)
    if(Math.max(Math.abs(x),Math.abs(z))>bound)continue
    const n=(s,k)=>noise(x/s,z/s,seed+k)
    const inOval=(a,b,w,h)=>Math.hypot((x-a)/w,(z-b)/h)
    let id=7
    if(mode==='example'){
      const shore=Math.min(inOval(-1,-1,11.3,8.6),inOval(7,-2,6.7,5.2),inOval(-8,1,5,4.8),inOval(4,4,5.5,4),inOval(-5,6,3.3,3.3),inOval(-6,-6,4.8,3.8))
      if(shore +.34*(n(2.6,12)-.5)+.17*(n(4.2,11)-.5)<1 && inOval(10,2,3,2.4)>.94 && inOval(-11,-3,2.6,2.3)>1){
        id=0
        if(n(4,4)>.64)id=2
        if(Math.min(inOval(-6,-2.7,3.7,3.8),inOval(-9,2,2.8,2.8),inOval(6,-3.6,3.3,3.1),inOval(4.8,4.1,2.25,2.8),inOval(-4,6,2,1.75))<.86+n(2.7,2)*.57)id=1
        if(inOval(10,-3,3.4,3.9)<1)id=4
        if(inOval(-.7,-5,5.7,3.3)<1.02)id=2
        if(inOval(-1,-5,4.9,2.6)<1.02||inOval(7,4.2,1.9,2.1)<1||inOval(-9.5,-.5,1.9,1.65)<1)id=3
        if(inOval(-1,8,2.7,2)<1||inOval(-4,-.9,1.55,1.6)<1)id=7
      }
      if(inOval(-12,7,1.66,1.45)<1||inOval(11,6,1.8,1.6)<1||inOval(15,2,1,1)<1)id=n(3,1)>.6?1:0
      if(inOval(1,1.2,2.2,2.6)<1||inOval(-5,2.5,2,1.7)<1)id=0
    }else{
      // Independent weather fields allow warm highlands and cool lowlands.
      const arch=mode==='archipelago'
      const coast=arch ? inOval(0,0,17,12)+1.53*(n(3.7,4)-.33)+.42*(n(2,5)-.5) :
        inOval(0,0,12,9)+.85*(n(4,4)-.5)+.4*(n(2,5)-.5)
      if(coast<1){
        const height=n(4.5,2),wet=n(5.3,7),heat=clamp(.53+z*.032+.62*(n(7,3)-.5)-.34*(height-.5))
        if(height>.79)id=heat<.26?5:3
        else if(heat<.29)id=wet>.44&&height>.4?10:12
        else if(wet<.32&&heat>.42)id=height>.55?9:n(2,15)>.77?14:4
        else if(height>.6)id=wet>.45?8:2
        else if(wet>.64)id=height<.22?6:heat>.56?11:1
        else id=height<.23&&wet>.49?13:heat>.67?21:wet>.52?1:0
      }
    }
    if(id!==7)world.cells[key(q,r)]=id
  }
  // Resolve coast from a snapshot so the order of cells cannot grow land.
  const land=new Set(Object.keys(world.cells))
  for(let r=-11;r<=11;r++)for(let q=-16;q<=16;q++){
    const [x,z]=center(q,r),k=key(q,r)
    const n=(s,i)=>noise(x/s,z/s,seed+i)
    const neighbors=brush(q,r,1).filter(p=>land.has(key(...p))).length
    let id=world.cells[k]
    if(id===undefined){
      if(neighbors)id=z>1&&n(3,43)>.59?20:19
      else if(Math.hypot(x,z)<(mode==='archipelago'?19:15)&&n(2.4,44)>.84)id=17
      else if(Math.hypot(x,z)<21&&n(6,42)>.48)id=18
    }else if(mode==='example'){
      if(id===1)id=z>2.8?11:z< -4?10:n(3,8)>.56?8:1
      else if(id===4)id=x>10.7?9:4
      else if(id===2&&z< -6)id=12
      if(neighbors<6&&x< -7&&z<1)id=15
      else if(neighbors<6&&z>4&&x>5)id=16
    }else if(neighbors===1)id=17
    else if(neighbors<6&&n(4,121)>.57)id=n(3,39)>.47?15:16
    if(id!==undefined)world.cells[k]=id
  }
  if(mode==='example'){
    Object.assign(world.cells,{'7,-2':14,'-1,3':13,'-2,3':13,'4,4':16,'5,4':17,'6,4':20,'5,5':20,'-7,4':17,'2,-5':10})
    function add(type,width,...points){world.paths.push({type,width,points})}
    add('River',.36,[0,-4],[-.6,-2.5],[-.2,-1.7],[1,-.8],[.3,.5],[-.9,1.2],[-1,2.1],[.15,2.95],[1,3.55],[1,4.5],[.25,5.45],[.3,6.4],[.8,7.8],[.6,9])
    add('River',.22,[-4,-1],[-3.5,-.05],[-2,.23],[-1.6,.75],[-.9,1.2])
    add('River',.30,[2.28,-4.32],[2.02,-3.15],[2.11,-2.42],[1.69,-1.53],[1,-.8])
    function road(kind,width,...points){world.paths.push({type:'Road',kind,width,points})}
    road('dirt',.18,[-10,3.5],[-8,3.55],[-6.6,2.45],[-5.2,2.45],[-4.35,3.3],[-3.35,3.45],[-1.5,2.87],[.17,2.15],[1.72,1.6],[2.7,.75],[3.8,.5],[4.85,-.5],[6.48,-.4],[7.9,-1],[9.4,-.6])
    road('trail',.1,[2.7,.75],[2.43,-.3],[2.93,-1.5],[2.6,-2.8],[3.1,-4.4])
    road('cart',.20,[-4.35,3.3],[-4.94,4.45],[-4.6,5.4],[-5.3,6.8])
    road('stone',.25,[1.72,1.6],[2.9,2.6],[3.2,3.7],[2.86,4.5],[3.6,6.3])
  }
  return world
}
export function validate(w){
  if(!w||w.version!==1||typeof w.name!=='string'||w.name.length>50||!Number.isSafeInteger(w.seed)||!w.cells||!Array.isArray(w.paths)||w.paths.length>2500)throw Error()
  for(const [k,v] of Object.entries(w.cells)){
    const [q,r]=k.split(',').map(Number)
    if(!Number.isInteger(q)||!Number.isInteger(r)||k!==key(q,r)||!center(q,r).every(a=>Math.abs(a)<=bound)||!Number.isInteger(v)||!biomes[v])throw Error()
  }
  if(!Array.isArray(w.villages)||w.villages.length>800||w.villages.some(p=>!Array.isArray(p)||![2,4].includes(p.length)||
    p.slice(0,2).some(x=>!Number.isFinite(x)||Math.abs(x)>30)||
    p.length===4&&(typeof p[2]!=='string'||!Object.hasOwn(settlementSizes,p[2])||typeof p[3]!=='boolean')))throw Error()
  let count=0
  for(const p of w.paths){
    if(!['Road','River'].includes(p.type)||!Number.isFinite(p.width)||p.width<=0||p.width>2||!Array.isArray(p.points)||p.points.length<2||(count+=p.points.length)>80000)throw Error()
    if(p.linear!==undefined&&typeof p.linear!=='boolean')throw Error()
    if(p.type==='Road'&&((p.kind!==undefined&&!roadKinds.includes(p.kind))||(p.routed!==undefined&&typeof p.routed!=='boolean')))throw Error()
    for(const a of p.points)if(!Array.isArray(a)||a.length!==2||!a.every(x=>Number.isFinite(x)&&Math.abs(x)<=32))throw Error()
  }
  return w
}
