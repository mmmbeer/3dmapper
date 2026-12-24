import {validBed,bedNames,editBed,kelpId} from './bed-brushes.js'
import {unsuitable} from './feature-sites.js'
import {obstruction} from './feature-clearance.js'
import {defaultBerg,validBerg} from './icebergs.js'
import {inGrid} from './world.js'
import {validVariations,pruneVariations,varyFeature} from './feature-variants.js'
import {landscapes,validLandscape,editLandscape} from './landscape-brushes.js'
import {applyHeight,validHeights} from './peak-levels.js'
import {isLand,refreshShelf} from './shelf.js'
import {masks,segmentFields,validSegments,changeSegment,localSegment,woods} from './segments.js'
import {groups,iceId,isWater} from './biomes.js'

// Old maps store combined brushes. Decode them only when edited so simply
// opening a file preserves its original elevations, colors and undo history.
const legacy={
  1:[0,{forest:true}],
  8:[0,{forest:true,relief:2}],9:[4,{relief:2}],10:[5,{forest:true}],
  14:[4,{oasis:true}]
}
// Newly painted alpine forest joins the range as a full mountain. Keep
// the snow-and-forest interpretation of legacy cells when editing old maps.
const composites={...legacy,10:[3,{forest:true}]}
export function layers(w,k){
  const id=w.cells?.[k]??7
  if(id===11&&!w.features?.[k])return [11,{forest:true}]
  return legacy[id]??[id,w.features?.[k]??{}]
}
export function validFeatures(base,f){
  if(!f||typeof f!=='object'||Array.isArray(f))return false
  if('variations' in f){
    if(!validVariations(f))return false
    f={...f}
    delete f.variations
  }
  if('icebergs' in f||'bed' in f)return isWater(base)&&Object.keys(f).every(n=>n==='icebergs'?validBerg(f.icebergs):n==='bed'&&validBed(f.bed))
  if('flowLimit' in f){
    if(!f.volcano||!Number.isInteger(f.flowLimit)||f.flowLimit<1||f.flowLimit>4)return false
    f={...f}
    delete f.flowLimit
  }
  if('erupted' in f){
    if(!f.volcano||!Number.isSafeInteger(f.erupted)||f.erupted<0)return false
    f={...f}
    delete f.erupted
  }
  if(base===iceId)return false
  if(groups.Coast.includes(base))return f.volcano===true&&Object.keys(f).length===1
  if(!groups.Land.includes(base)||!validSegments(base,f))return false
  return Object.keys(f).length>0&&Object.entries(f).every(([name,v])=>
    name==='crystalCount'||name==='floatingCount'?f.landscape?.[name==='crystalCount'?'crystals':'floating']?.[0]===1&&Number.isInteger(v)&&v>=1&&v<=4:
    name==='forest'&&base===11&&v===false?true:
    name==='landscape'?validLandscape(v)&&!(f.volcano&&v.pond):name==='heights'?validHeights(base,f):masks.includes(name)||(name==='relief'?[2,3].includes(v):v===true&&(
      name==='forest'||name==='volcano'||name==='oasis'&&base===4&&!f.relief&&!f.volcano)))
}
function store(w,k,base,f){
  pruneVariations(f)
  w.cells[k]=base
  if(Object.keys(f).length)(w.features??={})[k]=f
  else if(w.features)delete w.features[k]
}
export function rerollFeature(w,k,id,index){
  const [base,old]=layers(w,k),f={...old}
  varyFeature(f,id,index)
  store(w,k,base,f)
}
export function splitGenerated(w){
  for(const [k,id] of Object.entries(w.cells)){
    if([11,25,26].includes(id))store(w,k,id,{forest:true})
    else if(composites[id])store(w,k,composites[id][0],{...composites[id][1]})
  }
  return w
}
// A single elevation layer, independent tree cover, and a removable crater.
// A volcano raises its own cone but remembers the relief under it.
export function editCell(w,k,id,remove=false,category,index,level=0,flowLimit=0,settings={}){
  if(w.gridSize&&!inGrid(w,...k.split(',').map(Number)))return {reason:'Outside the map'}
  if(category!=='Land'&&Object.hasOwn(bedNames,id)){
    const [base,old]=layers(w,k)
    if(isWater(base))return editBed(base,old,id,remove,index,level,settings)
    if(id===kelpId)return {reason:'Choose open water for kelp'}
  }
  if(id===51){
    const [base,old]=layers(w,k)
    if(!isWater(base)||old.volcano)return {reason:'Choose open water'}
    if(index!==undefined)return {reason:'Choose a whole hex'}
    if(remove&&!old.icebergs)return {reason:'No icebergs here'}
    const berg=settings[id]??defaultBerg
    const same=old.icebergs?.kind===berg.kind&&old.icebergs?.count===berg.count
    const f={...old}
    if(remove)delete f.icebergs
    else f.icebergs={...berg}
    return {base,f,same:!remove&&same,waterFeature:true}
  }
  if(w.cells[k]===iceId&&category!=='Land'&&groups.Features.includes(id))return {reason:'Choose solid ground away from sea ice'}
  if(Object.hasOwn(landscapes,id)){
    const [base,old]=layers(w,k)
    if(!groups.Land.includes(base))return {reason:'Paint land first'}
    const level=settings[id]??2
    const edit=editLandscape(base,{...old},id,remove,index,level)
    if(edit.reason)return edit
    if(id===55||id===56){
      const name=landscapes[id][0],field=id===55?'crystalCount':'floatingCount'
      if(!edit.f.landscape?.[name])delete edit.f[field]
      else if(index===undefined){
        const count=settings[field]||0
        if(count!==(old[field]??0))edit.same=false
        if(count)edit.f[field]=count
        else delete edit.f[field]
        // A new whole-hex stamp replaces all previous segment overrides.
        if(old.variations?.[name]?.slice(1).some(Boolean)){
          const roll=old.variations[name][0]
          edit.f.variations={...old.variations,[name]:[roll,0,0,0,0,0,0,0]}
          edit.same=false
        }
      }
    }
    if(remove)return edit
    const reason=unsuitable(base,landscapes[id][0],old,index)||(id===40&&obstruction(w,k,id,index,level))
    return reason?{reason}:edit
  }
  const edit=changeLayer(w,k,id,remove,category,index)
  if(!remove&&!edit.reason&&(id===22||id===14)){
    const reason=obstruction(w,k,id,index)
    if(reason)return {reason}
  }
  if(id===22&&edit.f){
    if((edit.f.flowLimit??0)!==flowLimit)edit.same=false
    if(remove||!flowLimit)delete edit.f.flowLimit
    else edit.f.flowLimit=flowLimit
  }
  // A bare legacy rainforest ID implies mature canopy. Remember explicit
  // clearing, including the last segment, without changing the climate.
  if(edit.base===11&&id===1&&remove&&!edit.f.forest)edit.f.forest=false
  if(edit.base!==11&&edit.f?.forest===false)delete edit.f.forest
  return applyHeight(edit,id,remove,category,index,level)
}
function changeLayer(w,k,id,remove,category,index){
  const [base,old]=layers(w,k),f={...old}
  if(f.bed){
    if(id===22&&!remove)return {reason:'Remove the underwater features first'}
    if(isWater(id)&&category!=='Erase')return {base:id,f,same:w.cells[k]===id&&w.autoWater?.[k]===undefined}
    if(category==='Land'||!groups.Features.includes(id))delete f.bed
  }
  if(f.icebergs){
    if(id===22&&!remove)return {reason:'Remove the icebergs first'}
    if(isWater(id)&&category!=='Erase')return {base:id,f,same:w.cells[k]===id&&w.autoWater?.[k]===undefined}
    delete f.icebergs
  }
  // Composite land brushes write ordinary editable layers. A subsequent
  // feature stroke can remove the canopy or hills without losing the soil.
  // Forest over a peak or a lava bed adds cover without replacing the
  // substrate. Both forest buttons use the same removable layer here.
  if(category==='Land'&&id===1&&(base===3||base===32||old.relief===3||old.peaks)){
    return changeLayer(w,k,id,false,'Features',index)
  }
  if(category==='Land'&&composites[id]&&id!==14){
    const [soil,cover]=composites[id]
    const next={...f,...cover}
    delete next.oasis;delete next.pools
    if(cover.forest){delete next.groves;delete next.gaps}
    if(cover.relief){delete next.hills;delete next.peaks}
    return {base:soil,f:next,same:base===soil&&JSON.stringify(f)===JSON.stringify(next)}
  }
  if(category==='Land'||!groups.Features.includes(id)){
    if(!groups.Land.includes(id)){
      const reset=category==='Erase',automatic=w.autoWater?.[k]!==undefined
      const same=reset?automatic||w.cells[k]===undefined:!automatic&&w.cells[k]===id
      return {base:id,f:{},same:!old.volcano&&!old.icebergs&&!old.bed&&same,reset}
    }
    if(id!==4){delete f.oasis;delete f.pools}
    if([11,25,26].includes(id)){
      delete f.gaps;delete f.groves
      f.forest=true
    }
    return {base:id,f,same:base===id&&JSON.stringify(f)===JSON.stringify(old)}
  }
  if(!groups.Land.includes(base)&&!(id===22&&groups.Coast.includes(base)))return {reason:'Paint land first'}
  if(id===1&&!remove){
    const reason=unsuitable(base,'forest')
    if(reason)return {reason}
  }
  if(index!==undefined)return changeSegment(base,f,id,remove,index)
  const field=segmentFields[id]
  const partial=!!(f[field]||id===1&&f.gaps)
  const name=({1:'forest',2:'relief',3:'relief',14:'oasis',22:'volcano'})[id]
  const value=name==='relief'?id:true
  const same=old[name]===value
  if(remove){
    if(!same&&!partial)return {reason:'Feature absent'}
    if(same)delete f[name]
    if(field)delete f[field]
    if(id===1)delete f.gaps
    if(id===22)delete f.erupted
  }else{
    if(id===14&&(base!==4||f.relief||f.volcano||f.hills||f.peaks))return {reason:'Choose flat desert'}
    if((f.oasis||f.pools)&&[2,3,22].includes(id))return {reason:'Remove the oasis first'}
    if(id===22&&f.landscape?.pond)return {reason:'Remove the pond first'}
    if(f.volcano&&name==='relief')return {reason:'Remove the volcano first'}
    if(id===1){delete f.groves;delete f.gaps}
    if(name==='relief'){delete f.hills;delete f.peaks}
    if(id===14)delete f.pools
    f[name]=value
  }
  return {base,f,same:!remove&&same&&!partial&&!(name==='relief'&&(old.hills||old.peaks))}
}
export function paintCell(w,k,edit,submerge=false){
  if(edit.reason||edit.same&&!submerge)return false
  if(edit.waterFeature){
    // Keep the automatic shelf editable, even on previously implicit sea.
    if(w.cells[k]===undefined)(w.autoWater??={})[k]=7
    store(w,k,edit.base,edit.f)
    if(!edit.f.icebergs&&!edit.f.bed&&w.autoWater?.[k]!==undefined)refreshShelf(w,k)
    return true
  }
  const wasLand=isLand(w,k)
  if(w.autoWater&&w.autoWater[k]!==undefined){
    delete w.autoWater[k]
    if(!Object.keys(w.autoWater).length)delete w.autoWater
  }
  store(w,k,edit.base,edit.f)
  if(edit.reset&&!submerge)delete w.cells[k]
  if(edit.reset||wasLand!==isLand(w,k))refreshShelf(w,k)
  if(isWater(edit.base)&&!edit.f.volcano&&w.variants)delete w.variants[k]
  return true
}

