import * as T from './lib/three.module.min.js'
import {sampleGrid} from './generation-core.js'
import {seafloorDetail} from './seafloor-texture.js'
import {cutsSeabed,reliefIndex,bedProfile} from './terrain-lines.js'
import {sculptBed} from './bathymetry.js'
import {clamp,noise} from './world.js'

// Displace only the rendered terrain and its shadow caster. The ocean,
// picking, hydrology and grades share the original sea-level positions.
export function seabed(mesh,fields,n){
  const {depthBelow,pond}=fields
  const position=mesh.geometry.attributes.position
  const drop=new T.BufferAttribute(new Float32Array(position.count),1)
  const sand=new T.BufferAttribute(new Float32Array(position.count),1)
  const rough=new Float32Array(position.count)
  // Signed relief keeps trenches visible where deep water already reaches
  // the darkest depth tint. Share the displaced bed with reefs and kelp.
  const cut=new T.BufferAttribute(new Int8Array(position.count),1,true)
  mesh.geometry.setAttribute('floorCut',cut)
  let lastSeed,sculpted=false,lineKey,lines
  function submerged(line){
    if(!cutsSeabed(line))return false
    // A wet centerline can still reshape a beach with the brush edge.
    for(const i of reliefIndex([line],n).keys()){
      if(depthBelow[i]<=0||pond[i]||position.getY(i)>0)return false
    }
    return true
  }
  mesh.geometry.setAttribute('floorDrop',drop)
  mesh.geometry.setAttribute('floorSand',sand)
  // Refined roadbeds use the same material with no submerged vertices.
  mesh.material.defaultAttributeValues={floorDrop:[0],floorSand:[0],floorCut:[0],bedCoast:[0,0,1,0]}
  function displace(shader){
    shader.vertexShader='attribute float floorSand,floorCut; attribute vec4 bedCoast; varying vec4 bottom; attribute float floorDrop;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      bottom=vec4(floorSand,bedCoast.z*2.4,bedCoast.w,floorCut); if(position.y<=0.)transformed.y-=floorDrop;`)
  }
  mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  mesh.customDepthMaterial.onBeforeCompile=displace
  function refresh(w,indices){
    // A sculpted patch may be removed or layered over another one.
    // Rebuild from raw depths whenever either map has underwater relief.
    const strokes=w.terrainLines?.filter(cutsSeabed)
    const key=strokes?.length?JSON.stringify(strokes):undefined
    const changedLines=key!==lineKey
    if(changedLines){
      lineKey=key
      lines=reliefIndex(strokes,n)
    }
    const before=sculpted
    sculpted=Object.values(w.features??{}).some(f=>f.bed)
    if(indices&&!changedLines&&!before&&!sculpted&&lastSeed===w.seed){
      let changed=false
      for(const i of indices){
        const prior=drop.array[i]
        update(i)
        if(lines?.has(i))shape(i,lines.get(i))
        if(prior!==drop.array[i])changed=true
      }
      if(changed)drop.needsUpdate=true
      if(lines)cut.needsUpdate=true
      return
    }
    sand.array.fill(0)
    if(w.seed!==lastSeed){
      lastSeed=w.seed
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),z=position.getZ(i)
        const bend=noise(x*.41,z*.41,w.seed+6201)-.5
        rough[i]=.115*bend+.044*(noise(x*1.75+bend,z*2.1,w.seed+6202)-.5)
      }
    }
    for(let i=0;i<position.count;i++)update(i)
    if(sculpted)sculptBed(w,n,drop.array,sand.array)
    if(changedLines)cut.array.fill(0)
    if(lines)for(const [i,hit] of lines)shape(i,hit)
    if(lines||changedLines)cut.needsUpdate=true
    drop.needsUpdate=sand.needsUpdate=true
  }
  function shape(i,hit){
    const d=drop.array[i]
    const amount=bedProfile(hit,rough[i])*clamp((d-.035)/.14)
    const room=amount>0?Math.min(.49,.965-d):Math.min(.46,d-.045)
    drop.array[i]=d+amount*Math.max(0,room)
    cut.array[i]=Math.round(amount*127)
  }
  function update(i){
    const d=depthBelow[i]
    if(d<=0||pond[i]||position.getY(i)>0){drop.array[i]=0;return}
    // Give shallow reefs room to grow. Ease back to the flat ocean at
    // the print boundary so an oversize export has no visible step.
    const edge=32-Math.max(Math.abs(position.getX(i)),Math.abs(position.getZ(i)))
    drop.array[i]=Math.min(.88,d+(.145+rough[i])*clamp(d/.135))*clamp(edge/1.2)
  }
  const field={getY:i=>position.getY(i)>0?-position.getY(i):drop.array[i]}
  function shade(shader){
    displace(shader)
    shader.uniforms.sediment={value:seafloorDetail()}
    shader.fragmentShader='varying vec4 bottom; uniform sampler2D sediment;\n'+shader.fragmentShader
  }
  return {refresh,shade,submerged,depth:(x,z)=>sampleGrid(x,z,field,n)}
}

