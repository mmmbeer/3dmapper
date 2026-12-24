// Exercise editor operations, then rebuild each batch using the production
// terrain worker. This runner can also be used with the browser's own canvas.
import {brush,center,key,generate,validate,roadKinds} from './dist/world.js'
import {landBrushes,groups,brushNames} from './dist/biomes.js'
import {editCell} from './dist/layers.js'
import {createStroke} from './dist/edit-stroke.js'
import {toolState} from './dist/tool-state.js'
import {placement} from './dist/placement.js'
import {landscapeScenery} from './dist/landscape-scenery.js'
import {pondSampler} from './dist/generation-core.js'
import {onCrater} from './dist/feature-clearance.js'

// Expected exclusions use the palette IDs, including the combined brushes.
const denied={
  1:[15,16,27,29,30,31,33],
  14:landBrushes.filter(n=>n!==4),
  51:landBrushes,53:landBrushes,
  41:[3,4,5,9,10,15,16,27,29,30,31,32,33],
  42:[5,10,15,30,32,33],
  43:[5,10,30,32,33],
  44:[30,32,33],
  46:[3,5,10,12,25,30,32,33],
  47:[5,10,29,30,32,33],
  50:[32],
  54:landBrushes.filter(n=>![2,3,8,9].includes(n))
}

export async function matrix(land,run,report=()=>{},features=groups.Features){
  let allowed=0,rejected=0,roads=0,villages=0
  const errors=[]
  for(const id of features){
    const w=generate(931,'blank')
    // Defer graphics between clicks, as for a pending brush frame. The
    // real renderer and worker process the accumulated source after each pass.
    const session={map:w},mode=toolState(session)
    const store={snapshot:()=>JSON.stringify(w),commit(){},appendPaths:paths=>w.paths.push(...paths)}
    const view={land:{brushGround:()=>true,paths(){},scenery(){},previewSite:(...a)=>land.previewSite(...a),
      elevation:(...a)=>land.elevation(...a),onRiver:(...a)=>land.onRiver(...a),
      get network(){return land.network},roads:()=>land.roads()},redraw(){}}
    const stroke=createStroke(session,mode,view,{clear(){}},store,{style:{}})
    function draw(tool,points,biome,category){
      Object.assign(mode,{tool,category,biome})
      session.drag={before:store.snapshot()}
      for(const p of points)stroke.stroke(p)
      stroke.finish()
    }
    const cases=landBrushes.map((base,i)=>{
      const r=4*(Math.floor(i/5)-2),q=4*(i%5-2)-r/2,k=key(q,r),p=center(q,r)
      const label=brushNames[base]+' / '+brushNames[id]
      const check=(ok,why)=>{if(!ok)errors.push(label+' – '+why)}
      for(const c of brush(q,r,2))w.cells[key(...c)]=0
      draw('Terrain',[p],base,'Land')
      const old=store.snapshot()
      const edit=editCell(w,k,id,false,'Features')
      const blocked=!!denied[id]?.includes(base)
      check(!!edit.reason===blocked,'wrong availability '+(edit.reason??'allowed'))
      draw('Terrain',[p],id,'Features')
      if(blocked){
        rejected++
        check(old===store.snapshot(),'blocked edit changed map')
      }else{
        allowed++
        check(!!w.features?.[k],'missing layer')
      }
      return {p,k,check,blocked,base}
    })
    const rebuild=async()=>run(()=>land.rebuild(validate(JSON.parse(store.snapshot()))))
    await rebuild()
    for(const [i,{p:[x,z],k,check,blocked}] of cases.entries()){
      if(!blocked){
        if(id===40||id===14||id===22){
          check(!land.roads().accessible([x,z]),'road anchor on water or crater')
          check(placement(w,land,[x,z],'Village',false,true,true).reason,'settlement accepted on water or crater')
          if(id!==22)check(land.elevation(x,z)<.001||land.onRiver(x,z),'dry pond')
        }
        if(id>=41&&id<=50||id>=54){
          const parts=[]
          landscapeScenery(w.features[k].landscape,w,k,x,z,land.elevation,()=>true,true,(...a)=>parts.push(a),1)
          check(parts.length&&parts.every(a=>a.slice(1).every(Number.isFinite)),'no valid scenery')
        }
      }
      mode.roadKind=roadKinds[(id+i)%roadKinds.length]
      mode.widths.Road=.11
      draw('Road',[[x-1.75,z],[x+1.75,z]])
      check(w.paths.length===i+1,'road missing')
    }
    await rebuild()
    const {fields,n}=land.cartography(),pond=pondSampler(fields,n)
    for(const [i,{p:[x,z],check}] of cases.entries()){
      const path=w.paths[i]
      if(!path)continue
      roads++
      let valid=true
      for(let j=1;j<path.points.length;j++){
        const [a,b]=path.points[j-1],[c,d]=path.points[j]
        for(let n=0;n<=12;n++){
          const u=a+(c-a)*n/12,v=b+(d-b)*n/12
          if(!(land.elevation(u,v)>.001)||onCrater(w,u,v)||id===40&&pond(u,v))valid=false
        }
      }
      check(valid,'unsafe crossing')
      // Prefer a lot within this hex. The flanks of a volcano or a
      // large basin may require the next strip of dry land.
      const sites=[[0,.4],[0,-.48],[.48,.54],[-.42,-.58],[0,.78],[0,-.84],[0,1.1],[0,-1.2],[1.14,.78]]
      const p=sites.map(([a,b])=>[x+a,z+b]).find(point=>placement(w,land,point,'Village',false,true,true).site)
      check(p,'no suitable settlement')
      if(p)draw('Places',[p])
    }
    await rebuild()
    for(const [i,{check}] of cases.entries()){
      const district=land.plan.districts.find(d=>d.index===i)
      check(district?.lots.length>=3,'missing lots after reload')
      if(!district)continue
      villages++
      check(district.lots.every(({p})=>land.elevation(...p)>.04&&!onCrater(w,...p)&&!(id===40&&pond(...p))),'unsafe lots')
    }
    checkMesh(land,errors,id)
    report({id,allowed,rejected,roads,villages,errors})
  }
  return {allowed,rejected,roads,villages,errors}
}
function checkMesh(land,errors,id){
  if(!land.snapshot().array.every(Number.isFinite)||!land.mesh.geometry.attributes.color.array.every(Number.isFinite))
    errors.push('Nonfinite mesh for '+id)
}
