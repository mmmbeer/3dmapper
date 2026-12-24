import {center,brush,key} from './world.js'
import {isWater} from './biomes.js'
import {changedRidges} from './ranges.js'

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

export function terrainPatch(w,N,changes,bedOnly,worker,setCell,previous,bins,previousRanges,ranges){
  const step=64/N,stride=N+1
  // The worker diffs the automatic water shelf too. Only adjacent
  // relief and vents depend on whether this cell became an island.
  const affected=new Map()
  for(const [q,r] of changes)for(const c of brush(q,r,1)){
    const k=key(...c)
    if(c[0]===q&&c[1]===r||!bedOnly&&(!worker&&isWater(w.cells[k]??7)||w.features?.[k]?.volcano||w.features?.[k]?.relief))affected.set(k,c)
  }
  for(const [k,[q,r]] of affected)setCell(q,r,w.cells[k]??7)
  const dirty=new Set()
  function mark(x,z,width,height=width){
    for(let j=Math.max(0,Math.floor((z+32)/step));j<=Math.min(N,Math.ceil((z+32+height)/step));j++)
    for(let i=Math.max(0,Math.floor((x+32)/step));i<=Math.min(N,Math.ceil((x+32+width)/step));i++)dirty.add(j*stride+i)
  }
  for(const [q,r] of affected.values()){
    const [x,z]=center(q,r)
    mark(x-2.7,z-2.7,5.4)
  }
  if(!bedOnly){
    for(const [k,bin] of previous)if(!bins.has(k))mark(bin.x,bin.z,2)
    for(const [k,bin] of bins){
      const prev=previous.get(k)?.signatures
      if(prev?.length!==bin.signatures.length||bin.signatures.some((s,i)=>s!==prev[i]))mark(bin.x,bin.z,2)
    }
    changedRidges(previousRanges,ranges,mark)
  }
  return dirty
}

// Compare every overlapping contribution used by sculpt(), including
// direction for escarpments. A removed stroke restores the ground below it.
export function linePatch(before,after){
  const dirty=new Set()
  for(const k of before?.keys()??[])if(!after?.has(k))dirty.add(k)
  for(const [k,hit] of after??[]){
    let a=before?.get(k),b=hit
    while(a&&b&&a.d===b.d&&a.side===b.side&&a.line.kind===b.line.kind&&a.line.strength===b.line.strength){
      a=a.next;b=b.next
    }
    if(a||b)dirty.add(k)
  }
  return dirty
}

// landscapeSample is gated by a radius of one map unit. Keep a margin
// at the lattice boundary for the rounded coordinates of PlaneGeometry.
export function stampPatch(w,n,changes,setCell){
  const dirty=new Set(),step=64/n
  for(const [q,r] of changes){
    setCell(q,r,w.cells[key(q,r)])
    const [x,z]=center(q,r)
    const lo=v=>Math.max(0,Math.floor((v+31)/step))
    const hi=v=>Math.min(n,Math.ceil((v+33)/step))
    for(let j=lo(z);j<=hi(z);j++)for(let i=lo(x);i<=hi(x);i++)dirty.add(j*(n+1)+i)
  }
  return dirty
}

export function updatePatch(dirty,fields,stride,compute,edited,coverChanges,bedOnly){
  const {shoreDepth,treeCover,rainCover,arid,frost,marsh,savanna}=fields
  for(const k of dirty){
    if(bedOnly&&shoreDepth[k]<=0)continue
    const trees=treeCover[k],rain=rainCover[k],dry=arid[k]
    const cold=frost[k],swamp=marsh[k],open=savanna[k]
    compute(k%stride,Math.floor(k/stride),bedOnly)
    if(coverChanges&&(trees!==treeCover[k]||rain!==rainCover[k]||dry!==arid[k]||
      cold!==frost[k]||swamp!==marsh[k]||open!==savanna[k]))coverChanges.add(k)
    edited?.add(k)
  }
}
