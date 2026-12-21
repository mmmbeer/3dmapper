export function placeBridges(bridges,height,place,models){
  for(const {x,z,angle,width,len,kind} of bridges){
    const sn=Math.sin(angle),cs=Math.cos(angle)
    const low=height(x-sn*len*.5,z-cs*len*.5),high=height(x+sn*len*.5,z+cs*len*.5)
    if(!Number.isFinite(low+high)||Math.min(low,high)<.012)continue
    const stone=kind==='stone'||kind==='snow'
    // The normalized meshes have different deck heights at their ends.
    // Fit those surfaces to the bank grade and keep rail height in scale
    // with the road instead of stretching it to match the river width.
    const h=Math.min(len*.36,width*(stone?1.04:.79),stone?.34:.23)
    const grade=t=>low+(high-low)*t
    const arch=t=>4*t*(1-t)
    const n=Math.max(6,Math.ceil(len/.067))
    let clear=!!models
    for(let i=1;i<n&&clear;i++){
      const t=i/n,d=(t-.5)*len
      if(height(x+sn*d,z+cs*d)>grade(t)+arch(t)*h*(stone?.14:.36)+.015)clear=false
    }
    if(clear){
      const span=len+(stone?0:Math.min(.06,len*.095))
      const floor=grade(.5)+.009-h*(stone?.58:.145)
      place(stone?'stonebridge':'bridge',0xffffff,x,floor,z,width*(stone?1:1.14),h,span,angle,0,(high-low)*span/len)
      continue
    }
    // A low, segmented deck can follow uneven approaches where a rigid
    // arch would intersect the ground. Both ends meet the painted road.
    const deck=t=>{
      const d=(t-.5)*len
      return Math.max(height(x+sn*d,z+cs*d),grade(t)+arch(t)*h*.38)+.009
    }
    for(let i=0;i<n;i++){
      const d=((i+.5)/n-.5)*len,X=x+sn*d,Z=z+cs*d
      const y0=deck(i/n),y1=deck((i+1)/n),Y=(y0+y1)/2
      const tint=stone?(i%2?0xaaa399:0xbab1a5):(i%2?0xad7141:0xc58a54)
      place('cube',tint,X,Y-.018,Z,width,.036,len/n*1.01,angle,0,y1-y0)
      for(const side of [-1,1]){
        const u=X+cs*width*.47*side,v=Z-sn*width*.47*side
        place('cube',stone?0x8d8880:0x794223,u,Y+.065,v,.021,.026,len/n*1.04,angle,0,y1-y0)
        if(i%4===0||i===n-1)place('cube',stone?0x797466:0x623c23,u,Y+.027,v,.029,.13,.029,angle)
      }
    }
  }
}

export function signposts(junctions,bridges,height,place,models,trail,reserved){
  // Place a wooden direction post on the open shoulder of each fork.
  const posts=[]
  for(const {p:[x,z],angles,width} of junctions){
    if(bridges.some(b=>Math.hypot(b.x-x,b.z-z)<b.len*.55))continue
    const arms=angles.slice().sort((a,b)=>a-b)
    const gaps=arms.map((a,i)=>({a,gap:(arms[i+1]??arms[0]+Math.PI*2)-a}))
    for(const {a,gap} of gaps.sort((a,b)=>b.gap-a.gap)){
      const d=width*.91+.23,t=a+gap/2
      const X=x+d*Math.cos(t),Z=z+d*Math.sin(t),Y=height(X,Z)
      if(!(Y>.13)||trail(X,Z)||posts.some(p=>Math.hypot(p[0]-X,p[1]-Z)<.82))continue
      if(reserved(X,Z))continue
      posts.push([X,Z])
      if(models){place('sign',0xffffff,X,Y-.026,Z,.147,.237,.139,-a);break}
      place('cube',0x674125,X,Y+.125,Z,.038,.29,.038)
      for(let j=0;j<2;j++){
        const u=a+gap*j
        place('cube',j?0xd59447:0xf1c173,X+.06*Math.cos(u),Y+.24-j*.07,Z+.06*Math.sin(u),.21,.06,.035,-u)
      }
      break
    }
  }
}
