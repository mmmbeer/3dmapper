import * as T from './lib/three.module.min.js'
import {clamp,rand} from './world.js'

// Trace several possible overflows from the lip. A low outlet with a
// sustained descent wins over a steep chute ending in a shallow pocket.
export function lavaFlows(vent,height,blocked,river=()=>false,ocean=()=>false){
  const {x,z,seed}=vent
  const start=rand(x*100,z*100,seed+101)*Math.PI*2
  const paths=[]
  for(let i=0;i<12;i++){
    const angle=start+i*Math.PI/6,dx=Math.cos(angle),dz=Math.sin(angle)
    let rim
    const radius=vent.radius??.38
    for(let d=radius-.085;d<=radius+.11;d+=.035){
      const u=x+dx*d,v=z+dz*d,h=height(u,v)
      if(!rim||h>rim.h)rim={x:u,z:v,h}
    }
    if(rim.h<.15||blocked(rim.x,rim.z))continue
    const points=[rim]
    let p=rim,bearing=angle
    for(let j=0;j<32;j++){
      let best,score=-Infinity
      // Follow the local gradient with some momentum. Check the midpoint
      // too so a step cannot hop over a narrow divide or a river.
      for(let turn=-3;turn<=3;turn++){
        const direction=bearing+turn*.45
        const u=p.x+.14*Math.cos(direction),v=p.z+.14*Math.sin(direction)
        if(Math.max(Math.abs(u),Math.abs(v))>=31.8||Math.hypot(u-x,v-z)<radius+.015)continue
        const h=height(u,v)
        if(h>=p.h-.0001)continue
        const a=(u+p.x)/2,b=(v+p.z)/2,mid=height(a,b)
        if(mid>p.h+.001||mid<h-.001)continue
        const wet=river(a,b)||river(u,v)
        if(!wet&&(blocked(u,v)||blocked(a,b)))continue
        const value=(p.h-h)*(1-.065*Math.abs(turn))-.0017*turn*turn
        if(value>score){
          score=value
          best={x:u,z:v,h,wet}
        }
      }
      if(!best)break
      bearing=Math.atan2(best.z-p.z,best.x-p.x)
      if(best.wet||best.h<=.01){
        // Terminate on the first bank, never the far side of a channel.
        const dx=Math.cos(bearing),dz=Math.sin(bearing)
        const sea=!best.wet&&ocean(best.x+.07*dx,best.z+.07*dz)
        if(best.wet||sea){
          let d=.14
          for(let j=1;j<=7;j++){
            const u=p.x+.02*j*dx,v=p.z+.02*j*dz
            if(best.wet?river(u,v):height(u,v)<=.01){d=.02*j;break}
          }
          const u=p.x+d*dx,v=p.z+d*dz
          const contact={x:u,z:v,dx,dz,sea,seed,since:vent.since}
          const h=height(u,v)
          if(h>.0001&&h<p.h)points.push({x:u,z:v,h})
          points.at(-1).contact=contact
        }
        break
      }
      points.push(best)
      p=best
    }
    if(points.length<3&&!points.at(-1).contact)continue
    const score=-p.h-.38*rim.h+.04*Math.min(points.length,18)+(points.at(-1).contact ? .38 : 0)
    paths.push({angle,points,score})
  }
  paths.sort((a,b)=>b.score-a.score)
  if(!paths.length)return []
  const main=paths[0],flows=[main.points]
  if(rand(x*100,z*100,seed+102)<.58){
    const second=paths.find(p=>Math.cos(p.angle-main.angle)<.1&&p.score>main.score-.53)
    if(second)flows.push(second.points)
  }
  return flows
}

// Paint into the terrain's own UVs so even the thin hot seam follows
// every facet. Leave a longer, dark tongue where the melt cools.
export function drawLava(ctx,vents,height,blocked,river,ocean){
  const paths=[]
  for(const vent of vents)for(const flow of lavaFlows(vent,height,blocked,river,ocean)){
    const a=flow[0],size=vent.radius/.38
    const lip={x:.68*a.x+.32*vent.x,z:.68*a.z+.32*vent.z}
    const path=[lip,...flow]
    // The melt fans out on gentle ground and breaks into patches of
    // darker crust as the tongue cools. Keep steep runs narrow.
    for(let i=1;i<path.length;i++){
      const p=path[i],grade=i===1?1:(path[i-1].h-p.h)/.14
      const spread=1-clamp(grade*2.7),distance=i/flow.length
      const grain=rand(i,vent.seed,Math.floor(vent.x*173))
      p.width=(.135+.06*grain+.105*spread)*(1-.43*distance)*(.5+.5*size)
      p.heat=(.63+.47*grain)*(1-.64*distance**3)
    }
    paths.push(path)
  }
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
  return paths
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