// Supply existing planners with the landform they care about. Cover is
// queried independently by fields and by the vegetation pass.
export function landform(w,k,x,z){
  const f=w.features?.[k]
  if(!f)return w.cells?.[k]
  const base=w.cells[k]
  // Point queries can use the clear ground around an isolated feature.
  // Whole-hex tools still query the dominant form at the center.
  let forest=f.forest,relief=f.relief
  if(x!==undefined&&(f.relief||f.volcano)){
    const [q,r]=k.split(',').map(Number)
    if(Math.hypot(x-Math.sqrt(3)*(q+r/2),z-1.5*r)>.72){
      if(f.volcano||!(f.groves||f.gaps||f.hills||f.peaks))return base
      relief=undefined
    }
  }
  if(x!==undefined&&(f.groves||f.gaps||f.hills||f.peaks||f.pools)){
    const bit=1<<localSegment(k,x,z)
    forest=woods(f)&bit
    if(f.pools&bit)return 14
    if(f.peaks&bit)relief=3
    if(f.hills&bit)relief=2
  }
  if(forest&&unsuitable(base,'forest'))forest=false
  if(base===3||f.volcano||relief===3)return 3
  if(f.oasis)return 14
  if(base===2||relief===2)return base===4?9:forest?8:2
  return forest&&base===5?10:forest&&base===0?1:base
}
export function wooded(w,k,x,z){
  const f=w.features?.[k]
  if(unsuitable(w.cells?.[k],'forest'))return false
  if(x!==undefined&&(f?.groves||f?.gaps))return !!(woods(f)&(1<<localSegment(k,x,z)))
  return !!f?.forest||[1,8,10].includes(w.cells?.[k])||w.cells?.[k]===11&&!f
}
