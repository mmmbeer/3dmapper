import {center,rand,localSeed,mix,root} from './world.js'

const tau=Math.PI*2
const colors=[
  [0xffdc5a,0x11677b,0xffad24],
  [0xabf6ff,0x174584,0xffce3d],
  [0xff9652,0xfff4d7,0xb84246]
]

// Pick an axis along the actual surviving colonies. Try shorter loops on
// narrow shelves. Validate the entire school corridor while the editor is idle.
export function schoolRoute(w,k,colonies,depth,blocked){
  if(colonies.length<3)return
  const [q,r]=k.split(',').map(Number),[cx,cz]=center(q,r)
  const seed=localSeed(w,k),roll=i=>rand(q,r,seed+4620+i)
  const first=colonies[Math.floor(roll(0)*colonies.length)]
  let far=0,angle=0
  for(const c of colonies){
    const dx=c.x-first.x,dz=c.z-first.z,d=dx*dx+dz*dz
    if(d>far){far=d;angle=Math.atan2(dz,dx)}
  }
  const sign=roll(1)<.5?-1:1
  for(let attempt=0;attempt<6;attempt++){
    const a=angle+(attempt%2?1.18:0)
    const major=.41-.047*attempt,minor=major*(.39+.19*roll(2))
    const focus=colonies[Math.floor(roll(3+attempt)*colonies.length)]
    const u=cx+(focus.x-cx)*.44,v=cz+(focus.z-cz)*.44
    const cos=Math.cos(a),sin=Math.sin(a)
    const route=[]
    let length=0
    for(let i=0;i<=36;i++){
      const t=sign*tau*i/36
      const along=major*Math.cos(t),side=minor*(Math.sin(t)+.21*Math.sin(2*t+seed%6))
      const x=u+cos*along-sin*side,z=v+sin*along+cos*side
      const dx=Math.abs(x-cx),dz=Math.abs(z-cz)
      if(Math.max(dx,.5*dx+.5*root*dz)>.72||blocked(x,z,.1))break
      let bottom=depth(x,z)
      for(const [a,b] of [[.115,0],[-.115,0],[0,.115],[0,-.115]]){
        bottom=Math.min(bottom,depth(x+a,z+b))
      }
      if(bottom<.083)break
      // Ease up before the tallest branch, then dip into open channels.
      let y=Math.max(-.092,-bottom+.045)
      for(const c of colonies){
        const gap=Math.hypot(x-c.x,z-c.z)-c.radius
        y=Math.max(y,c.rise+c.height-c.bed+.019-Math.max(0,gap-.14)*.55)
      }
      if(i)length+=Math.hypot(x-route[i-1].x,z-route[i-1].z)
      route.push({x,z,y,run:length})
    }
    if(route.length===37)return {p:[u,v],y:-.05,reach:major+.23,route,length,
      speed:.135+.071*roll(12),palette:colors[Math.floor(roll(13)*colors.length)]}
  }
}

// Arc length keeps individuals moving at the same pace through tight turns.
export function fishPose(s,t,i){
  const row=Math.ceil(i/2),phase=t*1.6+s.seed*12+i*2.3
  const distance=(s.length*(1+s.seed)+t*s.speed-row*.089+(i%2)*.026+.011*Math.sin(phase))%s.length
  const route=s.route
  let j=1
  while(j<36&&route[j].run<distance)j++
  const a=route[j-1],b=route[j],f=(distance-a.run)/(b.run-a.run)
  const prev=route[(j+34)%36],next=route[(j+1)%36]
  const dx=mix(b.x-prev.x,next.x-a.x,f),dz=mix(b.z-prev.z,next.z-a.z,f)
  const heading=Math.atan2(dz,dx)
  const lane=(i?(i%2?1:-1)*(.023+.009*row):0)+.009*Math.sin(phase)
  const x=mix(a.x,b.x,f)-lane*Math.sin(heading),z=mix(a.z,b.z,f)+lane*Math.cos(heading)
  const y=mix(a.y,b.y,f)+.004*Math.cos(phase)
  return {x,y,z,heading}
}

export function swim(g,s,t,count){
  const [body,stripe,fin]=s.palette
  for(let i=0;i<count;i++){
    const {x,y,z,heading}=fishPose(s,t,i)
    const beat=Math.sin(t*(11+i*.43)+i*2.7+s.seed*8)
    const f=g.frame([x,z],y,heading+.073*beat,.99+.14*Math.cos(i*3+s.seed))
    const nose=f(.037,0,0),joint=f(-.018,0,beat*.003)
    const top=f(.01,.011,0),belly=f(.01,-.009,0)
    for(const d of [-1,1]){
      const flank=f(.009,0,d*.009),back=f(-.005,0,d*.008)
      g.tri(nose,top,flank,body)
      g.tri(nose,flank,belly,body,1,.66)
      g.tri(top,flank,back,stripe)
      g.tri(top,back,joint,body,1,.91)
      g.tri(belly,flank,back,stripe,1,.7)
      g.tri(belly,back,joint,body,1,.64)
      g.tri(joint,f(-.039,d*.012,beat*.012+d*.008),f(-.032,0,beat*.009),fin)
    }
  }
}
