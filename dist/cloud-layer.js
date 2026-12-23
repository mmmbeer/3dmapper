import * as T from './lib/three.module.min.js'
import {skyTint,skyDirection} from './sunlight.js'
import {rand,clamp} from './world.js'
import {cloudField,cloudsEnabled,smooth} from './cloud-banks.js'

// Piled cumulus, broad shelves, twin crowns and small detached wisps.
// The lower lobes sit along a common condensation level.
// Bake rotation and constant attributes once. Use unrounded centers for
// transparent ordering and keep the actual shader inputs in the packed row.
function buildParts(bank){
  const {seed,angle,radius}=bank,cos=Math.cos(angle),sin=Math.sin(angle)
  const r=i=>rand(i,seed,315),shape=seed%6
  const crown=[.46,.34,.57,.42,.29,.51][shape]
  const height=[1.05,.89,1.18,.92,.72,1.12][shape]
  const width=.79+.46*r(12)
  const peak=(r(1)-.5)*.72,items=[]
  // Ten lobes plus up to two wisps share a single backing store.
  const rows=new Float32Array(12*19)
  function add(x,y,z,a,b,c){
    const i=items.length,row=rows.subarray(i*19,(i+1)*19)
    y*=height;z*=width
    const u=cos*x-sin*z,v=cos*z+sin*x
    row[12]=u;row[13]=y;row[14]=v
    row[15]=i===0?0:.1+rand(i,seed,52)*6.18
    row[16]=a;row[17]=b*height;row[18]=c*width
    items.push({x:bank.x+u*radius,y:y*radius,z:bank.z+v*radius,row,depth:0,order:-1,listed:false})
  }
  add(0,.15,0,.83,.185,.41)
  add(peak,crown*.83,0,crown,crown*(.84+.25*r(2)),crown*.92)
  for(const side of [-1,1]){
    const n=side*10
    const h=.235+r(n+3)*.18+(shape===3?.09:0)
    add(side*.46,h*.85,r(n+4)*.18-.09,h*1.04,h*.93,h)
    const tip=.13+r(n+5)*.13
    add(side*.78,tip*.85,r(n+6)*.24-.12,tip*1.21,tip*.8,tip)
    for(let j=0;j<2;j++){
      const x=(r(30+n+j)-.5)*.45+(j-.5)*.7
      const size=.145+.16*r(35+n+j)
      add(x,size*.98,side*(.25+.12*r(38+n+j)),size*1.15,size,size*.9)
    }
    if(r(n+7)>.48)add(side*1.08,.1,r(n+8)*.4-.2,.115,.075,.095)
  }
  return items
}

