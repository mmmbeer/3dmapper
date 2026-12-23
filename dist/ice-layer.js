import * as T from './lib/three.module.min.js'
import {sampleGrid} from './generation-core.js'
import {swellShader} from './water-shader.js'

const vertexShader=`
  uniform float seconds;
  uniform sampler2D ripples;
  attribute vec4 localSea;
  attribute vec4 localShore;
  varying vec3 surfacePoint;
  varying vec3 tint;
  varying float submersion;
  ${swellShader}
  void main(){
    vec3 center=instanceMatrix[3].xyz;
    vec3 relative=mat3(instanceMatrix)*position;
    float radius=length(instanceMatrix[0].xyz);
    float bed=localSea.w;
    vec3 wave;
    vec4 coast;
    float wind;
    vec3 shift=swellAt(center.xz,bed,localShore.w,localSea.xyz,vec4(localShore.xyz,0.),wave,wind,coast);
    // Sample once at the center. All vertices share the same heave and
    // rotation, with a gentler response for large, heavy pieces.
    float response=mix(.85,.54,smoothstep(.09,.43,radius));
    float level=shift.z-wave.z+wave.z*response;
    vec2 slope=clamp(wave.xy*response*.45,vec2(-.05),vec2(.05));
    submersion=max(0.,-position.y);
    if(position.y<0.)relative.y=-submersion*min(radius*1.24,max(.04,bed*.92));
    vec3 axis=normalize(vec3(-slope.y,0.,slope.x)+vec3(0.,1.e-7,0.));
    float angle=length(slope);
    relative=relative*cos(angle)+cross(axis,relative)*sin(angle)+axis*dot(axis,relative)*(1.-cos(angle));
    vec3 p=center+relative;
    p.y+=level;
    tint=color;
    surfacePoint=p;
    // The solid map bed is drawn at y=0. Project submerged facets onto
    // the water plane along a refracted sightline, keeping depth for tint.
    if(p.y<level){
      vec3 ray=refract(normalize(p-cameraPosition),vec3(0.,1.,0.),.75);
      p.xz-=ray.xz*(level-p.y)/max(.2,-ray.y);
      p.y=level;
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`

const fragmentShader=`
  uniform sampler2D ripples;
  uniform float seconds;
  varying vec3 surfacePoint;
  varying vec3 tint;
  varying float submersion;
  void main(){
    vec3 N=normalize(cross(dFdx(surfacePoint),dFdy(surfacePoint)));
    vec3 view=normalize(cameraPosition-surfacePoint);
    vec3 light=normalize(vec3(-18.,28.,11.));
    float sun=max(0.,dot(N,light));
    float rim=pow(1.-clamp(dot(N,view),0.,1.),3.);
    float shine=pow(max(0.,dot(N,normalize(light+view))),39.);
    vec3 ice=tint*(.65+.56*sun);
    float alpha;
    #ifdef UNDERWATER
      float ripple=texture2D(ripples,surfacePoint.xz*.64-vec2(.016,.064)*seconds).b-.5;
      float depth=clamp(submersion+.075*ripple,0.,1.);
      ice=mix(ice,vec3(.015,.36,.54),.36+.56*depth);
      alpha=(.70+.065*ripple)*(1.-smoothstep(.03,.78,depth));
    #else
      // Translucent blue sides, a clear viewing-angle highlight and
      // increasingly opaque snow on upward facing facets.
      float snow=smoothstep(.46,.92,N.y)*smoothstep(.35,.86,tint.r);
      float shade=smoothstep(.06,.85,sun);
      vec3 glaze=mix(vec3(.09,.54,.78),vec3(.48,.84,.94),shade);
      ice=mix(ice,glaze,mix(.46,.12,snow));
      ice+=vec3(.15,.21,.24)*rim+vec3(.09,.13,.16)*shine;
      alpha=mix(.72,.96,snow)+.045*rim;
    #endif
    gl_FragColor=vec4(ice,alpha);
    #include <colorspace_fragment>
  }`

// One pair of draws per populated shape. Reuse the water clock and noise
// texture and only sample the terrain attributes when the map changes.
export function iceLayer(water,n){
  const {seconds,ripples}=water.material.uniforms
  const {depthBelow,connected,shore,exposure}=water.geometry.attributes
  const materials=[true,false].map(under=>new T.ShaderMaterial({
    uniforms:{seconds,ripples},defines:under?{UNDERWATER:1}:{},
    transparent:true,depthWrite:false,vertexColors:true,vertexShader,fragmentShader
  }))
  const batches=new Set()
  function sampler(attribute,component){
    const field={getY:i=>attribute.getComponent(i,component)}
    return (x,z)=>sampleGrid(x,z,field,n)
  }
  const values=[sampler(exposure,0),sampler(exposure,1),sampler(exposure,2),sampler(depthBelow,0),
    sampler(shore,0),sampler(shore,1),sampler(shore,2),sampler(connected,0)]
  function fill({count,matrices,sea,edge}){
    for(let i=0;i<count;i++){
      const x=matrices[i*16+12],z=matrices[i*16+14]
      for(let j=0;j<8;j++)(j<4?sea:edge).array[i*4+j%4]=values[j](x,z)
    }
    sea.needsUpdate=edge.needsUpdate=true
  }
  function attach(group,shape,{matrices,count}){
    const attribute=()=>new T.InstancedBufferAttribute(new Float32Array(count*4),4)
    const batch={matrices,count,sea:attribute(),edge:attribute()}
    fill(batch)
    batches.add(batch)
    const cut=shape.userData.waterline
    for(let i=0;i<2;i++){
      const geometry=shape.clone()
      geometry.setDrawRange(i?cut:0,i?shape.attributes.position.count-cut:cut)
      geometry.setAttribute('localSea',batch.sea)
      geometry.setAttribute('localShore',batch.edge)
      const mesh=new T.InstancedMesh(geometry,materials[i],0)
      mesh.name=i?'Floating ice':'Submerged ice'
      mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices.subarray(0,count*16),16)
      mesh.count=count
      mesh.layers.set(1)
      mesh.renderOrder=i?0:-2
      mesh.addEventListener('dispose',()=>{geometry.dispose();batches.delete(batch)})
      group.add(mesh)
    }
  }
  return {attach,refresh(){batches.forEach(fill)}}
}
