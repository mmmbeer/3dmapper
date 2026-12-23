import {ripples} from './water-texture.js'
import {skyTint} from './sunlight.js'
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
    const path=[]
    let run=0
    function append(p){
      path.push({x:p.x,z:p.z,width:p.width,h:height(p.x,p.z),run,time:0,rapid:0,foam:0})
    }
    append(first.a)
    for(let e=first;e;e=through(e.to)?e.to.out[0]:null){
      run+=e.length
      append(e.b)
    }
    downhill(path,lines)
  }
  return lines
}

// A hand-drawn ridge crossing or a later terrain edit can put a crest
// inside a reach. Split the animation at real crests and troughs on the
// finished mesh. Ignore shallow ripples within a channel's carving depth.
function downhill(path,lines){
  let start=0,extreme=0,rising=false
  function emit(end){
    if(end===start)return
    const line=path.slice(start,end+1)
    if(rising)line.reverse()
    // Adjacent runs have independent times, tangents and landing foam.
    line[0]={...line[0]}
    line[line.length-1]={...line.at(-1)}
    const origin=line[0].run
    for(const p of line)p.run=Math.abs(p.run-origin)
    animate(line)
    lines.push(line)
    start=end
  }
  for(let i=1;i<path.length;i++){
    const rise=(path[i].h-path[extreme].h)*(rising?-1:1)
    if(rise<=0)extreme=i
    else if(rise>.065){
      // A level run leading into the first climb belongs to that
      // descent. Avoid inventing a source on the flat apron.
      if(rising||start||path[0].h-path[extreme].h>.065)emit(extreme)
      rising=!rising
      extreme=i
    }
  }
  emit(path.length-1)
}

function animate(line){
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
    const rapid=clamp((grade-.23)/.49)*clamp((a.h-.08)*6)
    a.rapid=Math.max(a.rapid,rapid)
    b.rapid=rapid
    b.time=a.time+(b.run-a.run)/speed
  }
  whitewater(line)
}

// Group adjacent steep facets into one descent. A sloping bed makes
// rapids. A substantial, concentrated drop also gets a lip and a plunge.
function whitewater(line){
  let first=0,peak=0
  for(let i=1;i<=line.length;i++){
    const a=line[i-1],b=line[i]
    const grade=b?(a.h-b.h)/(b.run-a.run):0
    if(grade>.76){
      if(!first)first=i
      peak=Math.max(peak,grade)
      continue
    }
    if(!first)continue
    const lip=line[first-1],drop=lip.h-a.h,length=a.run-lip.run
    if(peak>1.2&&drop>.32&&drop>length){
      const fall={lip:{run:lip.run,h:lip.h},base:{run:a.run,x:a.x,z:a.z,h:a.h,width:a.width},drop,length}
      for(let k=first;k<i;k++)line[k].fall=fall
      // The boil spreads a little way downstream of the landing.
      for(let k=i-1;k<line.length&&line[k].run<a.run+.34;k++){
        line[k].foam=Math.max(line[k].foam,1-(line[k].run-a.run)/.34)
      }
    }
    first=peak=0
  }
}

