import {skyTint,skyDirection,skyGlint} from './sunlight.js'
import * as T from './lib/three.module.min.js'
import {ripples} from './water-texture.js'

// The ocean and rigid floating ice share phase, exposure, shoaling and time.
export const swellShader=`
      // The gradient of the added phase points toward the nearest shore.
      // Use it for lighting and drift, keeping phase continuous around capes.
      vec2 bend,origin;
      vec3 signalWave;
      float delay;
      // Accumulate height and the two partial derivatives for lighting.
      void swell(vec2 d,float k,float amplitude,float phase,inout vec2 drift){
        float a=k*(dot(d,origin)+delay)-sqrt(1.35*k)*seconds+phase;
        vec2 travel=d+bend;
        float h=amplitude*sin(a),s=amplitude*cos(a);
        signalWave+=vec3(travel*k*s,h);
        drift+=travel*(.64*s/max(1.,length(travel)));
      }
      vec3 swellAt(vec2 xz,float bed,float connected,vec3 exposure,vec4 shore,
                   out vec3 wave,out float wind,out vec4 coast){
        origin=xz;
        signalWave=vec3(0.);
        vec2 drift=vec2(0.);
        float extent=max(abs(xz.x),abs(xz.y));
        float distanceToShore=shore.z*2.4;
        float nearCoast=clamp(1.-distanceToShore/2.,0.,1.15);
        delay=1.85*nearCoast*nearCoast;
        bend=1.85*nearCoast*shore.xy;
        vec2 mainDir=vec2(.38,.925);
        float front=2.53*(dot(mainDir,xz)+delay)-sqrt(1.35*2.53)*seconds;
        coast=vec4(distanceToShore,shore.w,front,dot(mainDir,shore.xy));
        float energy=connected*smoothstep(.005,.18,bed)*(1.-smoothstep(29.,32.,extent));
        wind=dot(exposure,vec3(.5,.32,.18));
        float lift=0.;
        if(energy>0.){
          // Low-frequency patches travel more slowly than individual crests.
          // Distort phase in world space so adjacent waves bend and separate
          // without stretching apart as the animation clock advances.
          vec2 p=xz;
          float a=textureLod(ripples,p*vec2(.019,.026)-vec2(.003,.009)*seconds,3.).b-.5;
          float b=textureLod(ripples,p*vec2(.042,.033)+vec2(.004,-.008)*seconds,2.5).b-.5;
          float group=smoothstep(-.24,.24,a+.42*b);
          float crossSea=smoothstep(-.21,.22,b-.35*a);
          wind*=.52+.65*group;
          // Different travel directions can reach opposite sides of a point.
          // Keep the phases continuous and change the mix of wavelengths.
          float shoal=max(nearCoast,1.-smoothstep(.04,.42,bed));
          float phaseNoise=(4.1*b+1.8*a)*(1.-smoothstep(.0,.9,nearCoast));
          coast.z+=phaseNoise;
          float longWave=.036*exposure.x*exposure.x*(.24+.76*group)*(1.-.66*shoal);
          float middle=.020*exposure.y*(.26+.74*crossSea);
          float shortWave=.010*exposure.z*(.35+.65*group);
          float chop=.005*(.22+.78*exposure.y)*(.4+.6*crossSea);
          // Residual swell wraps around the side of an island into its lee.
          longWave+=.009*nearCoast*(.35+.65*group)*(1.-exposure.x);
          swell(mainDir,2.53,longWave,phaseNoise,drift);
          middle*=1.-.54*shoal;
          shortWave*=1.-.65*nearCoast;
          chop*=1.-.7*nearCoast;
          swell(vec2(-.339,.941),4.19,middle,1.3-5.2*a,drift);
          swell(vec2(.63,.777),6.78,shortWave,3.8+3.9*a-2.3*b,drift);
          swell(vec2(-.22,.976),9.34,chop,2.1+4.6*b,drift);
          lift=longWave+middle+shortWave+chop;
        }
        wave=signalWave*energy;
        return vec3(drift*energy,.003+lift*energy+wave.z);
      }`

