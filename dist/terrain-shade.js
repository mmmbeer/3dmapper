// Software WebGL cannot always allocate a depth map. Sweep the height
// field from the light-facing edge once, interpolating the horizon from
// the preceding row. The result is terrain-only and uses no extra draw.
export function sweepShadow(xyz,n,step,[x,y,z],horizon,shade){
  const across=Math.abs(x)>Math.abs(z)
  const major=across?x:z,minor=across?z:x
  const stride=across?1:n,side=across?n:1
  const slope=Math.abs(major)
  if(slope<.001||y<.001){shade.fill(0);return}
  const drop=step*y/slope,blend=Math.abs(minor)/slope
  const start=major<0?0:n-1,inc=major<0?1:-1
  for(let u=start;u>=0&&u<n;u+=inc){
    for(let v=0;v<n;v++){
      const i=u*stride+v*side
      const level=xyz[i*3+1]
      let shadow=level
      if(u!==start){
        const prev=i-inc*stride,other=v+(minor<0?-1:1)
        const edge=other<0||other>=n?0:horizon[prev+(other-v)*side]
        shadow=Math.max(level,horizon[prev]*(1-blend)+edge*blend-drop)
      }
      horizon[i]=shadow
      shade[i]=Math.min(1,(shadow-level)*9)
    }
  }
}
export function terrainShade(mesh){
  const {geometry,material}=mesh
  const {position}=geometry.attributes
  const n=Math.sqrt(position.count)
  const horizon=new Float32Array(position.count)
  const shade=new position.constructor(new Float32Array(position.count),1)
  geometry.setAttribute('hillShade',shade)
  material.defaultAttributeValues.hillShade=[0]
  const compile=material.onBeforeCompile
  material.onBeforeCompile=shader=>{
    compile(shader)
    shader.vertexShader='attribute float hillShade; varying float occlusionHill;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nocclusionHill=hillShade;')
    shader.fragmentShader='varying float occlusionHill;\n'+shader.fragmentShader.replace(
      '#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse*=1.-occlusionHill;')
  }
  material.needsUpdate=true
  return vector=>{
    sweepShadow(position.array,n,geometry.parameters.width/(n-1),vector,horizon,shade.array)
    shade.needsUpdate=true
  }
}
