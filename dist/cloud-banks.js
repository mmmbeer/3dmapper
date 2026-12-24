import {center,clamp,gridExtent,inGrid,rand,hex,key,root} from './world.js'
import {isLand} from './shelf.js'

export const cloudsEnabled=w=>w.atmosphere?.clouds!==false&&w.atmosphere?.activity!==0
export const smooth=t=>clamp(t)**2*(3-2*clamp(t))

// Use the same clearance for land and authored water. A generated shelf,
// reef or ocean depth alone doesn't reveal sea beyond the coast.
const reach=13
function protectedCells(w){
  const cells=new Set()
  let land=false
  function add(q,r){cells.add(key(q,r))}
  for(const k in w.cells){
    const solid=isLand(w,k)
    if(solid)land=true
    if(solid||w.autoWater?.[k]===undefined||w.features?.[k]||w.variants?.[k])
      cells.add(k)
  }
  if(!land)return
  for(const {x,z} of w.labels??[])add(...hex(x,z))
  for(const sites of [w.villages,w.rural,Object.values(w.moves??{})]){
    for(const [x,z] of sites??[])add(...hex(x,z))
  }
  // A route can cross open water. Sample long spans and collapse dense
  // stroke points onto the same hexes as the rest of the brush edits.
  for(const {points} of [...w.paths??[],...w.terrainLines??[]]){
    let [x,z]=points[0]
    add(...hex(x,z))
    for(let i=1;i<points.length;i++){
      const [u,v]=points[i],dx=u-x,dz=v-z
      const count=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz)))
      for(let j=1;j<count;j++)add(...hex(x+dx*j/count,z+dz*j/count))
      add(...hex(u,v))
      x=u;z=v
    }
  }
  return cells
}

function clearance(cells){
  const bins=new Map()
  for(const k of cells){
    const [x,z]=center(...k.split(',').map(Number))
    const id=Math.floor(x/reach)+32*Math.floor(z/reach)
    if(!bins.has(id))bins.set(id,[])
    bins.get(id).push({x,z})
  }
  return bins
}

// Trace the incoming bank back to its side of the map. Stop at the first
// protected hex so banks never sweep over land or an offshore edit.
function approach(bins,x,z,width,height,radius,unit){
  const side=x<0?-1:1
  const margin=4.5*unit+radius
  // The narrow rows end half a hex earlier. Beyond the last continuous
  // row the hex tips are disconnected, so those banks only fade in.
  if(Math.abs(z)>=height-.5)return 0
  let run=width-root/2-.001-Math.abs(x)
  if(run<=0)return 0
  const min=Math.floor((side<0?x-run-margin:x)/reach)
  const max=Math.floor((side>0?x+run+margin:x)/reach)
  for(let j=Math.floor((z-margin)/reach);j<=Math.floor((z+margin)/reach);j++){
    for(let i=min;i<=max;i++){
      const bin=bins.get(i+j*32)
      if(!bin)continue
      for(const p of bin){
        const dx=(p.x-x)*side,dz=Math.abs(p.z-z)
        if(dx<=0||dx>run+margin||dz>=margin)continue
        run=Math.min(run,Math.max(0,dx-Math.sqrt(margin*margin-dz*dz)))
      }
    }
  }
  return side*run
}

// Positions stay fixed as edits spread. Tighter spacing and fewer gaps
// near the perimeter let the outer banks overlap into a continuous front.
function layout(w){
  const [width,height]=gridExtent(w),unit=clamp(Math.min(width,height)/14,.68,1)
  const sx=4.8*unit,sz=3.3*unit
  const cols=Math.ceil(width/sx+.5),rows=Math.ceil(height/sz)
  const banks=[]
  for(let j=-rows;j<=rows;j++)for(let i=-cols;i<=cols;i++){
    const r=n=>rand(i,j,w.seed+9127+n)
    const rim=smooth((Math.max(Math.abs(i*sx)/width,Math.abs(j*sz)/height)-.42)/.55)
    if(r(0)<.09*(1-rim))continue
    const jitter=.76-.32*rim
    const x=(i+(j&1)*.5+(r(1)-.5)*jitter)*sx,z=(j+(r(2)-.5)*jitter)*sz
    // Anchor the bank on an editable hex, leaving the lobes free to
    // overhang. Do this before clearance so edits never shift bank indices.
    if(!inGrid(w,...hex(x,z)))continue
    const radius=(1.26+3.32*r(3)+.18*rim)*unit
    banks.push({id:i+32*j,x,z,radius,rim,tone:r(7),
      seed:Math.floor(r(4)*2147483647),angle:(r(5)-.5)*1.8,phase:r(6)*6.28})
  }
  return {banks,width,height,unit}
}

function evaluate({banks,width,height,unit},cells,needsFlight){
  const bins=clearance(cells)
  return banks.map((bank,index)=>{
    const {id,x,z,radius}=bank
    let d2=reach*reach
    const a=Math.floor(x/reach),b=Math.floor(z/reach)
    const limit=(radius+4.5*unit)**2
    for(let u=a-1;u<=a+1;u++)for(let v=b-1;v<=b+1;v++){
      const bin=bins.get(u+32*v)
      if(bin)for(const p of bin){
        const distance=(x-p.x)**2+(z-p.z)**2
        if(distance<limit)return {...bank,amount:0,travel:0}
        if(distance<d2)d2=distance
      }
    }
    const gap=Math.sqrt(d2)-radius
    const amount=smooth((gap-4.5*unit)/(3.25*unit))
    const travel=amount&&needsFlight?.(id,index)?approach(bins,x,z,width,height,radius*Math.sqrt(amount),unit):0
    return {...bank,amount,travel}
  })
}

export function cloudBanks(w,needsFlight){
  const cells=cloudsEnabled(w)&&protectedCells(w)
  return cells?evaluate(layout(w),cells,needsFlight):[]
}

// One field per editor, scoped to a seed and grid. Compare the actual
// protected hexes because brushes can mutate cells and routes in place.
// A null result keeps the current transitions and instance data intact.
export function cloudField(){
  let previous,pattern
  return (w,needsFlight)=>{
    const cells=cloudsEnabled(w)&&protectedCells(w)
    if(!cells){previous=undefined;return []}
    if(previous?.size===cells.size){
      let same=true
      for(const k of cells)if(!previous.has(k)){same=false;break}
      if(same)return null
    }
    previous=cells
    return evaluate(pattern??=layout(w),cells,needsFlight)
  }
}
