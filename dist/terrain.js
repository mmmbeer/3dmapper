import {anchors,segmentAt} from './segments.js'
import {coverAt,climateAt} from './climate.js'
import {landform,wooded} from './layers.js'
import {kit} from './optional-kit.js'
import {castleGate} from './models.js'
import {valleyPatch,setValley} from './valleys.js'
import {paving,defaultScale} from './paving.js?v=20'
import {roadSurface} from './roadbed.js?v=33'
import {regionProposal} from './regions.js'
import {ruralProposal} from './rural.js'
import {canMove} from './landmarks.js'
import {riverWeight} from './scale.js'
import * as T from './lib/three.module.min.js'
import {brush,center,hex,key,span,root,noise,rand,localSeed,mix,clamp} from './world.js'
import {watershed,reservoirs,drawLakes} from './lakes.js'
import {currents} from './currents.js'
import {floodWeight,carve,drainage,drawRivers,rivers} from './rivers.js'
import {roadNetwork,roadPlanner,drawRoads} from './roads.js?v=20'
import {rangeBins,rangeHeight,peakHeight} from './ranges.js'
import {coastPlan,coastBins,binAt} from './coast.js'
import {planBridges,onBridge} from './bridges.js'
import {deposits,volcanicEffects} from './basalt.js'
import {drawLava,smoke} from './volcanoes.js'
import {populate} from './scenery.js?v=33'
import {surfaces,isWater,defaultRiver} from './biomes.js'
import {planPlaces,drawStreets,chooseSites,enoughLots} from './settlements.js'
const N=320, stride=N+1, step=span/N
const C=h=>new T.Color(h)
const palette=surfaces.map(b=>C(b.tint))
const basalt=C('#54515b'),cinder=C('#852e22'),lava=C('#ff591a'),magma=C('#ffba37')
const fertile=C('#61ac42')
const abyss=C('#103469'),reef=C('#22b7ae'),oasis=C('#35bdd0'),bank=C('#9ac556'),slate=C('#686a78')
const sand=C('#ffdc93'), foam=C('#caf9e9'),shallows=C('#46d7cf'),sea=C('#237baa'),deep=C('#17588a'),rock=C('#837e87'),snow=C('#f6ffff')
export function terrain(scene){
  const geometry=new T.PlaneGeometry(span,span,N,N).rotateX(-Math.PI/2)
  const pos=geometry.attributes.position
  const base=new Float32Array(pos.count),field={getY:i=>base[i]}
  let basin,fieldWater,water,channels=[]
  const color=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  geometry.setAttribute('color',color)
  const dryColors=new Float32Array(color.array.length),arid=new Float32Array(pos.count)
  // Geometry, soil and tree cover share one warped neighborhood. Sampling
  // these fields at a tree's actual position also covers adjacent hexes.
  const treeCover=new Float32Array(pos.count),rainCover=new Float32Array(pos.count)
  const atlas=document.createElement('canvas')
  atlas.width=atlas.height=3072
  const ctx=atlas.getContext('2d',{willReadFrequently:true})
  const tex=new T.CanvasTexture(atlas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  const mat=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0x000000})
  const grid={value:1}, routes={value:tex}
  mat.onBeforeCompile=s=>{
    s.uniforms.grid=grid;s.uniforms.routes=routes
    s.vertexShader='varying vec3 land;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nland=position;')
    s.fragmentShader='varying vec3 land; uniform sampler2D routes;uniform float grid;\n'+s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 p=land.xz;
    vec4 trail=texture2D(routes,vec2(p.x,-p.y)/64.+.5);
    if(trail.b>trail.r)trail.a*=smoothstep(.0,.067,land.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,trail.rgb,trail.a);
    float heat=smoothstep(.69,.95,trail.r)*(1.-smoothstep(.11,.22,trail.b))*trail.a;
    totalEmissiveRadiance+=trail.rgb*heat*.64;
    vec2 period=vec2(1.73205081,3.);
    vec2 a=mod(p+period*.5,period)-period*.5;
    vec2 b=mod(p,period)-period*.5;
    vec2 d=abs(dot(a,a)<dot(b,b)?a:b);
    float edge=.8660254-max(dot(d,vec2(.5,.8660254)),d.x);
    float line=1.-smoothstep(.0,.8*max(length(fwidth(p)),.002),edge);
    float fade=1.-smoothstep(29.,31.,max(abs(p.x),abs(p.y)));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,1.,.93),line*grid*fade*(land.y>.02?.19:.105));
    `)
  }
  const mesh=new T.Mesh(geometry,mat)
  mesh.receiveShadow=mesh.castShadow=true
  scene.add(mesh)
  const ocean=new T.Mesh(new T.PlaneGeometry(600,600).rotateX(-Math.PI/2),new T.MeshLambertMaterial({color:deep}))
  ocean.position.y=-.02;scene.add(ocean)
  let cells=[],seed,world,coast,bins,ranges
  const idx=(q,r)=>(r+25)*96+q+48
  function setCell(q,r,baseId){
    const [x,z]=center(q,r),seed=localSeed(world,key(q,r))
    const k=key(q,r),f=world.features?.[k]
    // Blend the base first. A feature only changes the part of the mesh
    // inside its own footprint, even on the last patch of dry land.
    const b=f?.relief||f?.volcano?baseId:landform(world,k)??7
    const water=isWater(b)||b===17
    const shape=surfaces[baseId]
    const dry=[4,9,14].includes(baseId)
    const mountain=baseId===3
    const island=(f?.relief||f?.volcano)&&!mountain&&(water||!brush(q,r,1).some(([a,b])=>{
      const id=world.cells[key(a,b)]??7
      return (a!==q||b!==r)&&!isWater(id)&&id!==17
    }))
    const peak=peakHeight(x,z,q,r,world.seed,seed)
    const rim=!f?.volcano?0:mountain?1.17+peak:island?.48+.084*peak:
      shape.level+.46+.12*peak+(f.relief===3?.58:f.relief===2?.3:0)
    const c=palette[baseId===3?0:baseId].clone()
    if(f?.forest)c.lerp(palette[baseId===5?10:1],dry?.48:.86)
    let rain=0
    if(!water&&world.climate){
      const {jungle,cold}=coverAt(world,k,x,z)
      rain=jungle
      c.lerp(palette[11],jungle*.92).lerp(palette[12],cold*(baseId===5?.12:.88))
    }
    const dx=(rand(q,r,seed+3)-.5)*.69,dz=(rand(q,r,seed+2)-.5)*.72
    const vent=rim?{x:x+dx*.15,z:z+dz*.15,seed,since:f.erupted,radius:mountain?.38:.24}:null
    // Store the small landforms once per edited cell, outside the mesh loop.
    const patches=[]
    const mask=f?.hills|f?.peaks|f?.pools
    if(mask)anchors.forEach(([u,v],i)=>{
      const bit=1<<i
      if(!(mask&bit))return
      // Anchor small pools to a vertex so even the smallest has visible water.
      const pool=!!(f.pools&bit)
      patches.push({x:pool?Math.round((x+u)/step)*step:x+u,
        z:pool?Math.round((z+v)/step)*step:z+v,pool,peak:!!(f.peaks&bit)})
    })
    cells[idx(q,r)]={x,z,b,vent,patches,groves:f?.groves,gaps:f?.gaps,baseId,variant:world.variants?.[k]?seed:null,h:mountain?.69:shape.level,relief:shape.relief,
      water,c,dry,rim,island,local:f?.relief,forest:wooded(world,k),rain,cold:baseId===5||b===10||b===12,
      dx,dz,peak:1.1+rand(q,r,seed)*1.65}
  }
  const col=C(0)
  function compute(i,j){
    const k=j*stride+i,x=pos.getX(k),z=pos.getZ(k)
    const rough=noise(x*2.4,z*2.4,seed)-.5,detail=rand(i,j,seed)-.5
    const m=noise(.56*x,.56*z,seed+30)-.5
    const u=x+.48*m+.17*rough,v=z+.47*(noise(.66*x,.66*z,seed+16)-.5)+.17*detail
    const r=Math.round(v/1.5)
    let h=0,rr=0,g=0,b=0,sum=0,peaks=0,stone=0,relief=0,land=0
    let vent=Infinity,cap=0,forest=0,rain=0,feature,facet=0
    let tint,cliffs=0,shore=0,desert=0,coral=0,pool=0,cold=0,support=0,weightSum=0
    for(let y=r-1;y<=r+1;y++){
      const q=Math.round(u/root-y/2)
      for(let a=q-1;a<=q+1;a++){
        const cell=cells[idx(a,y)],dx=u-cell.x,dz=v-cell.z
        // Use unwarped distance for broad coastal grades. Fine noise
        // should move the waterline without pulling a whole ridge with it.
        const radial=Math.max(0,1-((x-cell.x)**2+(z-cell.z)**2)/5.76)**2
        weightSum+=radial
        if(!cell.water)support+=radial
        let f=1-(dx*dx+dz*dz)/4.25
        if(f<=0)continue
        f=f*f*f
        sum+=f;h+=cell.h*f
        if(!cell.water){
          land+=f;rr+=cell.c.r*f;g+=cell.c.g*f;b+=cell.c.b*f
        }
        if(cell.b===15)cliffs+=f
        if(cell.b===16)shore+=f
        if(cell.b===20)coral+=f
        if(cell.dry)desert+=f
        if(cell.cold)cold+=f
        if(cell.forest)forest+=f
        rain+=cell.rain*f
        if(cell.variant!==null){
          const ripple=noise(x*2.1,z*2.1,cell.variant)-.5
          h+=f*ripple*(cell.water?.065:.15)
          if(cell.water)coral+=f*(ripple+.5)*.24
        }
        if(cell.groves||cell.gaps){
          const dx=x-cell.x,dz=z-cell.z
          if(Math.max(Math.abs(dx),Math.abs(dx)*.5+Math.abs(dz)*root/2)<=root/2){
            const bit=1<<segmentAt(dx,dz)
            if(cell.groves&bit)tint=palette[cell.cold?10:1]
            if(cell.gaps&bit)tint=palette[cell.baseId===3?0:cell.baseId]
          }
        }
        for(const patch of cell.patches){
          const d=Math.hypot(x-patch.x,z-patch.z)
          if(d>.42)continue
          if(patch.pool)pool=Math.max(pool,clamp((.34-d)*6))
          else if(!cell.vent){
            const t=clamp(1-d/(.37+.06*rough+.04*detail))
            const height=patch.peak?.59*t**1.12:.205*t*t*(3-2*t)
            facet=Math.max(facet,height*(.89+.073*cell.peak))
          }
        }
        if(cell.b===14){
          // Keep tiny features anchored even when the surrounding sea or sand changes.
          const t=Math.hypot((x-cell.x+.13*m)*.87,z-cell.z+.08*rough)
          pool=Math.max(pool,clamp((.84-t)*2.52))
        }
        if(cell.vent){
          const d=Math.hypot(x-cell.vent.x,z-cell.vent.z)
          if(d<vent){
            vent=d
            feature=cell
          }
          cap=Math.max(cap,cell.rim-2.05*Math.max(0,d-.38)+.23*rough+.12*detail)
        }else if(cell.local){
          const d=Math.hypot(x-cell.x-cell.dx*.31,z-cell.z-cell.dz*.31)
          if(d<.76){
            const peak=cell.local===3
            const t=clamp(1-d/(.66+.13*rough+.07*detail))
            const height=(peak?.74:.33)*(cell.island?.64:1)*(.82+.11*cell.peak)
            facet=Math.max(facet,height*(peak?t**1.16:t*t*(3-2*t)))
          }
        }
        if(cell.relief){
          relief+=f
          if(cell.b===3)stone+=f
          else{
            const dist=Math.hypot(dx-cell.dx,dz-cell.dz)
            peaks=Math.max(peaks,(1-dist*.7)*cell.peak*cell.relief)
          }
        }
      }
    }
    const ridge=ranges.get(binAt(x,z))
    if(ridge&&land){
      // Taper exposed slopes from the crest down to the sea. A broad
      // land shoulder carries more relief than an isolated headland.
      const shoulder=clamp((support/weightSum-.16)/.84)
      const weight=shoulder*clamp((land/sum-.21)*2)
      const rise=rangeHeight(ridge.items,x,z,seed,rough)*weight
      peaks=Math.max(peaks,rise)+.25*Math.min(peaks,rise)
      stone=Math.max(stone,rise*.24)
    }
    h=h/sum+.13*m+.067*rough+.02*detail+peaks+(rough*.19+detail*.11)*relief/sum
    arid[k]=desert/sum
    treeCover[k]=forest/sum
    rainCover[k]=rain/sum
    const cliff=clamp((cliffs/sum-.29)*5)
    h+=cliff*(.94+.17*rough+.085*detail)
    if(pool)h=mix(h,-.085,pool**3)
    // Reshape only the shared face. Preserve the summit, vegetation and
    // neighboring valley. Use the strongest face where two edges meet.
    let face=0,rise=0,contribution=0,bedrock=0,summit=0,summitRock=false
    const local=bins.get(binAt(x,z))
    if(local)for(const part of local.items){
      const dx=x-part.x,dz=z-part.z
      if(part.radius){
        const ca=Math.cos(part.angle),sa=Math.sin(part.angle)
        const t=Math.hypot((dx*ca+dz*sa)/part.radius,(dz*ca-dx*sa)/part.width)
        const d=Math.max(0,t+.19*rough+.12*detail)
        if(d>2.05)continue
        // Raised shoals connect below sea level, with open channels
        // between the irregular emergent peaks.
        h=Math.max(h,-.08-.28*Math.max(0,d-1))
        const top=part.top*(1-d**(part.rocky?1.8:1.35))
        if(top>summit){summit=top;summitRock=part.rocky}
        continue
      }
      const along=dx*part.dx+dz*part.dz+.11*rough+.06*detail
      const across=Math.abs(dx*part.dz-dz*part.dx)
      const mask=clamp((.84-across)*3.1)*clamp((.73-Math.abs(along))*3.2)
      if(mask<=0)continue
      if(part.wet)bedrock=Math.max(bedrock,mask)
      if(!part.cliff)continue
      // Adjacent faces share their grade at corners. Only the lower
      // shoulder breaks into rock, with a gentler toe below it.
      const weight=mask*clamp((.65-Math.abs(along))*2.4)
      const crest=clamp((.27-along)*1.83)
      const ledge=(crest*crest*(3-2*crest)-.5)*(.11+.26*part.strength)
      face=Math.max(face,weight)
      rise+=weight*ledge
      contribution+=weight
    }
    if(contribution)h+=face*rise/contribution
    if(summit>0)h=Math.max(h,summit)
    // Keep detail on top of an existing flank from forming a second
    // vertical step where two scales of relief overlap.
    h+=facet*(1-.55*clamp((h-.62)*.95))
    if(feature&&feature.b!==3&&vent<.8){
      const rim=feature.rim+.105*rough+.054*detail
      const t=clamp((vent-.24)/(.48+.08*rough+.055*detail))
      const bowl=clamp((.25-vent)/.15)
      const depth=feature.island?.14:.22
      const flank=mix(Math.max(rim,h),Math.max(0,h),t*(1.35-.35*t))
      h=mix(h,flank-depth*bowl,clamp((.77-vent)*10))
    }else if(feature?.b===3&&vent<1.2){
      const apron=clamp((1.2-vent)*2.25)*clamp((land/sum-.42)*2.4)
      const crest=mix(h,Math.max(h,cap),apron)
      const bowl=clamp((.39-vent)/.21)
      h=mix(crest,cap-.39*bowl,clamp((.48-vent)*10))
    }
    let light=1+m*.26+rough*.09+detail*.055
    if(h<=0){
      col.copy(sea).lerp(shallows,clamp((h+.45)*2.8)**1.5).lerp(foam,clamp((h+.063)*13))
      col.lerp(abyss,clamp((-.39-h)*4.6))
      if(coral)col.lerp(reef,clamp(coral/sum*1.2)*(.72+rough*.46))
      if(pool)col.lerp(oasis,.88)
      col.lerp(deep,clamp((Math.max(Math.abs(x),Math.abs(z))-19)/12))
      light=1+.17*(noise(x*.31,z*.31,seed+51)-.5)+.065*m+.06*detail
    }else{
      if(land)col.setRGB(rr/land,g/land,b/land)
      else col.copy(palette[17])
      if(tint)col.lerp(tint,.82)
      if(pool)col.lerp(bank,clamp(pool*2.5))
      if(facet>.18)col.lerp(rock,clamp((facet-.18)*3.45))
      if(stone>0)col.lerp(rock,clamp((h-1-forest/sum*.6)*2)*clamp(stone*5))
      col.lerp(snow,clamp((h-2.17+.4*rough+.19*detail)*6))
      if(cold)col.lerp(snow,clamp(cold/sum)*clamp((h-1.5+rough*.68)*3))
      if(world.climate){
        const {cold:polar}=climateAt(world,x,z)
        col.lerp(snow,polar*clamp(.17+(h-.47)*.93+rough*.46))
      }
      if(cliffs)col.lerp(slate,clamp(cliffs/sum*4)).lerp(palette[8],clamp((h-1.27)*6)*.7)
      if(summit>0)col.copy(summitRock?rock:palette[17])
      const stoneCoast=Math.max(bedrock,clamp((cliffs+shore)*3/sum),summitRock?1:0)
      col.lerp(slate,face*.68)
      col.lerp(sand,clamp((.267-h)*9)*(1-stoneCoast)*(1-pool))
      col.lerp(slate,stoneCoast*clamp((.44-h)*4)).lerp(foam,clamp(1-h*23))
      if(feature&&feature.b!==3)vent*=1.55
      if(vent<1.1){
        // Let snow and local stone break through the ash on the shoulders.
        const ash=clamp((.88-vent+.33*rough+.13*detail)*2.25)
        col.lerp(basalt,ash).lerp(cinder,clamp((.43-vent)*7))
        col.lerp(lava,clamp((.34-vent)*11)).lerp(magma,clamp((.23-vent)*8))
      }
    }
    col.multiplyScalar(light)
    base[k]=Math.max(0,h)
    pos.setY(k,base[k])
    color.setXYZ(k,col.r,col.g,col.b)
    col.toArray(dryColors,k*3)
  }
  let current,surface,tiles,tileScale=defaultScale,clipped
  const natural=new Float32Array(pos.count),beforeTown={getY:k=>natural[k]}
  const protectedBank=new Uint8Array(pos.count)
  function valley(site){
    return valleyPatch(site,world,(x,z)=>elevation(x,z,beforeTown),
      (x,z)=>protectedBank[Math.round((z+32)/step)*stride+Math.round((x+32)/step)],step)
  }
  function elevation(x,z,field=pos){
    const fine=field===pos?surface:field.surface
    if(fine){
      const y=fine.sample(x,z)
      if(y!==undefined)return y
    }
    let a=(x+32)/step,b=(z+32)/step,i=Math.floor(a),j=Math.floor(b),k=j*stride+i
    a-=i;b-=j
    return a+b<=1 ? field.getY(k)*(1-a-b)+field.getY(k+1)*a+field.getY(k+stride)*b :
     field.getY(k+1)*(1-b)+field.getY(k+stride)*(1-a)+field.getY(k+stride+1)*(a+b-1)
  }
  function clearSurface(){
    current?.dispose()
    current=undefined
    tiles?.dispose()
    tiles=undefined
    surface?.dispose()
    surface=undefined
  }
  function ground(w,changes){
    clearLava()
    clearSurface()
    basin=fieldWater=water=null
    const previous=bins,previousRanges=ranges
    ranges=rangeBins(w)
    coast=coastPlan(w)
    bins=coastBins(coast)
    if(!changes){
      world=w;seed=w.seed
      for(let r=-23;r<=23;r++)for(let q=-34;q<=34;q++)setCell(q,r,w.cells[key(q,r)]??7)
      for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)compute(i,j)
    }else{
      const affected=new Map()
      for(const [q,r] of changes)for(const c of brush(q,r,1)){
        const k=key(...c)
        if(c[0]===q&&c[1]===r||w.features?.[k]?.volcano||w.features?.[k]?.relief)affected.set(k,c)
      }
      for(const [k,[q,r]] of affected)setCell(q,r,w.cells[k]??7)
      const dirty=new Set()
      function mark(x,z,size){
        for(let j=Math.max(0,Math.floor((z+32)/step));j<=Math.min(N,Math.ceil((z+32+size)/step));j++)
        for(let i=Math.max(0,Math.floor((x+32)/step));i<=Math.min(N,Math.ceil((x+32+size)/step));i++)dirty.add(j*stride+i)
      }
      for(const [q,r] of affected.values()){
        const [x,z]=center(q,r)
        mark(x-2.7,z-2.7,5.4)
      }
      // A new connection may divert a ridge farther away than the brush.
      for(const [old,next] of [[previous,bins],[previousRanges,ranges]]){
        for(const [k,bin] of old)if(!next.has(k))mark(bin.x,bin.z,2)
        for(const [k,bin] of next){
          const prev=old.get(k)?.signatures
          if(prev?.length!==bin.signatures.length||bin.signatures.some((s,i)=>s!==prev[i]))mark(bin.x,bin.z,2)
        }
      }
      for(const k of dirty)compute(k%stride,Math.floor(k/stride))
    }
    vents=cells.filter(cell=>cell?.vent).map(cell=>cell.vent)
    pos.needsUpdate=color.needsUpdate=true
    geometry.computeBoundingSphere()
  }
  const scale=atlas.width/span
  let bridges=[],network,planner,models
  function roads(){return planner??=roadPlanner(world,(x,z)=>water?.wet(x,z)?0:elevation(x,z),channels,network)}
  function hydrology(){return basin??=drainage(field.getY,N,world.seed)}
  function follow(guide){return hydrology().follow(guide)}
  function ponds(roads=network??roadNetwork(world.paths)){
    fieldWater??=watershed(base,N,hydrology().ocean)
    return reservoirs(fieldWater,roads,world.villages,vents)
  }
  function trace(point){
    water??=ponds()
    return water.wet(...point)?null:hydrology().trace(point,channels,water)
  }
  function previewSpring(point,width){
    const points=trace(point)
    if(!points)return null
    if(!points.some(([x,z])=>water.basinAt(x,z,elevation(x,z,field))))return [points]
    // Preview the inlet and the spillway as separate strokes. Keep the
    // lake and its outlet derived, so they follow later terrain edits.
    const draft={points,width,type:'River',linear:true}
    const parts=rivers([draft],(x,z)=>elevation(x,z,field),hydrology().ocean,world.seed,world.villages,ponds())
    return parts.map(c=>c.samples.map(p=>[p.x,p.z]))
  }
  // New islands start with a few well-separated headwaters. Commit them
  // as editable paths only once, so deleting a river survives reloads.
  function seedRivers(w){
    ground(w)
    const peaks=[]
    for(const id of Object.keys(w.cells)){
      const [x,z]=center(...id.split(',').map(Number))
      const h=elevation(x,z,field)
      if(h>.7)peaks.push({x,z,h})
    }
    const chosen=[]
    let draws=[]
    const roads=roadNetwork(w.paths)
    let drainageWater=ponds(roads)
    // Favor peaks with room for a long valley over isolated coastal peaks.
    const sources=peaks.sort((a,b)=>b.h-a.h).slice(0,18)
    for(const p of sources){
      const path=hydrology().trace([p.x,p.z],[],drainageWater)
      p.score=p.h+Math.min(48,path?.length||0)*.075
    }
    for(const p of sources.sort((a,b)=>b.score-a.score)){
      if(chosen.length===4)break
      if(chosen.some(a=>Math.hypot(a.x-p.x,a.z-p.z)<3.4))continue
      const points=hydrology().trace([p.x,p.z],draws,drainageWater)
      if(!points||points.length<12)continue
      w.paths.push({type:'River',linear:true,points,width:chosen.length ? .28 : defaultRiver})
      chosen.push(p)
      drainageWater=ponds(roads)
      draws=rivers(w.paths,(x,z)=>elevation(x,z,field),hydrology().ocean,w.seed,w.villages,drainageWater)
    }
  }
  const wet=new Float32Array(base.length)
  let vents=[],flows=[],delta,heat
  const effects=new T.Group()
  scene.add(effects)
  function clearLava(){
    delta?.reset()
    delta=undefined
    heat=volcanicEffects(effects,[],[],elevation)
  }
  function advance(now){
    if(!delta?.update(now))return false
    heat=volcanicEffects(effects,flows,delta.outlets,elevation)
    planner=null
    return true
  }
  const lavaCells=new Set()
  const lavaKey=(x,z)=>Math.round(x*8)+512+1024*Math.round(z*8)
  function paths(list){
    clearLava()
    clearSurface()
    lastTown=undefined
    for(let k=0;k<pos.count;k++)pos.setY(k,base[k])
    network=roadNetwork(list)
    water=list.some(p=>p.type==='River')?ponds():null
    channels=rivers(list,(x,z)=>elevation(x,z,field),hydrology().ocean,world.seed,world.villages,water)
    // Preserve drainage, tributary flow and saved stroke parameters.
    // Scale the finished channels before painting, carving or siting bridges.
    for(const c of channels)for(const p of c.samples)p.width=riverWeight(p.width)
    carve(channels,base,pos,N)
    // Keep this layer reversible. Moving or erasing a channel restores the
    // original dune colors and never modifies the saved biome decisions.
    color.array.set(dryColors)
    protectedBank.fill(0)
    wet.fill(0)
    water?.fill(pos,protectedBank,wet)
    // Color the permanently wet soil too. It shows at the margins of
    // the water texture and greens the exposed edges of desert lakes.
    if(water?.lakes.size)for(let k=0;k<pos.count;k++){
      if(!protectedBank[k])continue
      if(wet[k]&&arid[k])col.fromArray(dryColors,k*3).lerp(bank,.88*arid[k])
      else if(!wet[k])col.copy(shallows)
      else continue
      color.setXYZ(k,col.r,col.g,col.b)
    }
    for(let k=0;k<pos.count;k++)natural[k]=pos.getY(k)
    for(const {samples} of channels)for(const p of samples){
      if(p.h<.002)continue
      const reach=1.21+p.width*1.3+.43*(p.bend??0)
      const u=(p.x+32)/step,v=(p.z+32)/step,d=reach/step
      for(let j=Math.max(0,Math.ceil(v-d));j<=Math.min(N,v+d);j++)
      for(let i=Math.max(0,Math.ceil(u-d));i<=Math.min(N,u+d);i++){
        const k=j*stride+i
        const distance=Math.hypot(i-u,j-v)*step
        if(distance<p.width*.7+.19)protectedBank[k]=1
        if(!arid[k]||distance>reach)continue
        const f=floodWeight(p,distance,base[k],arid[k],noise(i*.37,j*.37,seed+412)-.5)
        if(f<=wet[k])continue
        wet[k]=f
        col.fromArray(dryColors,k*3).lerp(bank,clamp(f*1.8)).lerp(fertile,f*f)
        color.setXYZ(k,col.r,col.g,col.b)
      }
    }
    const occupied=new Map()
    const meadow=C('#a2b969'),scree=C('#90857c')
    for(const site of world.villages){
      if(!site[6]?.valley)continue
      const patch=valley(site)
      if(!patch)continue
      for(const [k,{h,weight}] of patch.changes){
        if(weight<=(occupied.get(k)??0))continue
        occupied.set(k,weight)
        pos.setY(k,h)
        col.fromArray(dryColors,k*3).lerp(weight>.91?(arid[k]>.4?sand:meadow):scree,weight*.86)
        col.multiplyScalar(.92+.15*rand(k,0,seed))
        color.setXYZ(k,col.r,col.g,col.b)
      }
    }
    color.needsUpdate=true
    pos.needsUpdate=true
    geometry.computeBoundingSphere()
    ctx.setTransform(scale,0,0,scale,atlas.width/2,atlas.width/2)
    ctx.clearRect(-32,-32,64,64)
    ctx.lineCap=ctx.lineJoin='round'
    planner=null
    const crossings=planBridges(network,channels,elevation)
    bridges=crossings.bridges
    clipped=crossings.network
    drawRoads(ctx,clipped)
    drawRivers(ctx,channels)
    if(water?.lakes.size)drawLakes(ctx,fieldWater,water.lakes)
    mask=ctx.getImageData(0,0,atlas.width,atlas.height).data
    lavaCells.clear()
    surface=roadSurface(scene,geometry,mat,crossings.network,elevation,onRiver,world.villages,N)
    tiles=paving(scene,clipped,world,elevation,onRiver,bridges,tileScale)
    // Route after channels and road cuts. Keep the water mask separate so
    // the planner never mistakes lava for a river or a bridge crossing.
    flows=vents.length?drawLava(ctx,vents,elevation,nearPath,riverEdge,hydrology().ocean):[]
    if(flows.length){
      delta=deposits(flows,pos,color,N,hydrology().ocean,nearPath)
      // Dry slopes also have animated lava.
      if(!advance(Date.now()))heat=volcanicEffects(effects,flows,delta.outlets,elevation)
    }
    for(const path of flows)for(const p of path){
      const k=lavaKey(p.x,p.z)
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)lavaCells.add(k+i+j*1024)
    }
    plan=planPlaces(world,network,elevation,nearPath,onRiver,{
      channels,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12)
    })
    drawStreets(ctx,plan)
    tex.needsUpdate=true
    current=currents(scene,channels,elevation,tex)
  }
  const objects=new T.Group()
  scene.add(objects)
  let mask,plan,motion
  const pixel=(x,z)=>4*(Math.floor((x+32)*scale)+atlas.width*Math.floor((z+32)*scale))
  const nearPath=(x,z)=>water?.wet(x,z)||mask[pixel(x,z)+3]>15||lavaCells.has(lavaKey(x,z))||onBridge(bridges,x,z,.08)
  const onRiver=(x,z)=>{
    if(water?.wet(x,z))return true
    const i=pixel(x,z)
    return mask[i+3]>20&&mask[i+2]>mask[i]
  }
  // Include the narrow green bank bordering the blue river mask.
  const riverEdge=(x,z)=>onRiver(x,z)||nearPath(x,z)&&(
    onRiver(x+.055,z)||onRiver(x-.055,z)||onRiver(x,z+.055)||onRiver(x,z-.055))
  function sampleField(data){
    const field={getY:i=>data[i]}
    return (x,z)=>elevation(x,z,field)
  }
  const cover={trees:sampleField(treeCover),rain:sampleField(rainCover),dry:sampleField(arid)}
  const wetAt=sampleField(wet)
  function scenery(){
    objects.children.forEach(m=>m.dispose?.());objects.clear()
    const mills=populate(objects,world,elevation,nearPath,bridges,channels.filter(c=>c.delta),network,channels,plan,models,coast,surface?.clearance,wetAt,cover)
    const plume=smoke(objects,vents,elevation)
    motion={
      visible:camera=>mills?.visible(camera)||plume?.visible(camera)||heat?.visible(camera)||current?.visible(camera),
      update(seconds){mills?.rotate(seconds);plume?.update(seconds);heat?.update(seconds);current?.update(seconds)}
    }
  }
  // Moving the pointer within a painted region previews the same update.
  // Reuse it until a map redraw, a different site or a new tool option.
  let lastTown
  function previewSite(site,old,joined,carve){
    if(joined?.length)return previewLayout(site,old,joined,carve)
    if(!old?.[5])return previewLayout(site,old,joined,carve)
    const key=site.slice(2,5).join('/')+'/'+carve
    if(lastTown?.plan!==plan||lastTown.old!==old||lastTown.key!==key){
      lastTown={plan,old,key,sample:previewLayout(site,old,joined,carve),site}
    }
    if(lastTown.site[6]?.valley)setValley(site,lastTown.site[6].valley)
    return lastTown.sample
  }
  function previewLayout(site,old,joined,carve){
    let height=elevation
    if(carve||site[6]?.valley){
      const patch=valley(site)
      if(patch){
        setValley(site,patch.floor)
        const preview={getY:k=>patch.changes.get(k)?.h??pos.getY(k)}
        height=(x,z)=>elevation(x,z,preview)
      }
    }
    const villages=world.villages.filter(v=>v!==old&&!joined?.includes(v)&&(v[5]||Math.hypot(v[0]-site[0],v[1]-site[1])<3))
    const index=old?world.villages.indexOf(old):world.villages.length
    const context=plan.districts.filter(d=>villages.includes(world.villages[d.index])).map(d=>({
      ...d,before:d.index<index
    }))
    const rural=plan.rural.filter(f=>!f.reason&&Math.hypot(f.p[0]-site[0],f.p[1]-site[1])<3)
    const stops=plan.landmarks.filter(l=>Math.hypot(l.p[0]-site[0],l.p[1]-site[1])<2.5)
    villages.push(site)
    const sample=planPlaces({...world,villages},network,height,nearPath,onRiver,{
      channels,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12),noStops:true,focus:site,context,stops,rural
    })
    if(height!==elevation)sample.previewHeight=height
    return enoughLots(sample,site)?sample:null
  }
  function canBuild(site){
    if(onRiver(site[0],site[1]))return false
    const sample=planPlaces({...world,villages:[site]},network,elevation,nearPath,onRiver,{
      channels,ocean:hydrology().ocean,blocked:(x,z)=>onBridge(bridges,x,z,.12),noStops:true,noFarms:true
    })
    return enoughLots(sample,site)
  }
  function rebuild(w){ground(w);paths(w.paths);scenery()}
  const suggestSites=walls=>chooseSites(world,network,elevation,onRiver,canBuild,walls)
  function setPavingScale(scale){
    tileScale=scale
    if(!clipped)return
    tiles?.dispose()
    tiles=paving(scene,clipped,world,elevation,onRiver,bridges,tileScale)
  }
  function setModels(data){
    models=kit.gate?{...data,gate:castleGate(kit.gate)}:data
    scenery()
  }
  function hasIslet(q,r){
    return coast.islets.some(p=>{
      const [a,b]=hex(p.x,p.z)
      return a===q&&b===r
    })
  }
  const previewRural=(item,extra=[])=>ruralProposal(item,plan,world,network,elevation,nearPath,onRiver,[...plan.rural,...extra])
  const movable=(p,id)=>canMove(plan,world,elevation,nearPath,p,id)
  const previewRegion=item=>regionProposal(item,plan,world,network,elevation,nearPath,onRiver)
  return {advance,get growing(){return !!delta?.growing},setPavingScale,detail:(cam,h)=>tiles?.update(cam,h),previewRegion,previewRural,get motion(){return motion},get flows(){return flows},previewSite,onRiver,movable,get plan(){return plan},hasIslet,setModels,roads,canBuild,suggestSites,get bridges(){return bridges},get network(){return network},trace,previewSpring,follow,seedRivers,get lakes(){return [...(water?.lakes??[])]},get channels(){return channels},snapshot:()=>Object.assign(pos.clone(),{surface}),mesh,grid,elevation,ground,paths,scenery,rebuild}
}