// Soft camera-facing puffs with a fast initial rise and a fading drift.
// One shared clock drives the mist, the whitewater and the current.
function spray(scene,falls,seconds){
  if(!falls.length)return
  const geometry=new T.PlaneGeometry(1,1)
  const material=new T.ShaderMaterial({
    uniforms:{skyTint,seconds},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float seconds;
      varying vec2 corner;
      varying float opacity;
      void main(){
        float seed=instanceMatrix[0].x;
        float scale=instanceMatrix[1].y;
        float age=fract(seconds*(.48+.24*fract(seed*41.))+seed);
        float angle=seed*43.;
        vec3 center=instanceMatrix[3].xyz;
        center.xz+=vec2(cos(angle),sin(angle))*scale*(.18+.62*age);
        center.y+=scale*(1.7*age-.55*age*age);
        vec4 view=modelViewMatrix*vec4(center,1.);
        view.xy+=position.xy*scale*(.7+1.42*age);
        gl_Position=projectionMatrix*view;
        corner=position.xy*2.;
        opacity=.42*smoothstep(0.,.13,age)*(1.-smoothstep(.22,1.,age));
      }`,
    fragmentShader:`
      uniform vec3 skyTint;
      varying vec2 corner;
      varying float opacity;
      void main(){
        float density=1.-smoothstep(.04,1.,dot(corner,corner));
        gl_FragColor=vec4(skyTint*vec3(.87,.97,1.),density*opacity);
        #include <colorspace_fragment>
      }`
  })
  const count=9,mesh=new T.InstancedMesh(geometry,material,count*falls.length)
  const matrix=new T.Matrix4()
  falls.forEach(({base,drop},i)=>{
    const scale=clamp(.085+base.width*.65+drop*.06,.12,.27)
    for(let j=0;j<count;j++){
      matrix.makeScale((j+.5)/count+i*.371,scale,1)
      matrix.setPosition(base.x,base.h+.014,base.z)
      mesh.setMatrixAt(i*count+j,matrix)
    }
  })
  mesh.name='Waterfall mist'
  mesh.frustumCulled=false
  mesh.layers.set(1)
  mesh.renderOrder=2
  scene.add(mesh)
  return mesh
}

export function currents(scene,channels,height,atlas){
  if(!channels.length)return
  const lines=currentLines(channels,height)
  if(!lines.length)return
  const positions=[],flow=[],indices=[],white=[],falls=[]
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
      if(p.fall?.base.run===p.run)falls.push(p.fall)
      const steps=Math.max(p.fall?4:1,Math.ceil((p.run-a.run)/spacing))
      for(let j=i===1?0:1;j<=steps;j++){
        const t=j/steps,k=positions.length/3
        const run=mix(a.run,p.run,t),time=mix(a.time,p.time,t)+offset
        const fade=clamp(Math.min(run,length-run)/.14)
        const fall=p.fall
        const progress=fall?clamp((run-fall.lip.run)/fall.length):0
        // A falling sheet leaves the lip nearly horizontal, then
        // accelerates down onto the bed. Limit the gap on tall slopes.
        const sheet=fall?fall.lip.h-fall.drop*progress*progress:0
        const plunge=fall?Math.sin(Math.PI*progress)**.45:0
        const foam=mix(a.foam,p.foam,t)
        const rapid=mix(a.rapid,p.rapid,t)
        const spread=1+Math.max(foam*.55,plunge*.55,rapid*.16)
        const halfWidth=.47*mix(a.width,p.width,t)
        const size=spread+Math.max(0,.046/halfWidth-1)*Math.max(plunge,foam)
        for(const side of [-1,0,1]){
          const x=mix(a.x,p.x,t)+side*size*mix(a.nx,p.nx,t)
          const z=mix(a.z,p.z,t)+side*size*mix(a.nz,p.nz,t)
          const y=height(x,z)
          const lift=clamp(sheet-y,0,.21)*plunge
          positions.push(x,y+.008+lift,z)
          flow.push(time,side,fade*clamp(y/.045))
          white.push(rapid,plunge,foam,progress)
        }
        if(j)for(let v=k;v<k+2;v++)indices.push(v-3,v-2,v,v,v-2,v+1)
      }
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('current',new T.Float32BufferAttribute(flow,3))
  geometry.setAttribute('whitewater',new T.Float32BufferAttribute(white,4))
  geometry.setIndex(indices)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{skyTint,seconds:{value:0},routes:{value:atlas},ripples:{value:ripples()}},
    vertexShader:`
      attribute vec3 current;
      attribute vec4 whitewater;
      varying vec3 stream;
      varying vec4 water;
      varying vec2 coord;
      void main(){
        coord=vec2(position.x,-position.z)/64.+.5;
        stream=current;
        water=whitewater;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform vec3 skyTint;
      uniform float seconds;
      uniform sampler2D routes;
      uniform sampler2D ripples;
      varying vec3 stream;
      varying vec4 water;
      varying vec2 coord;
      void main(){
        vec4 river=texture2D(routes,coord);
        float wet=smoothstep(.015,.12,river.b-river.r)*river.a;
        float t=stream.x-seconds;
        float side=stream.y;
        // Travel time, not straight-line distance, carries the surface
        // around bends. Curve the wavefront back towards both banks.
        float wake=t+side*side*.48;
        vec3 roll=texture2D(ripples,vec2(wake*.103,side*.163)).rgb-.5;
        vec3 rill=texture2D(ripples,vec2(wake*.23-seconds*.018,side*.29+roll.z*.07)).rgb-.5;
        float crest=roll.r+.48*rill.g+.36*roll.b;
        float glint=smoothstep(.14,.39,crest);
        float dark=smoothstep(.04,.31,-crest);
        float alpha=wet*stream.z*(1.-smoothstep(.65,1.,abs(side)))*(.13+.47*glint+.29*dark);
        float rapid=water.x;
        float fall=water.y;
        float foam=water.z;
        // Broken crests tumble down the rapids. Streaks stretch as
        // the sheet plunges, then break up into a foamy pool.
        float wave=t*7.4+side*1.8+1.3*sin(side*5.+t*3.);
        float churn=.5+.27*sin(wave)+.23*cos(t*13.1-side*4.);
        float froth=smoothstep(.23,.84,churn+.35*roll.z+.31*rill.y);
        float ribbon=.5+.5*cos(side*9.+1.2*sin(water.w*9.-seconds*5.+side));
        float streak=.5+.5*sin(water.w*19.-seconds*10.+side*4.);
        float spray=max(foam*(.56+.39*froth),fall*(.43+.37*ribbon+.19*streak));
        float edge=1.-smoothstep(.72,1.,abs(side));
        float white=max(spray,wet*rapid*(.19+.72*froth)*stream.z)*edge;
        vec3 ink=mix(vec3(.71,.96,1.),vec3(.9,.99,1.),froth);
        vec3 flow=mix(vec3(.025,.38,.47),vec3(.64,.96,1.),glint);
        flow=mix(flow,vec3(.001,.061,.112),dark);
        gl_FragColor=vec4(skyTint*mix(flow,ink,smoothstep(.01,.34,white)),max(alpha,white));
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='River currents'
  mesh.layers.set(1)
  scene.add(mesh)
  const mist=spray(scene,falls,material.uniforms.seconds)
  const view=new T.Vector3()
  return {
    visible(camera){
      return lines.some(line=>line.some(p=>{
        view.set(p.x,p.h,p.z).project(camera)
        return view.z>=-1&&view.z<=1&&Math.abs(view.x)<1.1&&Math.abs(view.y)<1.1
      }))
    },
    update(seconds){material.uniforms.seconds.value=seconds},
    dispose(){
      scene.remove(mesh)
      geometry.dispose()
      material.dispose()
      if(mist){
        scene.remove(mist)
        mist.geometry.dispose()
        mist.material.dispose()
        mist.dispose()
      }
    }
  }
}
