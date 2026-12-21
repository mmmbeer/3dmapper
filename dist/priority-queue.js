// Shared min-heap for least-cost terrain paths and river graph traversal.
export class Queue {
  items=[]
  push(value,cost){
    const h=this.items
    let i=h.length
    while(i>0 && h[(i-1)>>1].cost>cost){h[i]=h[(i-1)>>1];i=(i-1)>>1}
    h[i]={value,cost}
  }
  pop(){
    const h=this.items, first=h[0], last=h.pop()
    if(h.length){
      let i=0
      while(i*2+1<h.length){
        let k=i*2+1
        if(k+1<h.length&&h[k+1].cost<h[k].cost)k++
        if(last.cost<=h[k].cost)break
        h[i]=h[k];i=k
      }
      h[i]=last
    }
    return first
  }
}
