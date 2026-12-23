// Outside the channel and grading footprint the natural surface, visible
// mesh and dry ground coincide. Send each changed sample only once.
const scalar=['base','depthBelow','pond','drifts','shoreDepth','shoreRock','arid','treeCover',
  'rainCover','frost','marsh','savanna','lava','glacial','snowfield']

export function groundPatch(ground,changed){
  const indices=Uint32Array.from(changed)
  const values=new Float32Array(indices.length*(scalar.length+3))
  let i=0
  for(const name of scalar){
    const source=ground[name]
    for(const k of indices)values[i++]=source[k]
  }
  for(const k of indices){
    for(let c=3*k;c<3*k+3;c++)values[i++]=ground.dryColors[c]
  }
  return {indices,values,coast:ground.coast,vents:ground.vents}
}

export function restorePatch({indices,values},fields,position,color,natural){
  let i=0
  for(const name of scalar){
    const field=fields[name]
    for(const k of indices)field[k]=values[i++]
  }
  for(const k of indices){
    position.setY(k,natural[k]=fields.base[k])
    for(let c=3*k;c<3*k+3;c++)color.array[c]=fields.dryColors[c]=values[i++]
  }
}