export function waterMaterial(atlas){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{skyTint,skyDirection,skyGlint,seconds:{value:0},routes:{value:atlas},ripples:{value:ripples()}},
    vertexShader:`
      uniform float seconds;
      uniform sampler2D ripples;
      attribute vec3 exposure;
      attribute vec4 shore;
      attribute float floorDrop;
      attribute float depthBelow;
      attribute float connected;
      attribute float pool;
      attribute float raised;
      varying vec3 wet;
      varying vec3 point;
      varying vec3 wave;
      varying float wind;
      varying vec4 coast;

      ${swellShader}
      void main(){
        // Volcanic deposits can grow over a formerly submerged vertex.
        float bed=position.y>.001&&raised<.5?min(depthBelow,-position.y):depthBelow;
        wet=vec3(bed,connected,pool);
        point=position;
        vec3 swellOffset=swellAt(position.xz,bed>0.&&floorDrop>0.?floorDrop:bed,connected,exposure,shore,wave,wind,coast);
        point+=swellOffset.xzy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      uniform vec3 skyTint,skyDirection; uniform float skyGlint;
      uniform sampler2D routes;
      uniform sampler2D ripples;
      uniform float seconds;
      varying vec3 wet;
      varying vec3 point;
      varying vec3 wave;
      varying float wind;
      varying vec4 coast;
      void main(){
        vec2 p=point.xz;
        float footprint=length(fwidth(p));
        float depth=wet.x;
        float sea=smoothstep(.08,.85,wet.y);
        float mask=smoothstep(0.,.022,depth);
        if(wet.z>0.){
          vec4 lake=texture2D(routes,vec2(p.x,-p.y)/64.+.5);
          mask=max(mask,smoothstep(0.,.16,wet.z)*lake.a*smoothstep(.02,.17,lake.b-lake.r));
        }
        // Only the low strip adjoining the open sea can receive run-up.
        // Reject inland pools and freshly raised volcanic deposits.
        float d=coast.x;
        float stone=smoothstep(.18,.8,coast.y);
        float edge=(1.-smoothstep(.62,1.14,d))*smoothstep(-.2,-.12,d)
          *(1.-smoothstep(.045,.095,point.y))*(1.-wet.z);
        if(max(mask,edge)<.001)discard;
        float t=seconds*mix(.45,1.,sea);
        // Short wind ripples run across longer swells. A second oblique
        // field interrupts the ridges and breaks up the specular glints.
        vec3 a=texture2D(ripples,p*vec2(.14,.34)-vec2(.016,.064)*t).rgb-.5;
        mat2 turn=mat2(.8,.6,-.6,.8);
        vec3 b=texture2D(ripples,(turn*p)*vec2(.39,.82)+vec2(.037,-.096)*t).rgb-.5;
        float openSea=clamp(wind,0.,1.);
        float rough=mix(.66,.32+.8*openSea,sea);
        vec2 slope=wave.xy+(a.xy*vec2(.22,.39)+b.xy*.24)*rough;
        vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
        vec3 V=normalize(cameraPosition-point);
        vec3 L=skyDirection;
        float fresnel=pow(1.-clamp(dot(N,V),0.,1.),4.);
        float sun=skyGlint*pow(max(0.,dot(N,normalize(V+L))),155.);
        float face=dot(slope,vec2(-.36,-.93));
        float lift=face+wave.z*2.4+.07*a.z*rough;
        float gleam=smoothstep(.135,.31,lift+.16*b.z*rough);
        float lakeSparkle=(1.-sea)*smoothstep(.056,.17,lift+.1*b.z);
        float cap=smoothstep(.021,.041,wave.z)*smoothstep(-.08,.23,a.z+b.z*.48);
        float surf=0.;
        float wash=0.;
        if(edge>0.){
          // Leave a gap in the surf where a channel opens onto the sea.
          vec4 channel=texture2D(routes,vec2(p.x,-p.y)/64.+.5);
          edge*=1.-channel.a*smoothstep(.02,.15,channel.b-channel.r);
          // Lock the line of foam to the actual long-wave crest. Estimate
          // the phase at the beach so its leading edge advances and recedes.
          float arrival=coast.z+2.53*d*(1.85+coast.w);
          float pulse=.5+.5*sin(arrival+.45*a.z);
          float crest=smoothstep(.42,.99,sin(coast.z+.92*a.z+.34*b.z));
          float bubbles=texture2D(ripples,p*1.34+vec2(.036,-.075)*seconds+.065*a.xy).b-.5;
          float lace=smoothstep(-.24,.23,.57*a.z+.66*b.z+bubbles);
          float impact=.36+.64*openSea;
          float runup=mix(.13,-.145,pulse)+.075*a.z+.025*bubbles;
          float sand=1.-stone;
          wash=sand*edge*(1.-smoothstep(.015,.19,d))*smoothstep(runup-.035,runup+.025,d)*(1.-smoothstep(.02,.082,-depth));
          float lip=1.-smoothstep(.012,.067,abs(d-runup));
          float roller=crest*smoothstep(.03,.2,d)*(1.-smoothstep(.23,.98,d));
          float swash=sand*(.66*lip+.46*roller)*(.44+.56*lace);
          // Rock creates a short burst and a broken fan of foam spreading
          // back over the water after the crest reaches the cliff.
          float rebound=.5+.5*sin(arrival-4.8*d+1.6*a.z+b.z);
          float fan=1.-smoothstep(.035,.18+.21*impact+.19*rebound+.14*bubbles,d);
          float spray=stone*impact*(fan*(.16+.59*rebound+.55*pulse*pulse)+.83*roller)
            *(.19+.96*lace);
          surf=edge*clamp(swash+spray,0.,1.);
          mask=max(mask,max(wash*.8,surf*smoothstep(-.045,.0,d)));
        }
        float foam=max(surf,cap*.72);
        float light=.09+max(lift,0.)*.85+gleam*.24+lakeSparkle*.28+fresnel*.64+sun*.81;
        float shade=clamp(-lift*1.64,0.,.44);
        vec3 sky=mix(vec3(.09,.44,.61),vec3(.76,.96,1.),clamp(light*1.43,0.,1.));
        vec3 ink=mix(sky,vec3(.001,.058,.125),shade/(light+shade));
        ink=mix(ink,vec3(.22,.73,.75),wash*.52);
        ink=mix(ink,vec3(.91,1.,.99),foam);
        float strength=min(.88,light+shade+foam*.86+wash*.27);
        float distanceFade=1.-smoothstep(29.,32.,max(abs(p.x),abs(p.y)));
        gl_FragColor=vec4(ink*skyTint,distanceFade*mask*strength*(1.-smoothstep(.13,.43,footprint)));
        #include <colorspace_fragment>
      }`
  })
}