// Both batches share the editor's cached landscape depth. Upload only
// on edits or reframing. A clock uniform drives the roll and slow drift.
const vertexShader=`
attribute vec4 bank, change, breeze, lobe;
attribute vec3 radii;
uniform float time, wind, lift;
varying float alpha, altitude, tone;
varying vec3 local;
void main(){
  float t=clamp((time-change.z)*change.w,0.,1.);
  float progress=smoothstep(0.,1.,t);
  float amount=mix(change.x,change.y,progress);
  vec3 p=bank.xyz;
  // Constant footprint on arrival. Decelerate horizontally into place.
  bool arriving=change.x==0. && change.y>0.;
  float size=bank.w*sqrt(arriving?change.y:amount);
  alpha=smoothstep(.005,.18,arriving?change.y:amount);
  p.x+=breeze.x*(arriving?(1.-t)*(1.-t*t):1.);
  if(arriving){
    alpha*=smoothstep(0.,1.,(time-change.z)*.64);
  }
  local=position;
  float cycle=breeze.z+time*wind*breeze.w;
  tone=clamp(breeze.y+.045*sin(cycle),0.,1.);
  #ifdef SHADOW
    p.xz+=position.xy*size*vec2(1.34,-.82);
    p.y=.045;
  #else
    // The base stays put. Neighboring lobes rise, curl over and
    // subside out of phase. Secondary billows follow a slower cycle.
    vec3 center=lobe.xyz,axes=radii;
    if(lobe.w>0.){
      float wave=cycle+lobe.w;
      float swell=.81+.34*sin(wave)+.14*sin(.63*cycle-2.*lobe.w);
      center.x+=.38*axes.x*cos(wave);
      center.z+=.16*axes.z*sin(.74*wave);
      center.y*=swell;
      axes*=vec3(.48+.52*swell,swell,.4+.6*swell);
    }
    vec3 offset=center+position*axes;
    altitude=offset.y;
    p.xz+=size*offset.xz;
    p.y+=size*lift*offset.y*.78;
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
const fragmentShader=`
uniform vec3 tint, sun;
varying float alpha, altitude, tone;
varying vec3 local;
void main(){
  #ifdef SHADOW
    float shade=1.-smoothstep(.12,1.,dot(local.xy,local.xy));
    gl_FragColor=vec4(vec3(.012,.052,.12)*tint,.26*shade*alpha);
  #else
    vec3 facet=normalize(cross(dFdx(local),dFdy(local)));
    vec3 n=normalize(mix(local,facet,.60));
    float light=clamp(.31+.59*altitude+.22*dot(n,sun)+.14*n.y,0.,1.);
    // Vary the reflected light while retaining white sunlit crowns.
    float cool=smoothstep(.05,.65,tone);
    float slate=smoothstep(.64,1.,tone);
    vec3 low=mix(vec3(.63,.55,.52),vec3(.35,.53,.76),cool);
    low=mix(low,vec3(.36,.39,.56),slate);
    vec3 high=mix(vec3(1.,.956,.86),vec3(.92,.97,1.),cool);
    high=mix(high,vec3(.84,.86,.95),slate);
    vec3 color=mix(low,high,light);
    gl_FragColor=vec4(color*tint,.97*alpha);
  #endif
  #include <colorspace_fragment>
}`
// Facets come from screen derivatives, so triangles can share vertices.
function puffGeometry(){
  const source=new T.IcosahedronGeometry(1,1).attributes.position
  const positions=[],indices=[],lookup=new Map()
  for(let i=0;i<source.count;i++){
    const p=[source.getX(i),source.getY(i),source.getZ(i)],key=p.join(',')
    if(!lookup.has(key)){
      lookup.set(key,positions.length/3)
      positions.push(...p)
    }
    indices.push(lookup.get(key))
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  return geometry.setIndex(indices)
}
function batch(scene,uniforms,shadow){
  const base=shadow?new T.PlaneGeometry(2,2):puffGeometry()
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',base.attributes.position)
  if(base.index)geo.setIndex(base.index)
  const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    defines:shadow?{SHADOW:1}:{},transparent:true,depthWrite:false})
  const mesh=new T.Mesh(geo,mat)
  mesh.layers.set(1)
  mesh.name=shadow?'Cloud shade':'Distant cumulus'
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.renderOrder=shadow?3:4
  scene.add(mesh)
  const stride=shadow?12:19,buffer=new T.InstancedInterleavedBuffer(new Float32Array(stride*(shadow?400:4800)),stride)
  buffer.setUsage(T.DynamicDrawUsage)
  for(const [name,n,start] of [['bank',4,0],['change',4,4],['breeze',4,8],['lobe',4,12],['radii',3,16]])
    if(start<stride)geo.setAttribute(name,new T.InterleavedBufferAttribute(buffer,n,start))
  return list=>{
    mesh.visible=list.length>0
    geo.instanceCount=list.length
    if(!list.length)return
    let offset=0
    for(const item of list){buffer.array.set(item.row,offset);offset+=stride}
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0,offset)
    buffer.needsUpdate=true
  }
}
// Intersect the horizontal approach with the visible map on first entry.
// Keep the resulting flight in world coordinates through pan and rotation.
function edgeRun(b,view){
  const m=view.elements,side=Math.sign(b.travel)
  const w=m[3]*b.x+m[7]+m[11]*b.z+m[15]
  const x=m[0]*b.x+m[4]+m[8]*b.z+m[12]
  let run=Math.abs(b.travel)
  for(const edge of [-1,1]){
    const speed=side*(edge*m[0]-m[3])
    if(speed<.0001)continue
    const distance=(w-edge*x)/speed
    if(distance>0)run=Math.min(run,distance+1.14*b.radius)
  }
  return side*run
}
function byDepth(a,b){return a.depth-b.depth||a.order-b.order}

// Retain the sorted subsequence when a few banks cross the view edge.
// Only newly visible puffs need inserting when the camera hasn't turned.
function syncPuffs(puffs,bases,rotated,e,lift){
  let order=0
  for(const b of bases)for(const p of b.parts){
    if(rotated||!p.listed){
      p.depth=p.x*e[8]+(b.row[1]+p.y*lift*.78)*e[9]+p.z*e[10]
    }
    p.order=order++
  }
  let count=0
  for(const p of puffs){
    if(p.order<0)p.listed=false
    else puffs[count++]=p
  }
  puffs.length=count
  for(const b of bases)for(const p of b.parts)if(!p.listed){
    puffs.push(p)
    p.listed=true
  }
  if(rotated||count<puffs.length)puffs.sort(byDepth)
  for(const p of puffs)p.order=-1
}

// Horizontal travel only expands the bound along X. A sphere around
// the entire flight includes large strips of invisible sea above and below.
function inView(frustum,sphere,travel){
  if(!travel)return frustum.intersectsSphere(sphere)
  for(const plane of frustum.planes){
    const sweep=Math.max(0,travel*plane.normal.x)
    if(plane.distanceToPoint(sphere.center)+sweep < -sphere.radius)return false
  }
  return true
}

export function cloudLayer(scene,land){
  const uniforms={time:{value:0},lift:{value:1},wind:{value:1},tint:skyTint,sun:skyDirection}
  let shapes,shadows,previous,motion,water,labels,signature,banks=[],end=0
  let field,lastBanks,lastFixed,camera,visible=false
  const bases=[],puffs=[],view=new T.Matrix4(),direction=new T.Vector3()
  const frustum=new T.Frustum(),sphere=new T.Sphere(),matrix=new T.Matrix4()
  function prepare(w,cam,revision,now,reduced=false,print=false){
    view.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    const key=w.seed+'/'+w.gridSize+'/'+cloudsEnabled(w)
    // Depth and seabed painting can refresh water without rebuilding scenery.
    if(key!==signature||motion!==revision||previous!==w.cells||water!==land?.reefHabitat||labels!==w.labels){
      water=land?.reefHabitat;labels=w.labels
      // A fixed seed and grid always produce the same bank indices.
      const old=key===signature?banks:[]
      if(key!==signature)field=cloudField()
      signature=key;motion=revision;previous=w.cells
      // Only trace new or unfinished flights. Reuse the old banks when
      // neither their coverage nor their remaining travel has changed.
      const next=field(w,(_,i)=>{
        const last=old[i]
        return !reduced&&(!last?.amount||now<last.start+last.duration)
      })
      let changed=next&&next.length!==banks.length
      for(let i=0;next&&i<next.length;i++){
        const b=next[i],last=old[i]
        const t=last?clamp((now-last.start)/last.duration):1
        const flying=last&&last.from===0&&last.amount>0&&t<1
        const offset=flying?last.travel*(1-t)*(1-t*t):0
        if(last?.amount===b.amount&&Math.abs(offset)<=Math.abs(b.travel)){
          next[i]=last
          continue
        }
        changed=true
        // Repaint during entry. Never jump a departing bank straight
        // onto the new island. Dissolve it where it was last visible.
        const from=!last?0:flying?last.amount*smooth((now-last.start)*.64):
          last.from+(last.amount-last.from)*smooth(t)
        const entering=b.amount>0&&from===0&&!reduced
        b.travel=entering?edgeRun(b,view):b.amount===0?offset:0
        b.start=now+(entering?Math.min(6,Math.abs(b.x)*.21)+b.phase*.22:0)
        b.duration=entering?2.7+Math.abs(b.travel)*.66+b.phase*.22:b.amount>from?3:.8
        b.from=reduced?b.amount:from
        b.parts=last?.parts
      }
      if(changed)banks=next
    }
    const fixed=reduced||print
    uniforms.time.value=fixed?0:now
    uniforms.wind.value=fixed?0:[.8,0,.6,1.35][w.atmosphere?.wind??0]
    uniforms.lift.value=clamp(cam.matrixWorld.elements[9]*1.32,.32,1)
    if(lastBanks===banks&&lastFixed===fixed&&matrix.equals(view)&&(!end||now<end))return visible
    lastBanks=banks;lastFixed=fixed
    frustum.setFromProjectionMatrix(matrix.copy(view))
    camera=cam
    return stage(now)
  }
  function stage(now){
    const e=camera.matrixWorld.elements,lift=uniforms.lift.value
    // Translation and zoom do not change the back-to-front order.
    // Check visible banks before touching their much larger puff lists.
    const rotated=direction.x!==e[8]||direction.y!==e[9]||direction.z!==e[10]
    direction.set(e[8],e[9],e[10])
    let count=0,membership=false,dirty=false
    end=0
    for(const b of banks){
      const moving=!lastFixed&&b.from!==b.amount&&now<b.start+b.duration
      if(!moving&&b.amount===0)continue
      const travel=moving?b.travel:0
      sphere.center.set(b.x,b.radius*.6*lift,b.z)
      sphere.radius=b.radius*1.7+.5
      if(!inView(frustum,sphere,travel))continue
      // Thin the foreground at close zoom so a new island can be painted.
      const distance=sphere.center.distanceTo(camera.position)/camera.zoom
      const fade=smooth((distance-6)/15)
      if(!fade)continue
      if(moving)end=Math.max(end,b.start+b.duration)
      if(bases[count]!==b)membership=true
      bases[count++]=b
      if(b.fade===fade&&b.moving===moving&&b.lift===lift)continue
      dirty=true
      b.fade=fade;b.moving=moving;b.lift=lift
      const row=b.row??=new Float32Array(12)
      row[0]=b.x;row[1]=(.54+b.phase*.05)*lift;row[2]=b.z;row[3]=b.radius
      row[4]=(moving?b.from:b.amount)*fade;row[5]=b.amount*fade
      row[6]=moving?b.start:-1;row[7]=moving?1/b.duration:1
      row[8]=travel;row[9]=b.tone;row[10]=b.phase
      row[11]=2*Math.PI/(155+110*rand(30,b.seed,93))
      b.parts??=buildParts(b)
      for(const p of b.parts)p.row.set(row)
    }
    if(count!==bases.length)membership=true
    bases.length=count
    if(membership||rotated)syncPuffs(puffs,bases,rotated,e,lift)
    if(puffs.length&&!shapes){
      shapes=batch(scene,uniforms,false)
      shadows=batch(scene,uniforms,true)
    }
    if(membership||dirty||rotated)shapes?.(puffs)
    if(membership||dirty)shadows?.(bases)
    visible=!!puffs.length
    return visible
  }
  function update(now){
    uniforms.time.value=now
    // Without another camera event, faded and offscreen instances would
    // otherwise stay in both draw calls for the entire idle session.
    if(end&&now>=end)stage(now)
    return now<end
  }
  return {prepare,update,get rolling(){return visible&&uniforms.wind.value>0}}
}
