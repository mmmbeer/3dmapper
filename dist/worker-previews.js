import {roadHeight,pondMask,sampleGrid} from './generation-core.js'
import {watershed} from './lakes.js'
import {siteLayout,springLines} from './preview-plans.js'
import {roadPlanner} from './roads.js'
import {placement} from './placement.js'
import {proposeTown} from './town-region.js'
import {ruralLimit} from './world.js'
import {regionProposal} from './regions.js'
import {ruralProposal} from './rural.js'

// Share the last committed surface. Pointer messages contain coordinates
// and tool settings only. Invalidate the solver with its parent layout.
export function previewSolver(world,ground,n,basin,routes,mesh,layout,plan){
  const [network,elevation,nearPath,onRiver]=layout.inputs
  const {lake,inPond}=layout.inputs[4]
  const {channels}=routes
  const {natural,protectedBank,bridges}=mesh
  const context={world,plan,elevation,pos:layout.pos,network,nearPath,onRiver,
    channels,bridges,lake,ocean:basin.ocean,natural,protectedBank,n}
  const land={network,elevation,onRiver,previewSite:(...args)=>siteLayout(context,...args)}
  const field={getY:i=>ground.base[i]}
  const height=(x,z)=>sampleGrid(x,z,field,n)
  let water=routes.water,planner
  function ponds(){
    routes.field??=watershed(ground.base,n,basin.ocean)
    return pondMask(routes.field,network,world,ground.vents)
  }
  function roads(){
    return planner??=roadPlanner(world,roadHeight(world,water,inPond,elevation),channels,network)
  }
  return ({kind,p,guide,width,style,item,options},now)=>{
    if(layout.delta?.update(now))planner=null
    switch(kind){
      case 'road':return roads().guidedRoute(guide,style)??[]
      case 'accessible':return roads().accessible(p)
      case 'valley':return basin.follow(guide)??[]
      case 'spring':{
        water??=ponds()
        const points=lake(...p)?null:basin.trace(p,channels,water,width)
        return springLines(points,width,water,height,basin.ocean,world,ponds)
      }
      case 'farm':
      case 'fields':
        if((world.rural?.length??0)>=ruralLimit)return {reason:'Farm brush limit reached'}
        return kind==='farm'?ruralProposal(item,plan,world,network,elevation,nearPath,onRiver,plan.rural)
          :regionProposal(item,plan,world,network,elevation,nearPath,onRiver)
      case 'town':
      case 'district':{
        const result=kind==='town'?placement(world,land,p,...options):proposeTown(world,land,item[3],...options)
        // Resolve indices against editable objects before applying an expansion.
        if(result.joined)result.joined=result.joined.map(v=>world.villages.indexOf(v))
        if(result.old)result.old=world.villages.indexOf(result.old)
        return result
      }
    }
  }
}
