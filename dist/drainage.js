import {reliefAt} from './relief.js'
import {clamp,mix,rand} from './world.js'
import {Queue} from './priority-queue.js'
import {ease,inside} from './river-math.js'

// Label sea-connected water before incision. A closed, zero-height lake
// should never produce a coastal fan or outrank an actual ocean outlet.
export function drainage(getHeight,n=320,seed=931,sea=seaMask(getHeight,n)){
  const stride=n+1,size=stride*stride,step=64/n
  const point=i=>[i%stride*step-32,Math.floor(i/stride)*step-32]
  const index=(x,z)=>clamp(Math.round((x+32)/step),0,n)+stride*clamp(Math.round((z+32)/step),0,n)
  const ocean=(x,z)=>!!sea[index(x,z)]
  // Resolve channels against the same triangles that are rendered. A
  // diagonal not on a mesh edge can cross a high lip between two low cells.
  function sample(x,z){
    const u=clamp((x+32)/step,0,n),v=clamp((z+32)/step,0,n)
    const i=Math.min(n-1,Math.floor(u)),j=Math.min(n-1,Math.floor(v))
    const k=i+stride*j,a=u-i,b=v-j
    return a+b<=1?getHeight(k)*(1-a-b)+getHeight(k+1)*a+getHeight(k+stride)*b:
      getHeight(k+1)*(1-b)+getHeight(k+stride)*(1-a)+getHeight(k+stride+1)*(a+b-1)
  }
  const resistance=new Float32Array(size)
  function flowCost(i,h){
    if(resistance[i])return resistance[i]
    if(h<=.0001)return .2
    const [x,z]=point(i)
    const local=reliefAt(sample,x,z,h,.57),wide=reliefAt(sample,x,z,h,1.18)
    const hollow=clamp(2.6*local.valley+wide.valley)
    const crest=local.ridge+.45*wide.ridge
    return resistance[i]=.32+(1-hollow)*.98+crest*5+Math.max(0,h-.35)*.72
  }

  // Keep the intent of a drag as a cost corridor. Either endpoint can be
  // upstream. Search only near the guide, leaving room to round spurs.
  function follow(guide){
    if(guide.length<2)return null
    let start=guide[0],end=guide.at(-1)
    // When both pins are in water, guide just the land crossing. Start
    // and finish on the two banks, even for a drag from sea to lake.
    if(sample(...start)<=.001&&sample(...end)<=.001){
      if(ocean(...start)&&ocean(...end))return null
      const reverse=ocean(...start)
      const line=reverse?guide.toReversed():guide
      // Anchor the crossing above the wave wash on gently graded banks.
      const bank=[],dry=p=>sample(...p)>.04&&getHeight(index(...p))>.0001
      let before=line[0],after
      for(let i=1;i<line.length;i++){
        const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z
        const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(step*.4)))
        for(let j=1;j<=count;j++){
          const p=[x+dx*j/count,z+dz*j/count]
          if(dry(p)){
            if(after)return null
            bank.push(p)
          }else if(sample(...p)<=.001){
            if(bank.length)after??=p
            else before=p
          }
        }
      }
      if(!bank.length||!after)return null
      const across=bank.length===1?bank:follow(bank)
      if(!across)return null
      const path=[before,...across,after]
      return reverse?path.reverse():path
    }
    const reverse=sample(...start)<sample(...end)
    if(reverse)[start,end]=[end,start]
    if(sample(...start)<.02)return null
    if(index(...start)===index(...end))return [guide[0],guide.at(-1)]
    const corridor=new Float32Array(size).fill(Infinity)
    const radius=Math.ceil(3.2/step)
    const visited=new Set()
    for(let k=1;k<guide.length;k++){
      const [x,z]=guide[k-1],dx=guide[k][0]-x,dz=guide[k][1]-z
      const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/step))
      for(let m=0;m<=count;m++){
        const i=index(x+dx*m/count,z+dz*m/count),col=i%stride,row=Math.floor(i/stride)
        if(visited.has(i))continue
        visited.add(i)
        for(let a=Math.max(0,col-radius);a<=Math.min(n,col+radius);a++)
        for(let b=Math.max(0,row-radius);b<=Math.min(n,row+radius);b++){
          const j=b*stride+a,d=((a-col)**2+(b-row)**2)*step*step
          if(d<corridor[j])corridor[j]=d
        }
      }
    }
    const path=search(start,new Map(),end,corridor)
    return reverse?path?.reverse():path
  }
  // The drainage search pins the outlet and finds a safe valley. Pick
  // a winding channel within it by comparing cross sections from bank
  // to bank. Each candidate keeps its cheapest connected upstream path.
  function meander(line,sinks,guided=false){
    const run=[0],last=line.length-1
    for(let i=1;i<=last;i++)run.push(run[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]))
    if(run[last]<.85)return line
    const source=index(...line[0]),roll=i=>rand(source,i,seed+457)
    let side=roll(0)<.5?-1:1,from=0,to=.48+.68*roll(1),start=0,end=side*(.39+.24*roll(2)),bend=3
    let prev=[{point:line[0],h:sample(...line[0]),cost:0,offset:0}]
    for(let i=1;i<=last;i++){
      const [x,z]=line[i],h=sample(x,z),ds=run[i]-run[i-1]
      // Alternating bars deflect flow on broad flats. Vary their spacing
      // and strength with the map seed, fading out at the exact junction.
      while(run[i]>to){
        from=to
        to+=.98+.98*roll(bend++)
        start=end
        side=-side
        end=side*(.33+.31*roll(bend++))
      }
      const a=line[Math.max(0,i-2)],b=line[Math.min(last,i+2)]
      const dx=b[0]-a[0],dz=b[1]-a[1],span=Math.hypot(dx,dz)||1
      const grade=Math.max(0,sample(...a)-sample(...b))/span
      const straight=span/(run[Math.min(last,i+2)]-run[Math.max(0,i-2)]||1)
      const room=ease((straight-.66)/.32)/(1+2.7*grade)
      // The user supplies the bends on a guided line. Still compare
      // nearby lower channels, but avoid adding bends on a level plain.
      const target=guided?0:mix(start,end,ease((run[i]-from)/(to-from)))*room*ease((run[last]-run[i])/.91)
      const next=[],base=sample(...line[i-1])
      for(let j=-7;j<=7;j++){
        const offset=j*.09
        if(j&&(i===last||Math.abs(offset)>room*.66))continue
        const point=j?[x-dz/span*offset,z+dx/span*offset]:line[i]
        const y=sample(...point)
        // Keep the banks below divides and out of other watercourses.
        if(j&&(!inside(...point)||y<.01||y>h+.037||sinks.has(index(...point))))continue
        let cost=Infinity,parent
        for(const p of prev){
          const length=Math.hypot(point[0]-p.point[0],point[1]-p.point[1])
          if((j||p.offset)&&(length>ds*1.72||length<ds*.44))continue
          const mid=sample((point[0]+p.point[0])*.5,(point[1]+p.point[1])*.5)
          const rise=Math.max(0,mid-p.h)+Math.max(0,y-mid)
          if((j||p.offset)&&(rise>Math.max(0,h-base)+.014||mid<.0001))continue
          const value=p.cost+rise*21+.34*(offset-p.offset)**2+.08*(length-ds)**2
          if(value<cost){cost=value;parent=p}
        }
        if(parent)next.push({point,h:y,offset,parent,
          cost:cost+(offset-target)**2+6*Math.max(-.05,y-h)})
      }
      prev=next
    }
    const path=[]
    for(let p=prev[0];p;p=p.parent)path.push(p.point)
    return path.reverse()
  }
  function trace(start,channels=[],water,width){
    const source=index(...start),sinks=new Map()
    for(const c of channels)if(!c.delta)for(const p of c.samples){
      if(p.h>.02&&p.h<=getHeight(source)+.03)sinks.set(index(p.x,p.z),p)
    }
    if(getHeight(source)<.08||sinks.has(source))return null
    water?.targets(sinks,source,width)
    return search(start,sinks)
  }
  function search(start,sinks,target,corridor){
    const source=index(...start),goal=target?index(...target):-1
    const coastward=target&&getHeight(goal)<=.0001
    const costs=new Float64Array(size).fill(Infinity),prev=new Int32Array(size)
    const queue=new Queue()
    costs[source]=0;queue.push(source,0)
    while(queue.items.length){
      const {value:i,cost}=queue.pop()
      if(cost>costs[i])continue
      const y=getHeight(i)
      if(target?i===goal:y<=.0001||sinks.has(i)){
        const p=sinks.get(i),end=target??(p?[p.x,p.z]:point(i))
        let line=[end]
        for(let j=prev[i];j!==source;j=prev[j])line.push(point(j))
        line.push(start);line.reverse()
        if(!target&&line.length<4)return null
        // Stop a seaward drag at the first shore. Refuse a divide that
        // would require the river to tunnel through a mountain.
        let low=Infinity
        for(let j=0;j<line.length;j++){
          const h=sample(...line[j])
          if(coastward&&h<=.0001){line.length=j+1;break}
          if(target&&h>low+.34)return null
          low=Math.min(low,h)
        }
        // Guided and spring-fed channels share the same transverse
        // valley search. The guide still fixes both ends and the corridor.
        line=meander(line,sinks,!!target)
        for(let pass=0;pass<2;pass++){
          const before=line.slice()
          for(let j=1;j<line.length-1;j++){
            const pt=before[j],mid=pt.map((a,k)=>(before[j-1][k]+2*a+before[j+1][k])/4)
            const h=sample(...mid)
            if(h>.0001&&h<=sample(...pt)+.018)line[j]=mid
          }
        }
        return line
      }
      for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
        if(!(dx||dz)||i%stride+dx<0||i%stride+dx>n)continue
        const j=i+dx+stride*dz
        if(j<0||j>=size||costs[j]<=cost)continue
        const h=getHeight(j),off=corridor?.[j]??0
        if(!Number.isFinite(off)||target&&!coastward&&h<=.0001||coastward&&y<=.0001&&h>.0001)continue
        const mid=dx===dz?(getHeight(i+dx)+getHeight(i+stride*dz))*.5:(h+y)*.5
        const rise=Math.max(0,mid-y)+Math.max(0,h-mid)
        const length=step*(dx&&dz?Math.SQRT2:1)
        const next=cost+length*(flowCost(j,h)+off*.48)+rise*42+rise*rise*245
        if(next<costs[j]){prev[j]=i;costs[j]=next;queue.push(j,next)}
      }
    }
    return null
  }
  return {ocean,trace,follow,sea}
}

function seaMask(getHeight,n){
  const stride=n+1,size=stride*stride
  const sea=new Uint8Array(size),fifo=new Int32Array(size)
  let head=0,tail=0
  function visit(i){
    if(!sea[i]&&getHeight(i)<=.0001){sea[i]=1;fifo[tail++]=i}
  }
  for(let i=0;i<=n;i++){visit(i);visit(size-1-i);visit(i*stride);visit(i*stride+n)}
  while(head<tail){
    const i=fifo[head++]
    if(i%stride)visit(i-1)
    if(i%stride<n)visit(i+1)
    if(i>=stride)visit(i-stride)
    if(i<size-stride)visit(i+stride)
  }
  return sea
}
