import * as T from './lib/three.module.min.js'
import {riverWeight,roadWeight} from './scale.js'
import {clamp} from './world.js'

const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const bin=(x,z)=>Math.floor(x)*128+Math.floor(z)
function densify(points,step){
  const out=[points[0]]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],n=Math.ceil(length(a,b)/step)
    // A long imported zigzag can exceed the entire map's point budget.
    // Keep its original samples instead of expanding it without limit.
    if(out.length+n>80000)return points
    for(let j=1;j<n;j++)out.push([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n])
    if(n)out.push(b)
  }
  return out
}

// Rendering and overlap detection must agree on the curve between the
// user's input points. Cut sections already follow that curve exactly.
export function centerline(path){
  if(path.linear||path.type==='Road'&&path.routed)return path.points
  const curve=new T.CatmullRomCurve3(path.points.map(([x,z])=>new T.Vector3(x,0,z)))
  if(path.type==='Road')return curve.getPoints((path.points.length-1)*9).map(v=>[v.x,v.z])
  let distance=0
  for(let i=1;i<path.points.length;i++)distance+=length(path.points[i-1],path.points[i])
  curve.arcLengthDivisions=Math.min(16000,Math.max(64,path.points.length*5))
  return curve.getSpacedPoints(clamp(Math.ceil(distance/.078),1,16000))
    .map(v=>[clamp(v.x,-31.9,31.9),clamp(v.z,-31.9,31.9)])
}

function pathIndex(){
  const bins=new Map()
  function add(path){
    const line=centerline(path)
    const radius=path.type==='River'?clamp(riverWeight(path.width)*.5,.065,.12):clamp(path.width*.64,.125,.52)
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],dx=b[0]-a[0],dz=b[1]-a[1],len=length(a,b)
      if(len<1e-7)continue
      const segment={a,dx,dz,len,radius,path}
      for(let x=Math.floor(Math.min(a[0],b[0])-radius);x<=Math.max(a[0],b[0])+radius;x++)
      for(let z=Math.floor(Math.min(a[1],b[1])-radius);z<=Math.max(a[1],b[1])+radius;z++){
        const id=bin(x,z)
        if(!bins.has(id))bins.set(id,[])
        bins.get(id).push(segment)
      }
    }
  }
  function match(p,from,to){
    let best
    const ux=to[0]-from[0],uz=to[1]-from[1],size=Math.hypot(ux,uz)
    for(const {a,dx,dz,len,radius,path} of bins.get(bin(...p))||[]){
      const t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(len*len))
      const q=[a[0]+t*dx,a[1]+t*dz],d=length(p,q)
      if(d>radius||best&&d>best.d+1e-8)continue
      const alignment=Math.abs(dx*ux+dz*uz)/(size*len||1)
      if(best&&d>=best.d-1e-8&&alignment<=best.alignment)continue
      best={q,d,alignment,path,radius}
    }
    return best
  }
  return {add,match}
}

function trim(path,index){
  const curve=centerline(path)
  const pieces=trimLine(path,index,densify(curve,.075))
  // A spline can bow away from a retraced section at a sharp turn. Check
  // the pointer polyline as well when the user's samples are far apart.
  if(curve===path.points||!pieces.length||!path.points.some((p,i)=>i&&length(p,path.points[i-1])>.32))return pieces
  const raw=trimLine(path,index,densify(path.points,.075))
  if(raw[0]===path)return pieces
  const size=paths=>paths.reduce((sum,p)=>sum+p.points.reduce((d,v,i)=>d+(i?length(v,p.points[i-1]):0),0),0)
  return pieces[0]===path||size(raw)<size(pieces)?raw:pieces
}

