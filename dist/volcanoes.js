import * as T from './lib/three.module.min.js'
import {clamp,rand,noise} from './world.js'

// Keep several competing descents from each lip. A slightly longer route
// into a gully can escape a pocket that traps the steepest first step.
export function lavaFlows(vent,height,blocked,river=()=>false,ocean=()=>false){
  const {x,z,seed,radius=.38}=vent
  const start=rand(x*100,z*100,seed+101)*Math.PI*2
  const paths=[],step=.115
  for(let i=0;i<12;i++){
    const angle=start+i*Math.PI/6,dx=Math.cos(angle),dz=Math.sin(angle)
    let rim
    for(let d=radius-.085;d<=radius+.11;d+=.035){
      const u=x+dx*d,v=z+dz*d,h=height(u,v)
      if(!rim||h>rim.h)rim={x:u,z:v,h}
    }
    if(rim.h<.15||blocked(rim.x,rim.z))continue
    let front=[{p:rim,bearing:angle,cost:0}],best
    for(let j=0;j<64&&front.length;j++){
      const next=[]
      for(const branch of front){
        const {p,bearing}=branch
        // Sub-mesh roughness varies smoothly over the slope. It breaks
        // ties on broad fans without allowing a step over higher ground.
        const drift=(noise(p.x*2.6,p.z*2.6,seed+139)-.5)*1.34
        for(const turn of [0,-.32,.32,-.69,.69,-1.13,1.13]){
          const direction=bearing+turn+drift
          const dx=Math.cos(direction),dz=Math.sin(direction)
          const u=p.x+step*dx,v=p.z+step*dz
          if(Math.max(Math.abs(u),Math.abs(v))>=31.8||Math.hypot(u-x,v-z)<radius+.012)continue
          const h=height(u,v)

          // Stop on the first bank, even where the next step would
          // otherwise reach dry ground on the opposite side.
          let last=p.h,contact,bankPoint,invalid=false
          for(let n=1;n<=5;n++){
            const a=p.x+step*dx*n/5,b=p.z+step*dz*n/5
            const ground=n===5?h:height(a,b)
            // Test the first wet sample before rejecting an uphill end
            // beyond a narrow stream. Painted inland water sits at zero
            // even when it has no connection to the ocean or river mask.
            const wet=river(a,b)
            const shore=ground<=.0001||ground<=.01&&height(a+.07*dx,b+.07*dz)<=.0001
            if(wet||shore){
              const sea=!wet&&ocean(a+.07*dx,b+.07*dz)
              contact={x:a,z:b,dx,dz,sea,seed,since:vent.since}
              if(n>1&&last<p.h-.00003){
                bankPoint={x:p.x+step*dx*(n-1)/5,z:p.z+step*dz*(n-1)/5,h:last}
              }
              break
            }
            if(ground>last+.0006||blocked(a,b)){invalid=true;break}
            last=ground
          }
          if(invalid||!contact&&h>p.h-.00003)continue
          const end=contact?bankPoint??p:{x:u,z:v,h}
          // Reward a bed below both flanks. Compare cross sections at
          // two scales so narrow gullies lead into wider valley floors.
          const bank=d=>Math.max(Math.abs(u),Math.abs(v))+d>=32?0:
            Math.min(height(u-dz*d,v+dx*d),height(u+dz*d,v-dx*d))-h
          const valley=clamp(bank(.16)+.45*bank(.36),-.065,.09)
          const roughness=noise(u*2.1,v*2.1,seed+29)-.5
          const cost=branch.cost+.014*turn*turn-.14*valley+.027*roughness
          const distance=Math.hypot(end.x-rim.x,end.z-rim.z)
          const score=-end.h-.38*rim.h+.034*Math.min(distance,2.6)+.002*Math.min(j,24)-cost+(contact ? .38 : 0)
          const priority=score-roughness*Math.min(.28,1.7*(p.h-h))
          const state={p:end,prev:branch,bearing:direction,cost,score,priority,contact}
          if((j||contact)&&(!best||score>best.score))best=state
          if(!contact)next.push(state)
        }
      }
      // Keep spatially distinct alternatives rather than tiny variations
      // of the same line. Bound work even on large, open slopes.
      next.sort((a,b)=>b.priority-a.priority)
      front=[]
      for(const entry of next){
        if(front.some(other=>Math.hypot(entry.p.x-other.p.x,entry.p.z-other.p.z)<.095))continue
        front.push(entry)
        if(front.length===4)break
      }
    }
    if(!best)continue
    const points=[]
    for(let node=best;node;node=node.prev)points.push(node.p)
    points.reverse()
    if(best.contact){
      if(best.p===best.prev.p)points.pop()
      points.at(-1).contact=best.contact
    }
    paths.push({angle,points,score:best.score})
  }
  paths.sort((a,b)=>b.score-a.score)
  if(!paths.length)return []
  // Reuse the twelve descents already surveyed. Separate outlets at
  // the rim, allowing them to meet downstream in the same valley.
  const limit=vent.flowLimit??2+Math.floor(3*rand(x*100,z*100,seed+102))
  const flows=[],angles=[]
  for(const {points,angle} of paths){
    if(flows.length){
      if(points.length<3&&!points.at(-1).contact)continue
      if(angles.some(a=>Math.cos(angle-a)>.51))continue
      if(points.slice(0,3).some(p=>flows.some(flow=>flow.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<.14))))continue
    }
    flows.push(points)
    angles.push(angle)
    if(flows.length===limit)break
  }
  return flows
}

