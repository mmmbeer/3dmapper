import {groups, isWater} from './biomes.js'

// Old maps store combined brushes. Decode them only when edited so simply
// opening a file preserves its original elevations, colors and undo history.
const legacy={
  1:[0,{forest:true}],
  8:[0,{forest:true,relief:2}],9:[4,{relief:2}],10:[5,{forest:true}],
  11:[0,{forest:true}],12:[0,{}],13:[0,{}],14:[4,{oasis:true}]
}
export function layers(w,k){
  const id=w.cells?.[k]??7
  return legacy[id]??[id,w.features?.[k]??{}]
}
export function validFeatures(base,f){
  if(!f||typeof f!=='object'||Array.isArray(f))return false
  if('erupted' in f){
    if(!f.volcano||!Number.isSafeInteger(f.erupted)||f.erupted<0)return false
    f={...f}
    delete f.erupted
  }
  if(groups.Coast.includes(base))return f.volcano===true&&Object.keys(f).length===1
  if(!groups.Land.includes(base))return false
  return Object.keys(f).length>0&&Object.entries(f).every(([name,v])=>
    name==='relief'?[2,3].includes(v):v===true&&(
      name==='forest'||name==='volcano'||name==='oasis'&&base===4&&!f.relief&&!f.volcano))
}
function store(w,k,base,f){
  w.cells[k]=base
  if(Object.keys(f).length)(w.features??={})[k]=f
  else if(w.features)delete w.features[k]
}
export function splitGenerated(w){
  for(const [k,id] of Object.entries(w.cells)){
    if(legacy[id])store(w,k,legacy[id][0],{...legacy[id][1]})
  }
  return w
}
// A single elevation layer, independent tree cover, and a removable crater.
// A volcano raises its own cone but remembers the relief under it.
export function editCell(w,k,id,remove=false,category){
  const [base,old]=layers(w,k),f={...old}
  if(category==='Land'||!groups.Features.includes(id)){
    if(!groups.Land.includes(id))return {base:id,f:{},same:!old.volcano&&(w.cells[k]??7)===id}
    if(id!==4)delete f.oasis
    return {base:id,f,same:base===id&&![11,12,13].includes(w.cells[k])}
  }
  if(!groups.Land.includes(base)&&!(id===22&&groups.Coast.includes(base)))return {reason:'Paint land first'}
  const name=({1:'forest',2:'relief',3:'relief',14:'oasis',22:'volcano'})[id]
  const value=name==='relief'?id:true
  const same=old[name]===value
  if(remove){
    if(!same)return {reason:'Feature absent'}
    delete f[name]
    if(id===22)delete f.erupted
  }else{
    if(id===14&&(base!==4||f.relief||f.volcano))return {reason:'Choose flat desert'}
    if(f.oasis&&[2,3,22].includes(id))return {reason:'Remove the oasis first'}
    if(f.volcano&&name==='relief')return {reason:'Remove the volcano first'}
    f[name]=value
  }
  return {base,f,same:!remove&&same}
}
export function paintCell(w,k,edit,submerge=false){
  if(edit.reason||edit.same&&!submerge)return false
  store(w,k,edit.base,edit.f)
  if(edit.base===7&&!edit.f.volcano&&!submerge)delete w.cells[k]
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
  if(x!==undefined&&(f.relief||f.volcano)){
    const [q,r]=k.split(',').map(Number)
    if(Math.hypot(x-Math.sqrt(3)*(q+r/2),z-1.5*r)>.72)return base
  }
  if(base===3||f.volcano||f.relief===3)return 3
  if(f.oasis)return 14
  if(base===2||f.relief===2)return base===4?9:f.forest?8:2
  return f.forest?(base===5?10:1):base
}
export const wooded=(w,k)=>!!w.features?.[k]?.forest||[1,8,10,11].includes(w.cells?.[k])
