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
    for(let j=0;j<39&&front.length;j++){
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
          if(h>p.h-.00003)continue
          // Stop on the first bank, even where the next step would
          // otherwise reach dry ground on the opposite side.
          let last=p.h,contact,invalid=false
          for(let n=1;n<=5;n++){
            const a=p.x+step*dx*n/5,b=p.z+step*dz*n/5
            const ground=n===5?h:height(a,b)
            if(ground>last+.0006){invalid=true;break}
            const wet=river(a,b)
            if(wet||ground<=.01){
              const sea=!wet&&ocean(a+.07*dx,b+.07*dz)
              if(wet||sea)contact={x:a,z:b,dx,dz,sea,seed,since:vent.since}
              else invalid=true
              break
            }
            if(blocked(a,b)){invalid=true;break}
            last=ground
          }
          if(invalid)continue
          const end=contact?{x:contact.x,z:contact.z,h:height(contact.x,contact.z)}:{x:u,z:v,h}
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
      if(best.p.h<=.0001||best.p.h>=best.prev.p.h)points.pop()
      points.at(-1).contact=best.contact
    }
    paths.push({angle,points,score:best.score})
  }
  paths.sort((a,b)=>b.score-a.score)
  if(!paths.length)return []
  const main=paths[0],flows=[main.points]
  if(rand(x*100,z*100,seed+102)<.58){
    const second=paths.find(p=>Math.cos(p.angle-main.angle)<.1&&p.score>main.score-.53)
    if(second){
      // Join the first tongue where both outlets feed the same gully.
      const join=second.points.findIndex(p=>main.points.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<.105))
      if(join<0)flows.push(second.points)
      else if(join>=3)flows.push(second.points.slice(0,join+1))
    }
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
  for(const vent of vents)for(const flow of lavaFlows(vent,height,blocked,river,ocean)){
    const a=flow[0],size=vent.radius/.38
    const lip={x:.68*a.x+.32*vent.x,z:.68*a.z+.32*vent.z}
    const path=[lip,...flow]
    // The melt fans out on gentle ground and breaks into patches of
    // darker crust as the tongue cools. Keep steep runs narrow.
    for(let i=1;i<path.length;i++){
      const p=path[i],prev=path[i-1]
      const grade=i===1?1:(prev.h-p.h)/Math.max(.001,Math.hypot(prev.x-p.x,prev.z-p.z))
      const spread=1-clamp(grade*2.7),distance=i/flow.length
      const grain=rand(i,vent.seed,Math.floor(vent.x*173))
      p.width=(.135+.06*grain+.105*spread)*(1-.43*distance)*(.5+.5*size)
      p.heat=(.63+.47*grain)*(1-.64*distance**3)
    }
    paths.push(path)
  }
  return paths
}

export function paintLava(ctx,paths){
  ctx.save()
  ctx.lineCap='round'
  // Paint behind the existing route mask, hottest veins first.
  ctx.globalCompositeOperation='destination-over'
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
  const origins=vents.map(({x,z,seed,radius},i)=>{
    const y=height(x,z)+(steam?.018:.1),offset=rand(x*100,z*100,seed+503)
    for(let j=0;j<count;j++){
      matrix.makeScale(offset+j/count,rand(j,seed,Math.floor(100*x)),steam?2:radius/.38)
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
