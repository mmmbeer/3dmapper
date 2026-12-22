// Keep the old mask immutable. Layout and wave comparisons still read it.
// Only vertices that cross sea level can affect ocean connectivity.
export function localSea(old,previous,base,n,changed){
  if(!changed||!old||!previous||old.length!==base.length)return
  const stride=n+1
  let left=n,right=0,top=n,bottom=0
  for(const k of changed){
    if((previous[k]<=.0001)===(base[k]<=.0001))continue
    const x=k%stride,y=Math.floor(k/stride)
    left=Math.min(left,x);right=Math.max(right,x)
    top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  if(left>right)return old
  left--;top--;right++;bottom++
  const size=(right-left+1)*(bottom-top+1)
  if(left<0||right>n||top<0||bottom>n||size>16384)return

  // The ring itself did not change. If its ocean vertices still form one
  // component inside the box, at least one still has an unchanged path
  // outside to the map edge. A split or a newly opened lake needs a full
  // flood, since it could change the status of water far outside the box.
  const ring=[]
  for(let x=left;x<=right;x++)ring.push(top*stride+x,bottom*stride+x)
  for(let y=top+1;y<bottom;y++)ring.push(y*stride+left,y*stride+right)
  const start=ring.find(k=>old[k])
  const sea=old.slice(),queue=new Int32Array(size)
  for(let y=top;y<=bottom;y++)sea.fill(0,y*stride+left,y*stride+right+1)
  let count=0
  function visit(k){
    if(!sea[k]&&base[k]<=.0001){sea[k]=1;queue[count++]=k}
  }
  if(start!==undefined)visit(start)
  for(let i=0;i<count;i++){
    const k=queue[i],x=k%stride,y=Math.floor(k/stride)
    if(x>left)visit(k-1)
    if(x<right)visit(k+1)
    if(y>top)visit(k-stride)
    if(y<bottom)visit(k+stride)
  }
  if(ring.some(k=>sea[k]!==old[k]))return
  return sea
}