// Paint into the terrain's own UVs so even the thin hot seam follows
// every facet. Leave a longer, dark tongue where the melt cools.
export function drawLava(ctx,vents,height,blocked,river,ocean){
  const paths=planLava(vents,height,blocked,river,ocean)
  paintLava(ctx,paths)
  return paths
}

export function planLava(vents,height,blocked,river,ocean){
  const paths=[]
  for(const vent of vents)for(const [rank,flow] of lavaFlows(vent,height,blocked,river,ocean).entries()){
    const size=(vent.radius??.38)/.44
    // Keep the first painted and animated segment beneath the lava lake.
    const salt=vent.seed+rank*809
    const flux=[1.12,.76,.54,.4][rank]*(.91+.18*rand(vent.x*107,vent.z*107,salt+37))
    const lip={x:vent.x,z:vent.z,level:vent.level}
    const path=[lip,...flow]
    // The melt fans out on gentle ground and breaks into patches of
    // darker crust as the tongue cools. Keep steep runs narrow.
    for(let i=1;i<path.length;i++){
      const p=path[i],prev=path[i-1]
      const grade=i===1?1:(prev.h-p.h)/Math.max(.001,Math.hypot(prev.x-p.x,prev.z-p.z))
      const spread=1-clamp(grade*2.7),distance=i/flow.length
      const grain=rand(i,salt,Math.floor(vent.x*173))
      const pulse=.74+.55*noise(p.x*2.9,p.z*2.9,salt+327)
      const width=clamp((.117+.048*grain+.166*spread)*pulse*flux*(1-.44*distance)*(.5+.5*size),.042,.34)
      p.width=i===1?width:prev.width*.4+width*.6
      p.heat=(.63+.47*grain)*(1-.64*distance**3)
    }
    paths.push(path)
  }
  return joinFlows(paths,height,blocked,river)
}

// A tributary ends on a lower sample of the existing flow. Check the
// short connecting reach just like a normal descent. A crossing ridge,
// road or stream keeps the two tongues separate.
function joinFlows(paths,height,blocked,water){
  if(paths.length<2)return paths
  const bins=new Map(),bin=(x,z)=>Math.floor(x*5)+512*Math.floor(z*5)
  for(const flow of paths){
    for(let i=3;i<flow.length;i++){
      const p=flow[i],a=flow[i-1],k=bin(p.x,p.z)
      let match,distance=.14
      for(const offset of [-513,-512,-511,-1,0,1,511,512,513]){
        for(const entry of bins.get(k+offset)??[]){
          const q=entry.path[entry.index],d=Math.hypot(q.x-p.x,q.z-p.z)
          if(d>=distance||q.h>=a.h-.00003||Math.hypot(q.x-a.x,q.z-a.z)>.19)continue
          let last=a.h,valid=true
          for(let n=1;n<=10;n++){
            const x=a.x+(q.x-a.x)*n/10,z=a.z+(q.z-a.z)*n/10,h=height(x,z)
            if(h>last+.0006||water(x,z)||blocked(x,z)){valid=false;break}
            last=h
          }
          if(valid){match=entry;distance=d}
        }
      }
      if(!match)continue
      const {path,index}=match,q=path[index]
      flow.length=i
      flow.push({x:q.x,z:q.z,h:q.h,width:p.width,heat:p.heat,joined:true})
      for(let j=index;j<path.length;j++){
        const b=path[j],gain=Math.min(1,(j-index+1)/3)
        b.width=Math.min(.36,Math.hypot(b.width,p.width*.8*gain))
        b.heat=Math.max(b.heat,p.heat*.76)
      }
      break
    }
    for(let i=2;i<flow.length;i++){
      const p=flow[i],k=bin(p.x,p.z)
      if(!bins.has(k))bins.set(k,[])
      bins.get(k).push({path:flow,index:i})
    }
  }
  return paths
}

