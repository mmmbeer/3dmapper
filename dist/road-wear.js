// Use the final world position, independent of tile direction, length and
// paving scale. Two shoulders can wear away at different rates on a bend.
export function roadWear(kind){
  const soil=['cart','dirt','trail'].includes(kind)
  const snow=kind==='snow'
  return `
    #include <color_fragment>
    vec2 uvRoad=pavement.xy;
    vec4 broad=texture2D(surfaceDetail,uvRoad*.67);
    vec4 erosion=texture2D(surfaceDetail,mat2(.8,.6,-.6,.8)*uvRoad*3.3);
    vec4 fine=texture2D(surfaceDetail,uvRoad*2.17);
    float damp=smoothstep(.39,.75,broad.r*.54+erosion.r*.37+fine.r*.09);
    float pits=erosion.g*.25+fine.g*.75-.5;
    float aggregate=fine.a*.67+erosion.a*.33-.44;
    float drift=(erosion.r-.5)*.31+(broad.r-.5)*.38;
    float across=pavement.z+drift;
    float wear=abs(across);
    float rim=abs(pavement.z)+(fine.g-.5)*.24+(erosion.r-.5)*.52;
    float shoulder=smoothstep(${soil?'.55':'.75'},1.08,rim);
    vec4 sand=texture2D(surfaceDetail,uvRoad*.93+fine.r*.011);
    float grainTone=.72*pits+.55*(sand.g-.5)+${kind==='gravel'?'1.54':'.6'}*aggregate;
    diffuseColor.rgb*=max(.32,1.09+grainTone+${snow?'.21':'.49'}*(broad.r-.5)-damp*${snow?'.16':'.36'});
    ${soil?`
      float track=1.-smoothstep(.055,.285,abs(wear-.5));
      float middle=1.-smoothstep(.03,.38,wear);
      float grass=smoothstep(.3,.64,.61*broad.r+.39*erosion.r+.22*(fine.b-.45));
      vec3 weeds=mix(vec3(.20,.19,.048),vec3(.32,.41,.091),grass)*(1.+fine.b-.46);
      ${kind==='cart'?`
        diffuseColor.rgb=mix(diffuseColor.rgb,weeds,middle*(.51+.46*grass));
        diffuseColor.rgb*=.81+.52*track;`:kind==='trail'?`
        diffuseColor.rgb*=.81+.56*middle;
        diffuseColor.rgb=mix(diffuseColor.rgb,weeds,grass*shoulder*.76);`:`
        diffuseColor.rgb*=.91+track*(.18+.34*erosion.r);
        diffuseColor.rgb=mix(diffuseColor.rgb,weeds,middle*grass*.31);`}
      diffuseColor.rgb=mix(diffuseColor.rgb,weeds,shoulder*(.12+.46*grass));
    `:snow?`
      float crust=smoothstep(.43,.68,erosion.r*.72+fine.g*.28);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.93,1.),crust*.76);
    `:`
       ${kind==='gravel'?`
        float stoneChips=smoothstep(.46,.69,sand.a);
        diffuseColor.rgb*=.81+.59*stoneChips+.33*(erosion.r-.5);
      `:''}
      float moss=smoothstep(.51,.72,erosion.r*.65+broad.r*.35+.19*pits);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.145,.17,.062),moss*(.12+.55*shoulder));
    `}
    diffuseColor.rgb*=1.-.33*shoulder;
    // Allow the irregular verge to reveal the underlying soil. Leave
    // the full central strip intact, including at junctions and seams.
    if(rim>${soil?'1.01':'1.11'})discard;
  `
}
