import {validLines} from './terrain-lines.js'
import {validSun} from './sun.js'
import {validAtmosphere} from './atmosphere-settings.js'
import {validLabel,labelLimit} from './banners.js'
import {validScale} from './scale.js'
import {fillShelf,validShelf} from './shelf.js'
// Pointy-top hexes, axial coordinates. The saved model consists of brush
// decisions and strokes only. All geometry can be rebuilt from this data.
export const root=Math.sqrt(3), span=64, bound=30
export const roadKinds=['dirt','stone','cart','trail','gravel','snow']
export const ruralKinds=['Farm','Field','Orchard','Windmill']
export const ruralLimit=800
const inMap=n=>Number.isFinite(n)&&Math.abs(n)<=30
export function validRural(item){
  if(!Array.isArray(item)||!ruralKinds.includes(item[2])||!item.slice(0,2).every(inMap))return false
  if(item.length===3)return true
  const poly=item[3]
  return item.length===4&&['Field','Orchard'].includes(item[2])&&Array.isArray(poly)&&poly.length>=3&&poly.length<=256&&
    poly.every(p=>Array.isArray(p)&&p.length===2&&p.every(inMap))&&poly[0][0]===item[0]&&poly[0][1]===item[1]
}
import {splitGenerated,validFeatures} from './layers.js'
import {isStronghold,biomes,settlementSizes,siteFloor} from './biomes.js'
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
// Staggered rows alternate between the longest width and one less.
// All presets stay inside the existing terrain and drainage buffers.
export const grids={
  pocket:[9,11,'Pocket'],
  small:[17,21,'Small'],
  wide:[29,17,'Wide'],
  tall:[15,31,'Tall'],
  medium:[25,31,'Medium'],
  standard:[35,41,'Standard']
}
export function gridExtent(w){
  const [cols,rows]=grids[w?.gridSize??'standard']
  return [root*cols/2,1.5*(rows-1)/2+1]
}
export function inGrid(w,q,r){
  const [cols,rows]=grids[w?.gridSize??'standard']
  return Math.abs(2*q+r)<cols&&Math.abs(2*r)<rows
}
export function gridCount(gridSize){
  const [cols,rows]=grids[gridSize]
  return cols*rows-2*Math.floor((rows+1)/4)
}
export function fitsGrid(w,gridSize){
  const next={gridSize}
  if(!Object.hasOwn(grids,gridSize))return false
  const [a,b]=gridExtent(w),[x,z]=gridExtent(next)
  if(x>=a&&z>=b)return true
  const ok=([u,v])=>inGrid(next,...hex(u,v))
  const site=p=>ok(p)&&(p[5]??(Array.isArray(p[3])?p[3]:[])).every(ok)
  return Object.keys(w.cells).every(k=>w.autoWater?.[k]!==undefined||inGrid(next,...k.split(',').map(Number)))&&
    (w.terrainLines??[]).every(l=>l.points.every(ok))&&w.paths.every(p=>p.points.every(ok))&&w.villages.every(site)&&(w.rural??[]).every(site)&&
    (w.labels??[]).every(l=>ok([l.x,l.z]))&&Object.values(w.moves??{}).every(ok)
}
export function setGrid(w,gridSize){
  if(!fitsGrid(w,gridSize))return false
  if(gridSize==='standard')delete w.gridSize
  else w.gridSize=gridSize
  for(const k of Object.keys(w.autoWater??{}))if(!inGrid(w,...k.split(',').map(Number))){
    delete w.autoWater[k];delete w.cells[k]
  }
  fillShelf(w)
  return true
}
export function brush(q,r,radius,w){
  const out=[]
  for(let i=-radius;i<=radius;i++)for(let j=-radius;j<=radius;j++){
    if(Math.abs(i+j)>radius)continue
    if(inGrid(w,q+i,r+j))out.push([q+i,r+j])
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
export function localSeed(w,k){
  return w.seed+Math.imul(w.variants?.[k]??0,104729)
}
export function reroll(w,k){
  const variants=w.variants??={}
  variants[k]=(variants[k]??0)%2147483646+1
}
export function generate(seed=931,mode='example',gridSize='standard'){
  if(!Object.hasOwn(grids,gridSize))throw Error('Invalid grid size')
  const world={version:1,name:mode==='example'?'Emerald Reach':'Untitled map',seed,cells:{},paths:[],villages:mode==='example'?[[3.8,.2,'City',true],[-5.4,1.74,'Town',false],[7.1,-1.46,'Village',false]]:[]}
  if(gridSize!=='standard'&&mode!=='example')world.gridSize=gridSize
  if(mode==='blank')return world
  const [gx,gz]=gridExtent(world)
  const sx=Math.min(1,(gx-1.8)/18),sz=Math.min(1,(gz-1.8)/14)
  for(let r=-20;r<=20;r++)for(let q=-30;q<=30;q++){
    const [x,z]=center(q,r)
    if(!inGrid(world,q,r))continue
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
      if(world.gridSize&&(Math.abs(x)>gx-1.9||Math.abs(z)>gz-2))continue
      const coast=arch ? inOval(0,0,17*sx,12*sz)+1.53*(n(3.7,4)-.33)+.42*(n(2,5)-.5) :
        inOval(0,0,12*sx,9*sz)+.85*(n(4,4)-.5)+.4*(n(2,5)-.5)
      if(coast<1){
        const height=n(4.5,2),wet=n(5.3,7),heat=clamp(.53+z*.032+.62*(n(7,3)-.5)-.34*(height-.5))
        if(height>.79)id=heat<.26?5:3
        else if(heat<.29)id=heat<.13&&height>.54?30:wet>.44?(height>.55?10:25):12
        else if(wet<.32&&heat>.42){
          if(height>.55)id=height>.69?27:9
          else id=n(2,15)>.77?14:height<.22?33:heat>.67?29:4
        }else if(height>.6)id=wet>.45?8:height>.71?28:2
        else if(wet>.64)id=height<.25?(heat>.58?26:6):heat>.62?11:1
        else if(wet>.52&&height<.27)id=13
        else if(wet<.4)id=heat>.54?34:23
        else id=heat>.67?21:wet>.52?1:heat<.39?24:0
      }
    }
    if(id!==7)world.cells[key(q,r)]=id
  }
  // Keep deep water two hexes off the coast. Derive the coastline
  // from a snapshot so earlier water decisions never grow new land.
  const land=new Set(Object.keys(world.cells))
  for(let r=-11;r<=11;r++)for(let q=-16;q<=16;q++){
    if(!inGrid(world,q,r))continue
    const [x,z]=center(q,r),k=key(q,r)
    const n=(s,i)=>noise(x/s,z/s,seed+i)
    const neighbors=brush(q,r,1).filter(p=>land.has(key(...p))).length
    let id=world.cells[k]
    if(id===undefined){
      if(neighbors)id=19
      else if(brush(q,r,2).some(p=>land.has(key(...p)))){
        // The default warm belt is centered on the map. These offshore
        // patches stay automatic so a custom equator can move the reef.
        if(Math.abs(r)<=2&&n(3,43)>.61)id=20
      }else if(Math.hypot(x,z)<21&&n(6,42)>.48)id=18
    }else if(mode==='example'){
      if(id===1)id=z>2.8?1:z< -4?10:n(3,8)>.56?8:1
      else if(id===4)id=x>10.7?9:4

    }else if(neighbors===1)id=17
    else if(neighbors<7&&[0,4,21,23,34].includes(id)&&n(3,48)>.66)id=31
    if(id!==undefined)world.cells[k]=id
  }
  if(mode==='example'){
    Object.assign(world.cells,{'7,-2':14,'5,4':17,'6,4':20,'5,5':20,'-7,4':17,'2,-5':10})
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
  return fillShelf(splitGenerated(world),true)
}
export function validate(w){
  if(w?.terrainLines!==undefined&&!validLines(w.terrainLines))throw Error('Invalid terrain lines')
  if(w?.sun!==undefined&&!validSun(w.sun))throw Error('Invalid sun settings')
  if(w?.atmosphere!==undefined&&!validAtmosphere(w.atmosphere))throw Error('Invalid atmosphere settings')
  if(!w||w.version!==1||typeof w.name!=='string'||w.name.length>50||!Number.isSafeInteger(w.seed)||!w.cells||!Array.isArray(w.paths)||w.paths.length>2500)throw Error()
  if(w.labels!==undefined&&(!Array.isArray(w.labels)||w.labels.length>labelLimit||!w.labels.every(validLabel)))throw Error()
  if(w.gridSize!==undefined&&(typeof w.gridSize!=='string'||!Object.hasOwn(grids,w.gridSize)))throw Error()
  if(w.sceneryPercent!==undefined&&(!Number.isInteger(w.sceneryPercent)||w.sceneryPercent<50||w.sceneryPercent>125))throw Error()
  if(w.hexMiles!==undefined&&!validScale(w.hexMiles))throw Error()
  for(const [k,v] of Object.entries(w.cells)){
    const [q,r]=k.split(',').map(Number)
    if(!Number.isInteger(q)||!Number.isInteger(r)||k!==key(q,r)||!inGrid(w,q,r)||!Number.isInteger(v)||!biomes[v])throw Error()
  }
  if(!validShelf(w))throw Error()
  if(w.features!==undefined){
    if(!w.features||typeof w.features!=='object'||Array.isArray(w.features))throw Error()
    for(const [k,f] of Object.entries(w.features))if(!validFeatures(w.cells[k],f))throw Error()
  }
  if(w.climate!==undefined){
    if(!w.climate||typeof w.climate!=='object'||Array.isArray(w.climate))throw Error()
    for(const [zone,value] of Object.entries(w.climate)){
      if(!['equator','width','north','south'].includes(zone)||!Number.isInteger(value)||
        value<(zone==='equator'?-20:1)||value>(zone==='width'?10:20))throw Error()
    }
  }
  if(w.rural!==undefined&&(!Array.isArray(w.rural)||w.rural.length>ruralLimit||!w.rural.every(validRural)))throw Error()
  const polygon=(poly,limit)=>Array.isArray(poly)&&poly.length>=3&&poly.length<=limit&&
    poly.every(q=>Array.isArray(q)&&q.length===2&&q.every(inMap))
  function validSite(p,depth=0){
    if(!Array.isArray(p)||![2,4,5,6,7].includes(p.length)||!p.slice(0,2).every(inMap))return false
    if(p.length===2)return true
    if(typeof p[2]!=='string'||!Object.hasOwn(settlementSizes,p[2])||typeof p[3]!=='boolean')return false
    if(p.length>=5&&(!Number.isInteger(p[4])||p[4]<(p[6]?.level?0:1)||p[4]>2147483646))return false
    if(isStronghold(p[2])&&(!p[3]||depth||p[6]?.cores?.length))return false
    const {valley,level}=p[6]??{}
    if(level!==undefined&&(valley!==undefined||!Number.isFinite(level)||level<siteFloor||level>1.8))return false
    if(valley!==undefined&&(!Number.isFinite(valley)||valley<.2||valley>6))return false
    if(p.length>=6&&!polygon(p[5],p.length===7?1024:256)&&
      !(p[5]===null&&(valley||level)&&p[6].cores?.length===0&&p[6].holes?.length===0))return false
    if(p.length<7)return true
    const meta=p[6]
    return depth<=6&&Array.isArray(meta?.cores)&&meta.cores.length<=64&&meta.cores.every(v=>validSite(v,depth+1))&&
      Array.isArray(meta.holes)&&meta.holes.length<=341&&meta.holes.every(h=>polygon(h,1024))&&meta.holes.flat().length<=1024
  }
  if(!Array.isArray(w.villages)||w.villages.length>800||!w.villages.every(v=>validSite(v)))throw Error()
  for(const field of ['variants','moves']){
    const values=w[field]
    if(values===undefined)continue
    if(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length>10000)throw Error()
    for(const [k,v] of Object.entries(values)){
      if(field==='variants'){
        const [q,r]=k.split(',').map(Number)
        if(k!==key(q,r)||!Number.isInteger(q)||!Number.isInteger(r)||!center(q,r).every(a=>Math.abs(a)<=bound)||
          !Number.isInteger(v)||v<1||v>2147483646)throw Error()
      }else if(!/^[rw]:-?\d{1,6},-?\d{1,6}$/.test(k)||!Array.isArray(v)||v.length!==2||
        !v.every(a=>Number.isFinite(a)&&Math.abs(a)<=30))throw Error()
    }
  }
  let count=0
  for(const p of w.paths){
    if(!['Road','River'].includes(p.type)||!Number.isFinite(p.width)||p.width<=0||p.width>2||!Array.isArray(p.points)||p.points.length<2||(count+=p.points.length)>80000)throw Error()
    if(p.fine!==undefined&&typeof p.fine!=='boolean')throw Error()
    if(p.linear!==undefined&&typeof p.linear!=='boolean')throw Error()
    if(p.type==='Road'&&((p.kind!==undefined&&!roadKinds.includes(p.kind))||(p.routed!==undefined&&typeof p.routed!=='boolean')))throw Error()
    for(const a of p.points)if(!Array.isArray(a)||a.length!==2||!a.every(x=>Number.isFinite(x)&&Math.abs(x)<=32))throw Error()
  }
  return w
}
