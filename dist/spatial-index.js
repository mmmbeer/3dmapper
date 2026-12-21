// Map coordinates fit inside ±32. Index whole padded bounds, so a point
// query visits one bucket and runs an exact test on candidates.
// Very long diagonal segments stay in a separate list to bound memory.
export function spatialIndex(size=.32){
  const buckets=new Map(),wide=[],empty=[]
  const cell=x=>Math.floor(x/size)
  const key=(i,j)=>i*65536+j
  function insert(item,a,b,pad){
    const left=cell(Math.min(a[0],b[0])-pad),right=cell(Math.max(a[0],b[0])+pad)
    const top=cell(Math.min(a[1],b[1])-pad),bottom=cell(Math.max(a[1],b[1])+pad)
    if((right-left+1)*(bottom-top+1)>128){wide.push(item);return}
    for(let i=left;i<=right;i++)for(let j=top;j<=bottom;j++){
      const id=key(i,j)
      let list=buckets.get(id)
      if(!list)buckets.set(id,list=[])
      list.push(item)
    }
  }
  function some(p,test){
    const list=buckets.get(key(cell(p[0]),cell(p[1])))??empty
    return list.some(test)||wide.some(test)
  }
  function each(p,visit){
    buckets.get(key(cell(p[0]),cell(p[1])))?.forEach(visit)
    wide.forEach(visit)
  }
  return {insert,some,each}
}
