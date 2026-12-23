// A brush preview may have replaced a cut or a bank with dry ground.
// Always restore every previewed vertex, even when the final edit undid it.
const scalar=['base','depthBelow','pond','drifts','shoreDepth','shoreRock','arid','treeCover',
  'rainCover','frost','marsh','savanna','lava','glacial','snowfield']
const shaped=['heights','natural','wet','protectedBank']
const limit=16384

// Regrading and river work can propagate beyond the brush. Compare the
// finished surfaces before sending a sparse update across that boundary.
export function meshChanges(changed,old,mesh){
  if(!changed||changed.size>=limit)return
  const result=new Set(changed)
  for(let k=0,i=0;k<mesh.heights.length;k++,i+=3){
    if(old.heights[k]===mesh.heights[k]&&old.natural[k]===mesh.natural[k]&&
      old.wet[k]===mesh.wet[k]&&old.protectedBank[k]===mesh.protectedBank[k]&&
      old.colors[i]===mesh.colors[i]&&old.colors[i+1]===mesh.colors[i+1]&&old.colors[i+2]===mesh.colors[i+2])continue
    result.add(k)
    if(result.size>=limit)return
  }
  return result
}

export function groundPatch(ground,changed,mesh){
  const indices=Uint32Array.from(changed)
  const values=new Float32Array(indices.length*(scalar.length+3+(mesh?shaped.length+3:0)))
  let i=0
  function pack(source,names,colors){
    for(const name of names){
      const field=source[name]
      for(const k of indices)values[i++]=field[k]
    }
    for(const k of indices)for(let c=3*k;c<3*k+3;c++)values[i++]=colors[c]
  }
  pack(ground,scalar,ground.dryColors)
  if(mesh)pack(mesh,shaped,mesh.colors)
  return {indices,values,finished:!!mesh,coast:ground.coast,vents:ground.vents}
}

export function restorePatch({indices,values,finished},fields,position,color,natural,wet,protectedBank){
  let i=0
  for(const name of scalar){
    const field=fields[name]
    for(const k of indices)field[k]=values[i++]
  }
  for(const k of indices)for(let c=3*k;c<3*k+3;c++)fields.dryColors[c]=values[i++]
  if(finished){
    for(const k of indices)position.setY(k,values[i++])
    for(const field of [natural,wet,protectedBank])for(const k of indices)field[k]=values[i++]
    for(const k of indices)for(let c=3*k;c<3*k+3;c++)color.array[c]=values[i++]
  }else for(const k of indices){
    position.setY(k,natural[k]=fields.base[k])
    protectedBank[k]=fields.pond[k]
    wet[k]=0
    for(let c=3*k;c<3*k+3;c++)color.array[c]=fields.dryColors[c]
  }
}
