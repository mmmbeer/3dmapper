import {gem,post} from './atmosphere-mesh.js'
import {mix,clamp} from './world.js'
import {bearing} from './landmarks.js'

const tau=Math.PI*2
function lighthouse(g,f,model){
  if(model){
    // The existing landscape pack includes the round Knights tower and parapet.
    const {position,color}=model.attributes,index=model.index
    const at=i=>f(position.getX(i)*.16,position.getY(i)*.39-.067,position.getZ(i)*.16)
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
      g.tri(at(a),at(b),at(c),0xf5e7ce,1,.46+color.getY(a)*.87)
    }
  }else post(g,f,0,-.07,0,.092,.063,.39,0xeee2c6)
  post(g,f,0,.16,0,.081,.077,.05,0xb33b2c)
  post(g,f,0,.308,0,.097,.097,.025,0x443738)
  post(g,f,0,.333,0,.054,.054,.084,0xffda65)
  for(const side of [-1,1])for(const end of [-1,1])post(g,f,side*.039,.333,end*.039,.006,.006,.084,0x453a39,4)
  post(g,f,0,.417,0,.092,0,.072,0xb73d29)
}
function mill(g,f){
  const box=(y,r,h,color)=>post(g,(x,v,z)=>f((x-z)*.76,v,(x+z)*.6),0,y,0,r,r,h,color,4)
  box(-.057,.128,.19,0xeac590)
  box(.116,.143,.024,0x63372a)
  for(const s of [-1,1]){
    g.quad(f(-.115,.14,s*.09),f(.115,.14,s*.09),f(.115,.211,0),f(-.115,.211,0),0xb34529,1,s<0?.72:1)
    g.tri(f(s*.102,.14,-.09),f(s*.102,.14,.09),f(s*.102,.211,0),0xe2a470)
    for(const u of [-.058,.058])g.quad(f(u-.017,.052,s*.079),f(u+.017,.052,s*.079),f(u+.017,.094,s*.079),f(u-.017,.094,s*.079),0x443331)
  }
}
export function structure(g,s,models){
  const f=g.frame(s.p,s.y,s.angle)
  if(s.kind==='beacon')lighthouse(g,f,models?.round)
  else if(s.kind==='watermill')mill(g,f)
}
function wheel(g,s,t){
  const f=g.frame(s.wheel,s.level+.061,s.angle)
  const rim=(a,r,w)=>f(r*Math.cos(a),r*Math.sin(a),w)
  for(let i=0;i<12;i++){
    const a=i*tau/12+t*s.speed,b=a+tau/12
    for(const z of [-.031,.031]){
      g.quad(rim(a,.069,z),rim(a,.083,z),rim(b,.083,z),rim(b,.069,z),0x603823)
      if(i%2===0)g.tri(f(0,0,z),rim(a-.10,.074,z),rim(a+.1,.074,z),0x65391f)
    }
    g.quad(rim(a,.068,-.034),rim(a,.089,-.034),rim(a,.089,.034),rim(a,.068,.034),i%2?0xca8547:0x965431)
  }
  gem(g,f,0,0,0,.018,.018,.097,0x47291e)
}
function sail(g,s,time){
  const big=s.kind==='merchant',t=time*(big?.145:.099)/s.length+s.seed*2
  const u=t%2,run=clamp(1-Math.abs(u-1),.001,.999)*s.length
  const i=s.route.findIndex(v=>v.run>=run),a=s.route[i-1],b=s.route[i]
  const k=(run-a.run)/(b.run-a.run)
  const p=[mix(a.p[0],b.p[0],k),mix(a.p[1],b.p[1],k)]
  const turn=clamp((u-.96)/.08)+clamp((u-1.96)/.08)+clamp((u+.04)/.08)-1
  const f=g.frame(p,.022+.007*Math.sin(time*2+s.seed*12),bearing(a.p,b.p)+turn*Math.PI,big?.30:.19)
  for(const side of [-1,1]){
    const h=(x,z)=>f(x,.01,z*side)
    g.tri(h(-.38,.13),h(-.91,.22),h(-.53,.09),0xdaf7f7,.42)
    g.quad(h(-.41,.15),h(.23,.19),h(.5,0),h(-.42,0),0x75422a)
    g.quad(f(-.4,.13,side*.17),f(.23,.14,side*.2),h(.23,.19),h(-.41,.15),0x482921)
    g.tri(f(.23,.14,side*.2),f(.52,.19,0),h(.23,.19),0x6b3923)
  }
  gem(g,f,0,.126,0,.52,.03,.22,0xe1a763)
  post(g,f,0,.13,0,.018,.012,.82,0x503429,4)
  const roll=.105+.04*Math.sin(time*1.5)
  for(const side of [-1,1]){
    const size=side===1?.38:.45,cloth=side===1&&big?0xb8342c:0xfff1c7
    const toe=f(side*size,.29,0),peak=f(0,side===1?.76:.91,0),belly=f(side*.16,.45,roll)
    g.tri(f(0,.24,0),toe,belly,cloth)
    g.tri(belly,toe,peak,cloth,1,.81)
    g.tri(peak,belly,f(0,.24,0),cloth,1,1.1)
  }
}
export function villageMotion(g,s,time,wind){
  const t=time+s.seed*14
  if(s.kind==='watermill')return wheel(g,s,t)
  if(s.route)return sail(g,s,time)
  if(s.kind==='beacon'){
    const f=g.frame(s.p,s.y,t*.56)
    for(const side of [-1,1]){
      g.tri(f(.025,.38,0),f(1.55,.07,side*.26),f(1.55,.24,0),0xfff6bf,.125)
      g.tri(f(.025,.38,0),f(1.55,.07,side*.26),f(1.55,.03,0),0xffdf71,.095)
    }
    gem(g,f,0,.378,0,.076,.054,.076,0xfffac4,.65)
  }else if(s.kind==='smoke'){
    const f=g.frame(s.p,s.y,.45,s.size)
    for(let i=0;i<5;i++){
      const k=(t*.23+i/5)%1,r=.064+.17*k
      gem(g,f,k*k*wind*.95+.055*Math.sin(t+6*k),.06+1.95*k,.04*Math.cos(t*2+i),r,r*1.47,r,0xfff6e6,.31*(1-k))
    }
  }else if(s.kind==='flag'){
    const f=g.frame(s.p,s.y,.45,s.unit)
    post(g,f,0,-.026,0,.005,.004,.19,0x523024,4)
    const edge=(i,v)=>{
      const u=i/5
      return f(u*.17,.156-v*(1-u*.72)-u*(wind?.014:.058),Math.sin(t*4*wind-u*6)*.019*u*wind)
    }
    for(let i=0;i<5;i++)g.quad(edge(i,0),edge(i+1,0),edge(i+1,.074),edge(i,.074),i===0?0xffc457:s.castle?0xb8202b:0x26578a)
  }
}
