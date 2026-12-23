import * as T from './lib/three.module.min.js'
import {rand,mix,clamp} from './world.js'

// One seamless, mipmapped detail map shared by land and all paving batches.
// Red stores soil patches, green grit, blue tufts and alpha small stones.
let detail
export function groundDetail(){
  if(detail)return detail
  const n=256,data=new Uint8Array(n*n*4)
  function field(x,y,size,seed){
    const u=x*size/n,v=y*size/n,i=Math.floor(u),j=Math.floor(v)
    const a=u-i,b=v-j
    const at=(x,y)=>rand(x%size,y%size,seed)
    const row=j=>mix(at(i,j),at(i+1,j),a*a*(3-2*a))
    return mix(row(j),row(j+1),b*b*(3-2*b))
  }
  const byte=v=>Math.round(clamp(v)*255)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4
    const f=field(x,y,5,3)*.52+field(x,y,11,7)*.26+field(x,y,24,9)*.14+field(x,y,55,2)*.08
    data[i]=byte(.5+(f-.5)*1.45)
    data[i+1]=byte(.53*field(x,y,68,4)+.47*rand(x,y,1))
    data[i+2]=114
    data[i+3]=110
  }
  // Wrap individual blade tips and pebble rims across texture boundaries.
  const index=(x,y)=>((Math.round(y)&255)*n+(Math.round(x)&255))*4
  for(let k=0;k<3100;k++){
    const x=rand(k,1,6)*n,y=rand(k,2,6)*n
    const lean=field(x,y,7,2)*1.6-.8
    for(let j=0;j<4;j++){
      const h=2+rand(k,j,13)*5,dx=lean+rand(k,j,8)*1.3-.65
      const px=x+rand(k,j,31)*4,py=y+rand(k,j,32)*3
      for(let t=0;t<=h;t++)data[index(px+dx*t,py-t)+2]=byte(.18+.76*t/h)
    }
    const r=1+rand(k,2,7)**3*3
    for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){
      const d=(a*a+1.6*b*b)/(r*r)
      if(d<=1)data[index(x+a,y+b)+3]=byte(.32+.42*(1-d)-.26*(a+b)/r)
    }
  }
  detail=new T.DataTexture(data,n,n)
  detail.wrapS=detail.wrapT=T.RepeatWrapping
  detail.generateMipmaps=true
  detail.magFilter=T.LinearFilter
  detail.minFilter=T.LinearMipmapLinearFilter
  detail.needsUpdate=true
  return detail
}

// Sampling climate in world coordinates also covers the refined roadbed
// triangles and avoids introducing discontinuities along the cut edges.
export function soilMap(fields,n,normals){
  const pixels=new Uint8Array((n+1)**2*4)
  const map=new T.DataTexture(pixels,n+1,n+1)
  map.minFilter=map.magFilter=T.LinearFilter
  const minerals=new Uint8Array((n+1)**2*4)
  const crust=new T.DataTexture(minerals,n+1,n+1)
  crust.minFilter=crust.magFilter=T.LinearFilter
  function refresh(indices){
    const s=n+1,step=128/n
    let rounded=false,soilChanged=!indices,rockChanged=!indices
    function update(k){
      const i=4*k
      if(!rockChanged&&(minerals[i]!==fields.lava[k]||minerals[i+1]!==fields.glacial[k]||
        minerals[i+2]!==fields.snowfield[k]||minerals[i+3]!==fields.drifts[k]))rockChanged=true
      if(!soilChanged&&(pixels[i]!==fields.marsh[k]||pixels[i+1]!==Math.round(255*fields.arid[k])||
        pixels[i+2]!==fields.frost[k]||pixels[i+3]!==Math.round(255*fields.treeCover[k])))soilChanged=true
      minerals[4*k]=fields.lava[k]
      minerals[4*k+1]=fields.glacial[k]
      minerals[4*k+2]=fields.snowfield[k]
      minerals[4*k+3]=fields.drifts?.[k]??0
      // Blend neighboring slopes only on wind-shaped ground. Hard rock
      // retains its faceted lighting, even on the same hex.
      if(normals&&minerals[4*k+3]&&k>s&&k<fields.base.length-s&&k%s&&k%s<n){
        const dx=fields.base[k-1]-fields.base[k+1],dz=fields.base[k-s]-fields.base[k+s]
        const d=Math.hypot(dx,step,dz)
        normals.setXYZ(k,dx/d,step/d,dz/d)
        rounded=true
      }else if(normals&&normals.getY(k)!==1){
        normals.setXYZ(k,0,1,0)
        rounded=true
      }
      pixels[4*k]=fields.marsh[k]
      pixels[4*k+1]=Math.round(255*fields.arid[k])
      pixels[4*k+2]=fields.frost[k]
      pixels[4*k+3]=Math.round(255*fields.treeCover[k])
    }
    if(indices){
      // Smoothed dune normals use the four neighboring heights.
      for(const k of indices){
        update(k)
        if(fields.drifts[k-1])update(k-1)
        if(fields.drifts[k+1])update(k+1)
        if(fields.drifts[k-s])update(k-s)
        if(fields.drifts[k+s])update(k+s)
      }
    }else for(let k=0;k<fields.marsh.length;k++)update(k)
    if(rounded)normals.needsUpdate=true
    if(rockChanged)crust.needsUpdate=true
    if(soilChanged)map.needsUpdate=true
  }
  return {map,crust,refresh}
}