// Sample the true bottom, not the camera-projected grid coordinates.
// Keep the gradients outside the water branch so mip levels remain defined
// on pixels that straddle the shoreline.
export const floorColor=`
    vec2 bedUV=land.xz*detailScale;
    vec2 bedX=dFdx(bedUV),bedY=dFdy(bedUV);
    float bedBump=0.;
    if(land.y<0.){
      float depth=-land.y;
      float offshore=smoothstep(.10,1.65,bottom.y);
      float headland=bottom.z*(1.-offshore);
      float deepWater=smoothstep(.13,.8,depth);
      float edge=1.-smoothstep(29.,32.,max(abs(land.x),abs(land.z)));
      float bedFade=edge*smoothstep(0.,.095,depth);
      mat2 turn=mat2(.8,.6,-.6,.8);
      vec4 bank=textureGrad(sediment,bedUV*.103,bedX*.103,bedY*.103);
      vec2 bent=bedUV+.19*(bank.r-.5)*vec2(.7,1.);
      vec4 slab=textureGrad(sediment,bent*.43,bedX*.43,bedY*.43);
      vec4 chip=textureGrad(sediment,turn*bent*1.17,turn*bedX*1.17,turn*bedY*1.17);
      float patchiness=.74*(bank.r-.59)+.38*(slab.r-.56)+.16*(chip.r-.56);
      float drift=smoothstep(.0,.87,bottom.x*(1.+.64*patchiness));
      float bedrock=smoothstep(.04,1.,.135+.85*deepWater+.12*offshore+.57*headland+patchiness-.55*drift);
      float blocks=smoothstep(.03,.42,slab.b);
      float chips=smoothstep(.04,.46,chip.b);
      float stones=bedrock*(.27+.73*blocks)+(.12+.49*bedrock)*chips*(1.-blocks);
      float ripple=slab.g-.5;
      float grains=chip.g-.5;
      vec3 sandTint=mix(vec3(.68,.76,.45),vec3(.095,.60,.51),smoothstep(.02,.34,depth));
      sandTint+=vec3(.12,.06,-.014)*drift;
      sandTint*=1.+.35*ripple+.24*grains+.27*patchiness;
      vec3 rockTint=vec3(.082,.32,.34)*(.45+slab.a+.49*chip.a+.24*patchiness);
      vec3 shelf=mix(sandTint,rockTint,stones);
      // Attenuate both materials under the same column of water.
      // Larger outcrops interrupt the gravel further down the slope.
      float outcrop=smoothstep(.19,.65,bank.b);
      float detail=mix(1.12*(slab.a-.5),1.37*(bank.a-.56),.67*outcrop)
        +.49*(chip.a-.5)+.51*patchiness;
      vec3 deepTint=vec3(.011,.093,.218)*(1.+detail*(.32+.93*bedrock));
      shelf=mix(shelf,deepTint,deepWater);
      diffuseColor.rgb=mix(diffuseColor.rgb,shelf,bedFade*.72);
      float relief=bottom.w*bedFade;
      diffuseColor.rgb*=1.-.54*max(0.,relief);
      diffuseColor.rgb=mix(diffuseColor.rgb,sandTint,.38*max(0.,-relief));
      bedBump=bedFade*mix(.0038*ripple+.0014*grains,.014*slab.b+.004*chip.b+.03*deepWater*bank.b,bedrock);
    }
    vec2 bedSlope=(vec2(bedY.y,-bedY.x)*dFdx(bedBump)+vec2(-bedX.y,bedX.x)*dFdy(bedBump))
      *sign(bedX.x*bedY.y-bedX.y*bedY.x)/max(1.e-9,abs(bedX.x*bedY.y-bedX.y*bedY.x));
    slope+=clamp(bedSlope,vec2(-.22),vec2(.22))*smoothstep(.0,.045,-land.y);
`
