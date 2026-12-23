import {gem} from './atmosphere-mesh.js'
import {track} from './whale-sites.js'
import {drawWhale,whaleScale} from './optional-whale.js'
import {ease} from './climate.js'
import {mix} from './world.js'

const ice=0xe4fbff,foam=0x9be7ec
// Two breaths and a more infrequent breach. Integrate the extra distance of
// each launch so the animal never jumps back to its old place in the loop.
function motion(s,t){
  const clock=t+s.seed*s.period*3
  const event=Math.round(clock/s.period),age=clock-event*s.period
  const leap=event%3===2
  const boost=Math.floor(event/3)+(leap?ease((age+2)/4):0)
  const distance=s.length*s.seed+t*s.speed+boost*.66
  return {...track(s,distance),leap,age}
}

export function whalePose(s,t){
  const m=motion(s,t),{age:a,leap}=m
  const beat=t*2.56+s.seed*15
  const swim=-.209+.042*Math.sin(t*.69+s.seed*12)+.008*Math.sin(beat)
  const lift=ease(1-Math.abs(a)/(leap?2.1:3.5))
  let y=mix(swim,-.026,lift),pitch=-.19*Math.sin(a*.86)*lift,roll=.083*Math.sin(beat*.5)
  if(leap){
    // Rise through the surface and follow a ballistic arc. Ease the
    // pitch back toward level as the tail clears the water on reentry.
    const flight=ease((1.46-Math.abs(a))/.81)
    y=mix(swim,Math.max(-.16,.397-.508*a*a),flight)
    pitch=(.13-.76*a)*flight
    roll+=1.13*ease((a+1)/1.55)*ease((1.65-a)/1.04)
    // Keep the descending flipper and the trailing flukes above the
    // shallowest bed on the approved route, even mid-stroke.
    const bank=Math.abs(Math.sin(roll))
    y=Math.max(y,.56*Math.sin(pitch)+.21*bank-.298,.324*bank-.288)
  }
  return {...m,beat,y,pitch,roll}
}

function wake(g,p,age,scale){
  if(age<0||age>2.8)return
  const f=g.frame([p.x,p.z],.014,p.yaw,scale*whaleScale)
  const radius=.14+.42*Math.sqrt(age),alpha=.76*(1-age/2.8)
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,b=a+.205+.065*Math.sin(i*7)
    const r=radius+.030*Math.sin(i*13+age*4)+.016*Math.sin(i*5)
    const dot=(angle,d)=>f(1.18*Math.cos(angle)*d,0,Math.sin(angle)*d)
    g.quad(dot(a,r),dot(b,r),dot(b,r+.012),dot(a,r+.049*alpha),i%3?ice:foam,alpha)
  }
}

function blow(g,hole,age){
  if(age<0||age>1.64)return
  const f=g.frame([hole[0],hole[2]],hole[1],0,whaleScale)
  for(let i=0;i<21;i++){
    const a=i*2.4,u=(age-i*.025)/1.14
    if(u<=0||u>=1)continue
    const spread=(.11+.09*Math.sin(i*4))*u*u+.048*u
    const r=.012+.017*u
    const y=(.36+.102*Math.cos(i*7))*(2*u-u*u)-.14*u**4
    gem(g,f,Math.cos(a)*spread-.095*u*u,y,Math.sin(a)*spread,r,r*1.82,r,
      i%3?ice:foam,(1-u*u)*.89)
  }
}

function splash(g,p,age){
  const f=g.frame([p.x,p.z],.012,p.yaw,whaleScale)
  for(let i=0;i<31;i++){
    const a=i*2.4,life=.67+.31*Math.cos(i*5.7),u=(age-.19*(i%7)/7)/life
    if(u<=0||u>=1)continue
    const d=.11+.52*u*life,r=.008+.024*(1-u)
    const h=1.52*life*life*u*(1-u)
    gem(g,f,Math.cos(a)*d,h,Math.sin(a)*d,r,r*1.61,r,i%2?ice:foam,1-u*u)
  }
}

export function whale(g,s,t){
  if(!drawWhale)return
  const pose=whalePose(s,t),hole=drawWhale(g,pose)
  const age=pose.age-(pose.leap?.71:-.46)
  if(age<0||age>2.8)return
  const contact=motion(s,t-age)
  wake(g,contact,age,pose.leap?1:.65)
  if(pose.leap)splash(g,contact,age)
  else blow(g,hole,age)
}