export function paintLava(ctx,paths){
  ctx.save()
  ctx.lineCap='round'
  // Paint behind the existing route mask, hottest veins first.
  ctx.globalCompositeOperation='destination-over'
  // Cool the tip against a freshwater bank without drawing over water.
  for(const path of paths){
    const end=path.at(-1),c=end.contact
    if(!c||c.sea)continue
    ctx.strokeStyle='#29272c'
    ctx.lineWidth=Math.max(.19,end.width*1.55)
    ctx.beginPath()
    ctx.moveTo(c.x-.11*c.dx,c.z-.11*c.dz)
    ctx.lineTo(c.x-.045*c.dx,c.z-.045*c.dz)
    ctx.stroke()
  }
  for(const [tint,width] of [['#ffcc55',.24],['#ff6610',.6],['#d2330f',.85],['#66302a',1]]){
    ctx.strokeStyle=tint
    for(const path of paths)for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      if(width<.3&&b.heat<.58)continue
      ctx.lineWidth=b.width*width*(width<.8?b.heat:1)
      ctx.beginPath()
      ctx.moveTo(a.x,a.z)
      ctx.lineTo(b.x,b.z)
      ctx.stroke()
    }
  }
  ctx.restore()
}

const puff=new T.IcosahedronGeometry(1,0)
const ash=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{seconds:{value:0}},
  vertexShader:`
    uniform float seconds;
    varying float age;
    varying float steam;
    void main(){
      vec3 origin=instanceMatrix[3].xyz;
      float phase=instanceMatrix[0].x;
      float jitter=instanceMatrix[1].y;
      steam=step(1.5,instanceMatrix[2].z);
      age=fract(phase+seconds*mix(.19,.47,steam));
      float radius=(.068+.159*age)*(.85+.28*jitter);
      vec3 p=origin+position*radius;
      p.y+=age*1.52;
      p.x+=age*age*.87+age*.14*sin(age*8.+jitter*6.);
      p.z+=age*(jitter-.5)*.28;
      if(steam>.5){
        p=origin+position*(.045+.14*age)*(.7+.6*jitter);
        p.y+=.86*age;
        p.x+=.32*age*age+.12*sin(jitter*7.+age*3.)*age;
        p.z+=.4*age*(jitter-.5);
      }else p=origin+(p-origin)*instanceMatrix[2].z;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
  fragmentShader:`
    varying float age;
    varying float steam;
    void main(){
      float alpha=.56*smoothstep(.0,.14,age)*(1.-smoothstep(.38,1.,age));
      vec3 ash=mix(vec3(.12,.10,.095),vec3(.37,.38,.395),age);
      gl_FragColor=vec4(mix(ash,vec3(.91,.96,1.),steam),alpha);
      #include <colorspace_fragment>
    }`
})
// The same overlay as the mill sails reuses the landscape depth buffer.
// A single draw and a clock uniform animate all vents.
export function smoke(group,vents,height,steam=false){
  if(!vents.length)return
  const count=8,mesh=new T.InstancedMesh(puff,ash,vents.length*count)
  mesh.name=steam?'Volcanic steam':'Volcanic smoke'
  mesh.layers.set(1)
  mesh.frustumCulled=false
  const matrix=new T.Matrix4(),v=new T.Vector3()
  const origins=vents.map(({x,z,seed,radius,level},i)=>{
    const y=steam?height(x,z)+.018:(level??height(x,z))+.05,offset=rand(x*100,z*100,seed+503)
    for(let j=0;j<count;j++){
      matrix.makeScale(offset+j/count,rand(j,seed,Math.floor(100*x)),steam?2:radius/.48)
      matrix.setPosition(x,y,z)
      mesh.setMatrixAt(i*count+j,matrix)
    }
    return new T.Vector3(x,y+.58,z)
  })
  group.add(mesh)
  return {
    update(seconds){ash.uniforms.seconds.value=seconds},
    visible(camera){
      return origins.some(p=>{
        v.copy(p).project(camera)
        return v.z>=-1&&v.z<=1&&Math.abs(v.x)<1.22&&Math.abs(v.y)<1.25
      })
    }
  }
}
