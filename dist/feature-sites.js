// Brush availability is separate from file validity. Incompatible layers
// on old maps or repainted soil stay editable and reappear on suitable land.
const exclusions={
  forest:[15,16,27,29,30,31,33],
  bog:[3,4,5,15,16,27,29,30,31,32,33],
  reeds:[5,15,30,32,33],
  flowers:[5,30,32,33],
  thicket:[30,32,33],
  palms:[3,5,12,25,30,32,33],
  fungi:[5,29,30,32,33],
  ice:[32]
}
const hints={
  forest:'Choose ground that supports trees',
  bog:'Choose thawed lowlands for a bog, or use Pond',
  reeds:'Choose a thawed bank for reeds',
  flowers:'Choose unfrozen soil for wildflowers',
  thicket:'Choose soil that supports shrubs',
  palms:'Choose warm ground for palms',
  fungi:'Choose sheltered soil for mushrooms',
  ice:'Choose ground away from hot lava'
}
export function caveMask(base,f){
  if(f?.volcano)return 0
  return [2,3,8,9].includes(base)||f?.relief?127:(f?.hills|f?.peaks)
}
export function unsuitable(base,name,f,index){
  if(name==='cave'&&!(caveMask(base,f)&(index===undefined?127:1<<index)))return 'Choose a hill or mountain for the cave'
  if(exclusions[name]?.includes(base))return hints[name]
}
export function driftName(base){
  return base===5||base===30?'Snowdrifts':base===32?'Ash drifts':'Sand drifts'
}
