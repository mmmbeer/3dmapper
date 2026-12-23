import {isWater} from './biomes.js'
import {brush,key} from './world.js'

// Store the offshore type behind an automatic shelf. A missing entry in
// autoWater means a stored tile belongs to the user, including old saves.
export function isLand(w,k){
  return !isWater(w.cells[k]??7)||!!w.features?.[k]?.volcano
}
function refresh(w,q,r){
  const k=key(q,r)
  if(isLand(w,k)||w.cells[k]!==undefined&&w.autoWater?.[k]===undefined)return
  const offshore=w.autoWater?.[k]??7
  if(brush(q,r,1).some(p=>isLand(w,key(...p)))){
    ;(w.autoWater??={})[k]=offshore
    w.cells[k]=19
  }else if(offshore===7&&!w.features?.[k]?.icebergs&&!w.features?.[k]?.bed){
    delete w.cells[k]
    if(w.autoWater)delete w.autoWater[k]
  }else w.cells[k]=offshore
}
export function refreshShelf(w,k){
  for(const [q,r] of brush(...k.split(',').map(Number),1,w))refresh(w,q,r)
  if(w.autoWater&&!Object.keys(w.autoWater).length)delete w.autoWater
}
// Older saves only identify stored tiles. Fill missing neighbors and
// conservatively preserve every stored depth, reef or former exclusion.
export function fillShelf(w,generated=false){
  const land=[]
  for(const [k,id] of Object.entries(w.cells)){
    if(isLand(w,k))land.push(k)
    else if(generated)(w.autoWater??={})[k]=id===19?7:id
  }
  for(const k of land){
    for(const [q,r] of brush(...k.split(',').map(Number),1,w))refresh(w,q,r)
  }
  return w
}
export function validShelf(w){
  const auto=w.autoWater
  return auto===undefined||!!auto&&typeof auto==='object'&&!Array.isArray(auto)&&
    Object.entries(auto).every(([k,id])=>[7,18,20].includes(id)&&
      (w.cells[k]===19||w.cells[k]===id))
}
