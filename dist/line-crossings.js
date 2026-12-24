import {lineHit,lineRadius,samples} from './terrain-lines.js'
import {planBridges} from './bridges.js'

// Let the same bank finder span a canyon, its river, or a narrow inlet
// in a single deck. Never add the dry gorge to the river or flood graph.
export function terrainCrossings(network,channels,height,lines){
  const cuts=lines?.filter(l=>l.kind==='canyon'||l.kind==='fjord')
  if(!cuts?.length||!network.strokes.length)return planBridges(network,channels,height)
  const spans=channels.slice()
  const inlets=new Map()
  const bin=(x,z)=>128*Math.floor(x)+Math.floor(z)
  for(const l of cuts){
    const wet=l.kind==='fjord'
    if(wet){
      const r=lineRadius(l)+.3
      for(const [x,z] of samples(l.points,.5)){
        for(let i=Math.floor(x-r);i<=x+r;i++)for(let j=Math.floor(z-r);j<=z+r;j++){
          const key=bin(i,j)
          if(!inlets.has(key))inlets.set(key,new Set())
          inlets.get(key).add(l)
        }
      }
    }
    const width=lineRadius(l)*(wet?1.19:1.12)
    spans.push({samples:samples(l.points).map(([x,z])=>({x,z,width,h:wet?1:height(x,z)}))})
  }
  const result=planBridges(network,spans,height)
  if(!inlets.size)return result
  function flooded({x,z}){
    const near=inlets.get(bin(x,z))
    return near&&height(x,z)<=.025&&lineHit(near,[x,z])
  }
  // A flooded road end, or a crossing too long for a bridge, stops at
  // the last dry point. Keep the original editable path for restoration.
  const strokes=[]
  for(const road of result.network.strokes){
    let run=[],clipped=false
    function end(){
      if(run.length>1)strokes.push({...road,samples:run})
      run=[]
    }
    const points=road.samples
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z
      const n=Math.max(1,Math.min(Math.ceil(Math.hypot(dx,dz)/.1),Math.max(1,Math.floor(80000/points.length))))
      for(let j=i===1?0:1;j<=n;j++){
        const p=j===0?a:j===n?b:{x:a.x+dx*j/n,z:a.z+dz*j/n}
        if(!flooded(p))run.push(p)
        else{clipped=true;end()}
      }
    }
    if(clipped)end()
    else strokes.push(road)
  }
  result.network={...network,strokes}
  return result
}