function trimLine(path,index,line){
  if(line.length<2)return []
  const end=line.length-1
  const hits=line.map((p,i)=>index.match(p,line[Math.max(0,i-3)],line[Math.min(end,i+3)]))
  const runs=[]
  for(let i=0;i<=end;){
    if(!hits[i]){i++;continue}
    const start=i
    let parallel=0,total=0
    while(i<=end&&hits[i]){
      if(i>start){
        const d=length(line[i],line[i-1])
        total+=d
        // A stroke leaving a bend can project onto a single point for
        // its entire length. Count only distance along the old channel.
        if(hits[i].alignment>.87){
          const advance=length(hits[i-1].q,hits[i].q)
          parallel+=path.type==='River'?Math.min(d,advance):d
        }
      }
      i++
    }
    const stop=i-1
    // A brief transverse crossing remains a junction. An interior overlap
    // needs a longer parallel run than a stroke starting or ending on it.
    const whole=start===0&&stop===end
    const required=(start===0||stop===end) ? .27 : .48
    if(!whole&&(parallel<required||parallel<total*.58))continue
    if(whole&&parallel+1e-8<total*.5)continue
    if(!whole&&start>0&&stop<end&&hits[start].path===hits[stop].path){
      const a=hits[start],b=hits[stop]
      const dot=(line[start][0]-a.q[0])*(line[stop][0]-b.q[0])+(line[start][1]-a.q[1])*(line[stop][1]-b.q[1])
      // Distinguish a shallow crossing from a genuine run along the road.
      if(dot<-.35*a.radius*b.radius&&parallel<1.25)continue
    }
    runs.push([start,stop])
  }
  if(!runs.length)return [path]
  const pieces=[]
  function keep(lo,hi,first,last){
    if(lo>hi)return
    const points=line.slice(lo,hi+1)
    if(first){
      while(points.length&&length(first,points[0])<.09)points.shift()
      points.unshift(first)
    }
    if(last){
      while(points.length&&length(last,points.at(-1))<.09)points.pop()
      points.push(last)
    }
    if(points.length<2)return
    let distance=0
    for(let i=1;i<points.length;i++)distance+=length(points[i-1],points[i])
    if(distance<(path.type==='River'?.055:.12))return
    // Subdivide splices for incision, bridge placement and future snapping.
    pieces.push({...path,linear:true,points:densify(points,.078)})
  }
  let lo=0,first
  for(const [start,stop] of runs){
    keep(lo,start-1,first,hits[start].q)
    first=hits[stop].q
    lo=stop+1
  }
  keep(lo,end,first)
  return pieces
}

// Preserve the original direction and material when extending a terminal.
// Interior joins remain branches so the eraser can remove them separately.
function extend(paths,piece){
  const b=piece.points
  for(let i=0;i<paths.length;i++){
    const path=paths[i]
    if(path.type!==piece.type||path.width!==piece.width||
      path.type==='Road'&&roadWeight(path.width,!!path.fine)!==roadWeight(piece.width,!!piece.fine)||
      (path.kind??'dirt')!==(piece.kind??'dirt'))continue
    const p=path.points
    for(const prepend of [false,true])for(const reverse of [false,true]){
      if(length(prepend?p[0]:p.at(-1),prepend!==reverse?b.at(-1):b[0])>1e-5)continue
      const a=centerline(path),tail=reverse?b.toReversed():b
      const points=prepend?[...tail.slice(0,-1),...a]:[...a,...tail.slice(1)]
      paths[i]={...path,linear:true,points}
      return true
    }
  }
  return false
}

// Keep only the parts of each new stroke that add geometry. The original
// wins on shared sections irrespective of travel direction or brush width.
export function mergePaths(existing,additions){
  const out=existing.slice(),indexes=new Map()
  for(const path of additions){
    if(!indexes.has(path.type)){
      const index=pathIndex()
      for(const old of out)if(old.type===path.type)index.add(old)
      indexes.set(path.type,index)
    }
    const index=indexes.get(path.type)
    for(const piece of trim(path,index)){
      if(piece===path||!extend(out,piece))out.push(piece)
      index.add(piece)
    }
  }
  return out
}

export function clearPaths(paths,kind){
  return paths.filter(p=>kind!=='Both'&&p.type!==kind)
}
