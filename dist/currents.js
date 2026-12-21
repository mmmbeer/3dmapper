import * as T from './lib/three.module.min.js'
import {clamp,mix} from './world.js'

// The drainage solver emits downstream-oriented reaches, usually just
// two points long. Join them up to the next confluence or fork so the
// ripples keep their phase through bends and across stroke boundaries.
export function currentLines(channels,height){
  const nodes=new Map(),edges=[]
  function node(p){
    const k=p.x+','+p.z
    if(!nodes.has(k))nodes.set(k,{incoming:0,out:[]})
    return nodes.get(k)
  }
  for(const {samples} of channels)for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i]
    const length=Math.hypot(b.x-a.x,b.z-a.z)
    if(length<1e-6||a.h<=.001&&b.h<=.001)continue
    const from=node(a),to=node(b),edge={a,b,length,from,to}
    from.out.push(edge)
    to.incoming++
    edges.push(edge)
  }
  const lines=[]
  const through=n=>n.incoming===1&&n.out.length===1
  for(const first of edges){
    if(through(first.from))continue
    const line=[]
    let run=0
    function append(p){
      line.push({x:p.x,z:p.z,width:p.width,h:height(p.x,p.z),run,time:0})
    }
    append(first.a)
    for(let e=first;e;e=through(e.to)?e.to.out[0]:null){
      run+=e.length
      append(e.b)
    }
    // Average over the carved bed, ignoring single-facet noise. Integrate
    // time along the curve: changing speed must never reverse a highlight.
    let lo=0,hi=1
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i]
      while(lo<i-1&&line[lo+1].run<a.run-.24)lo++
      while(hi<line.length-1&&line[hi].run<b.run+.24)hi++
      const drop=Math.max(0,line[lo].h-line[hi].h)
      const grade=drop/(line[hi].run-line[lo].run)
      const speed=.085+.24*grade/(grade+.22)
      b.time=a.time+(b.run-a.run)/speed
    }
    lines.push(line)
  }
  return lines
}

export function currents(scene,channels,height,atlas){
  if(!channels.length)return
  const lines=currentLines(channels,height)
  if(!lines.length)return
  const positions=[],flow=[],indices=[]
  // Subdivide long reaches and sample both banks. Keep a center vertex
  // on the bed so highlights follow the channel under bridge decks.
  const total=lines.reduce((sum,line)=>sum+line.at(-1).run,0)
  const spacing=Math.max(.05,total/75000)
  for(const line of lines){
    const length=line.at(-1).run
    const offset=line[0].x*2.3+line[0].z*1.7
    for(let i=0;i<line.length;i++){
      const p=line[i],a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)]
      const angle=Math.atan2(b.z-a.z,b.x-a.x)
      p.nx=-Math.sin(angle)*p.width*.47
      p.nz=Math.cos(angle)*p.width*.47
      if(!i)continue
      const steps=Math.ceil((p.run-a.run)/spacing)
      for(let j=i===1?0:1;j<=steps;j++){
        const t=j/steps,k=positions.length/3
        const run=mix(a.run,p.run,t),time=mix(a.time,p.time,t)+offset
        const fade=clamp(Math.min(run,length-run)/.14)
        for(const side of [-1,0,1]){
          const x=mix(a.x,p.x,t)+side*mix(a.nx,p.nx,t)
          const z=mix(a.z,p.z,t)+side*mix(a.nz,p.nz,t)
          const y=height(x,z)
          positions.push(x,y+.008,z)
          flow.push(time,side,fade*clamp(y/.045))
        }
        if(j)for(let v=k;v<k+2;v++)indices.push(v-3,v-2,v,v,v-2,v+1)
      }
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('current',new T.Float32BufferAttribute(flow,3))
  geometry.setIndex(indices)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{seconds:{value:0},routes:{value:atlas}},
    vertexShader:`
      attribute vec3 current;
      varying vec3 stream;
      varying vec2 coord;
      void main(){
        coord=vec2(position.x,-position.z)/64.+.5;
        stream=current;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float seconds;
      uniform sampler2D routes;
      varying vec3 stream;
      varying vec2 coord;
      void main(){
        vec4 river=texture2D(routes,coord);
        float wet=smoothstep(.015,.12,river.b-river.r)*river.a;
        float t=stream.x-seconds;
        float side=stream.y;
        // Short, staggered glints with softer tails and a bowed front.
        float lane=side-.32*sin(t*1.47);
        float phase=t*1.62+.48*sin(t*.93)+.55*lane*lane;
        float crest=smoothstep(.67,.985,cos(phase));
        float fleck=smoothstep(.84,.995,cos(phase*1.73+2.1+side*.8));
        float glint=crest*exp(-lane*lane*4.)+.54*fleck*exp(-pow(abs(side+.38),2.)*8.);
        float alpha=wet*stream.z*(1.-smoothstep(.58,1.,abs(side)))*glint*.48;
        gl_FragColor=vec4(.71,.96,1.,alpha);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='River currents'
  mesh.layers.set(1)
  scene.add(mesh)
  const view=new T.Vector3()
  return {
    visible(camera){
      return lines.some(line=>line.some(p=>{
        view.set(p.x,p.h,p.z).project(camera)
        return view.z>=-1&&view.z<=1&&Math.abs(view.x)<1.1&&Math.abs(view.y)<1.1
      }))
    },
    update(seconds){material.uniforms.seconds.value=seconds},
    dispose(){scene.remove(mesh);geometry.dispose();material.dispose()}
  }
}
