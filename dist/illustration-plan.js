import {shoreLayout} from './shore-stamps.js'
import {lineLayers} from './line-ink.js'
import {routeMasks} from './route-masks.js'

// The projection owns one layout and at most one set of style-specific
// silhouettes. Neither the output canvas nor a palette is retained.
const plans=new WeakMap()
export function illustrationPlan(m,style,probe){
  let plan=plans.get(m)
  if(!plan||plan.marks!==m.marks||plan.places!==m.places){
    const layout=shoreLayout(m)
    const ground=[],cuts=[],upright=[],ice=[]
    for(const mark of m.marks){
      if(mark.hidden)continue
      if(mark.type==='crater'||mark.type==='ravine')cuts.push(mark)
      else if(['glacier','snowdrift','seaIce'].includes(mark.type))ground.push(mark)
      else if(mark.type==='iceberg')ice.push(mark)
      else upright.push(mark.type==='ridge'?mark:layout.relief(mark))
    }
    const layers=lineLayers(m.terrainLines)
    if(layers.length){
      for(const layer of layers)upright.push(layer)
      upright.sort((a,b)=>a.front-b.front)
    }
    plan={marks:m.marks,places:m.places,layout,ground,cuts,upright,ice,
      ordered:[...m.places].sort((a,b)=>a.front-b.front)}
    plans.set(m,plan)
  }
  if(plan.active?.style===style)return plan.active
  const {layout,ground,cuts,upright,ice,ordered}=plan
  const seats=ordered.map(place=>({...layout.settlement(place,style),place}))
  const masks=routeMasks(m)
  if(!m.roads.length&&!m.lava.length&&!m.rivers.length&&!m.bridges.length&&!seats.length)masks.finish()
  const result={style,ground,cuts,upright,ice,seats,masks,
    finish(){
      // A standalone pixel probe paints only nearby symbols. Never let
      // that subset replace a full set of foreground silhouettes.
      if(!probe&&plan.active!==result){
        masks.finish()
        plan.active=result
      }
    }}
  return result
}
