import {MeshPhongMaterial} from './lib/three.module.min.js'
import {span} from './world.js'

// The terrain and its continuation share the same world-space lattice.
export const hexShader=`
    vec2 period=vec2(1.73205081,3.);
    vec2 a=mod(p+period*.5,period)-period*.5;
    vec2 b=mod(p,period)-period*.5;
    vec2 offset=dot(a,a)<dot(b,b)?a:b;
    vec2 d=abs(offset);
    float edge=.8660254-max(dot(d,vec2(.5,.8660254)),d.x);
    float line=1.-smoothstep(.0,.8*max(length(fwidth(p)),.002),edge);
    float fade=all(lessThanEqual(abs(p-offset),gridLimit))?1.:0.;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,1.,.93),line*grid*fade*(land.y>.02?.19:.105));
`

// Keep the editor backdrop unchanged. While printing, match the height,
// lighting and coordinates of the terrain's outer band of deep water.
export function printOcean(ocean,grid,gridLimit){
  const sea=new MeshPhongMaterial({color:ocean.material.color,specular:0x000000})
  sea.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{grid,gridLimit})
    s.vertexShader='varying vec3 land;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      land=(modelMatrix*vec4(position,1.)).xyz;
    `)
    s.fragmentShader='varying vec3 land; uniform vec2 gridLimit; uniform float grid;\n'+
      s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 p=land.xz;
        if(max(abs(p.x),abs(p.y))<${span/2}.)discard;
        ${hexShader}
      `)
  }
  return (corners,showGrid)=>{
    const {material,scale,position}=ocean
    const oldScale=scale.clone(),y=position.y,limit=gridLimit.value.clone(),old=grid.value
    const radius=Math.max(...corners.map(p=>Math.max(Math.abs(p.x),Math.abs(p.z))))+2
    scale.setScalar(2*radius/ocean.geometry.parameters.width)
    position.y=0
    ocean.material=sea
    gridLimit.value.setScalar(radius)
    grid.value=showGrid?1:0
    return ()=>{
      grid.value=old
      gridLimit.value.copy(limit)
      ocean.material=material
      position.y=y
      scale.copy(oldScale)
    }
  }
}
