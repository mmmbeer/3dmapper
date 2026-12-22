// Natural keeps the original seeded relief. Explicit levels still vary
// between neighbors, but their height ranges stay distinct.
export const peakLevels=['Natural','Low','Medium','High','Towering']
export const featureScale=level=>[1,.62,1.1,1.65,2.35][level??0]
export function crestHeight(natural,level){
  return level?[0,1.05,1.72,2.36,3.36][level]+(natural-2.13)*.48:natural
}

// A base range, a local summit and the seven segments can coexist.
// Keep overrides sparse so untouched maps need no migration.
function present(base,f,slot){
  if(slot==='land')return base===3
  if(slot==='peak')return f.relief===3
  return /^[0-6]$/.test(slot)&&!!(f.peaks&(1<<Number(slot)))
}
export function validHeights(base,f){
  const h=f.heights
  return !!h&&typeof h==='object'&&!Array.isArray(h)&&Object.keys(h).length>0&&
    Object.entries(h).every(([slot,n])=>present(base,f,slot)&&Number.isInteger(n)&&n>0&&n<peakLevels.length)
}
export function applyHeight(edit,id,remove,category,index,level){
  if(edit.reason)return edit
  const {base,f}=edit
  const painting=id===3&&(category==='Land'||!remove)
  if(!f.heights&&!(painting&&level))return edit
  const heights={...f.heights}
  for(const slot of Object.keys(heights))if(!present(base,f,slot))delete heights[slot]
  if(painting){
    const slot=category==='Land'?'land':index===undefined||index===0&&f.relief===3?'peak':index
    if((heights[slot]??0)!==level)edit.same=false
    if(level)heights[slot]=level
    else delete heights[slot]
  }
  if(Object.keys(heights).length)f.heights=heights
  else delete f.heights
  return edit
}