export const landColor=`
    vec4 cover=texture2D(soils,((p/64.+.5)*soilSize+.5)/(soilSize+1.));
    vec2 terrainUV=p*detailScale;
    vec4 wide=texture2D(surfaceDetail,terrainUV*.129);
    vec2 warped=terrainUV+vec2(wide.r-.5,wide.g-.5)*.116;
    vec4 patchwork=texture2D(surfaceDetail,mat2(.84,.54,-.54,.84)*warped*.49);
    vec4 closeup=texture2D(surfaceDetail,terrainUV*1.28+patchwork.rg*.035);
    float onLand=smoothstep(.015,.14,land.y);
    float wet=cover.r*(1.-cover.b)*onLand;
    float growth=smoothstep(.014,.145,diffuseColor.g-diffuseColor.r*.81);
    float grass=growth*(1.-max(cover.g,cover.b))*(1.-.56*cover.a)*onLand;
    float shade=.54*(wide.r-.5)+.53*(patchwork.r-.5)+.25*(closeup.r-.5);
    float blades=closeup.b*.68+patchwork.b*.32-.45;
    float gravel=closeup.a-.44;
    float specks=closeup.g-.5;
    float tuft=smoothstep(-.14,.22,shade+.14*(patchwork.g-.5));
    vec3 turf=mix(vec3(.70,.81,.80),vec3(1.18,1.03,.86),tuft);
    vec3 soil=diffuseColor.rgb*mix(vec3(1.),turf,grass);
    soil*=1.+shade*(.5+grass*.37)+specks*.31+mix(.43*gravel,.62*blades,grass);
    // Dark peat surrounds shallow pools, with a fringe of yellow sedge.
    // These are surface markings only. They never alter the watershed.
    float patchLevel=.49*patchwork.r+.31*wide.r+.2*closeup.r+.08*specks;
    float pools=1.-smoothstep(.36,.42,patchLevel);
    vec3 fen=mix(vec3(.106,.124,.061),vec3(.28,.44,.124),smoothstep(.39,.63,patchLevel));
    fen*=1.+blades*.78+specks*.31;
    fen=mix(fen,vec3(.038,.171,.162)*(.98+.33*specks+.42*patchwork.g),pools);
    soil=mix(soil,fen,.84*wet);
    // World-space fissures join across strokes and fade into cooled edges.
    vec4 minerals=texture2D(lavaSoil,((p/64.+.5)*soilSize+.5)/(soilSize+1.));
    float basalt=minerals.r;
    float frozen=smoothstep(.12,.89,minerals.g)*(1.-trail.a);
    float sheet=frozen*smoothstep(.012,.05,land.y)*(1.-smoothstep(.075,.14,land.y));
    onLand=max(onLand,sheet);
    float glacier=frozen*onLand;
    float aa=min(.16,length(fwidth(p))*2.7);
    float powder=smoothstep(.12,.9,minerals.b)*onLand;
    soil=mix(soil,diffuseColor.rgb*(1.+.17*shade+.09*specks),powder);
    // Composite a translucent ice layer over the shaded ground. Keeping
    // the ground opaque preserves depth, water edges and route ordering.
    float iceAlpha=0.;
    if(glacier>.001){
      float depth=smoothstep(.22,.78,wide.r*.65+patchwork.r*.35);
      iceAlpha=glacier*mix(.26,.48,depth);
      vec3 ice=mix(vec3(.48,.84,.94),vec3(.09,.54,.78),depth);
      vec3 bed=mix(soil,diffuseColor.rgb*(1.+.19*shade),.78*glacier);
      soil=mix(bed,ice,iceAlpha);
      // Short, fine stress lines on the low sheet. Fade at map zoom.
      if(sheet>.01){
        vec2 q=p+wide.rg*.24+patchwork.rg*.04;
        float split=abs(fract(dot(q,vec2(.38,-.67))+.33*abs(fract(dot(q,vec2(.84,.21)))-.5))-.5);
        float hair=(1.-smoothstep(.001,.009+aa*.25,split))*(.022/(.022+aa));
        soil=mix(soil,vec3(.88,.99,1.),hair*smoothstep(.36,.6,patchwork.g)*sheet*.73);
      }
    }
    if(basalt>.025){
      float rockMask=smoothstep(.12,.66,basalt+.18*shade)*onLand*(1.-trail.a);
      // Mostly cooled basalt. Only short stretches of a fracture retain
      // heat, with a dimmer red border and no second lattice of cracks.
      vec2 fault=p+vec2(wide.r-.5,wide.g-.5)*.43+vec2(wide.g,patchwork.r)*.13+vec2(patchwork.g,closeup.r)*.043;
      float seam=abs(sin(dot(fault,vec2(3.3,5.2)))+.87*sin(dot(fault,vec2(5.1,-3.6)))+.38*shade);
      float ember=rockMask*smoothstep(.41,.60,patchLevel)*smoothstep(.34,.71,basalt);
      float core=(1.-smoothstep(.012,.063+aa,seam))*(.07/(.07+aa*.55));
      float glow=1.-smoothstep(.0,.22,seam);
      soil=mix(soil,vec3(.031,.026,.034)*(1.+shade+gravel*.9),rockMask*.72);
      totalEmissiveRadiance+=ember*(vec3(.24,.022,.003)*glow+vec3(.98,.19,.013)*core);
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,soil,onLand);
    float bump=(.025*shade+.0028*specks+.004*mix(gravel,blades,grass)+.006*tuft)
      *onLand*(1.-wet*pools)*(1.-trail.a);
    bump=mix(bump,.003*shade,glacier);
    // Derive the slope before the grid and atlas are applied, so painted
    // borders never cast highlights onto the ground below them.
    vec2 dpX=dFdx(p),dpY=dFdy(p);
    float area=dpX.x*dpY.y-dpX.y*dpY.x;
    vec2 slope=(vec2(dpY.y,-dpY.x)*dFdx(bump)+vec2(-dpX.y,dpX.x)*dFdy(bump))
      *sign(area)/max(1.e-9,abs(area));
    slope=clamp(slope,vec2(-.36),vec2(.36));
    float heat=smoothstep(.69,.95,trail.r)*(1.-smoothstep(.11,.22,trail.b))*trail.a;
    float earth=step(trail.b,trail.r)*(1.-smoothstep(.64,.82,trail.r)*(1.-smoothstep(.085,.18,trail.b)));
    trail.rgb*=1.+earth*(shade*.76+specks*.45+gravel*.46);
    trail.a*=1.-earth*(1.-smoothstep(.45,.96,trail.a))*clamp(.32+shade+.35*specks,0.,.78);
`

export const landNormal=`
    #include <normal_fragment_maps>
    // Water softens the contrast of the submerged facets.
    normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),.78*smoothstep(.0,.13,-land.y)));
    float rounded=smoothstep(.05,.82,minerals.a)*(1.-trail.a)*.88;
    if(dot(duneNormal,duneNormal)>.01)normal=normalize(mix(normal,duneNormal,rounded));
    float sheen=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
    totalEmissiveRadiance+=glacier*sheen*vec3(.15,.21,.24);
    normal=normalize(normal-mat3(viewMatrix)*vec3(slope.x,0.,slope.y));
`
