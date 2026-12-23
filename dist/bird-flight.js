import {birds as models} from './optional-birds.js'
import {gem} from './atmosphere-mesh.js'
import {waddle} from './penguins.js'
import {clamp} from './world.js'

const tau=2*Math.PI
// Half span, shoulder, beats per second, maximum stroke in radians.
const flying={
  eagle:[.122,.10,.81,.25],bird:[.081,.18,1.67,.39],
  gull:[.092,.19,1.12,.32],seagull:[.088,.19,1.28,.35],
  parrot:[.085,.10,1.94,.46]
}
// Height, shoulder height, shoulder width, maximum folded wing stretch.
const resting={
  penguin:[.112,.66,.14,.31],restEagle:[.107,.64,.11,.13],
  restGull:[.084,.54,.10,.15],restParrot:[.091,.65,.13,.16]
}

// Consume each pose immediately, before another model reuses the point pool.
const posed=[]
// The motion layer shares terrain depth without writing to it. For upright
// birds, sort the facets back to front once for each new camera direction.
const orders=new WeakMap(),depth=new Float64Array(256)
function perchOrder(model,site,cam,heading){
  if(!cam)return
  const {faces,points}=model,m=cam.matrixWorld.elements
  const x=m[8],y=m[9],z=m[10],cached=orders.get(site)
  if(cached?.x===x&&cached.y===y&&cached.z===z&&Math.abs(cached.heading-heading)<.12)return cached.order
  const order=cached?.order??[]
  orders.set(site,{x,y,z,heading,order})
  for(let i=0;i<points.length/3;i++){
    const v=posed[i]
    depth[i]=x*v[0]+y*v[1]+z*v[2]
  }
  order.length=faces.length/5
  for(let j=0;j<order.length;j++)order[j]=5*j
  const center=i=>depth[faces[i]]+depth[faces[i+1]]+depth[faces[i+2]]
  return order.sort((a,b)=>center(a)-center(b))
}

function paint(g,{faces,colors},alpha,indices){
  for(let j=0;j<faces.length;j+=5){
    const i=indices?indices[j/5]:j
    g.tri(posed[faces[i]],posed[faces[i+1]],posed[faces[i+2]],colors[faces[i+3]],alpha,faces[i+4]/100)
  }
}

function airborne(g,species,p,y,heading,time,phase,bank,alpha=1){
  const model=models[species]
  const [size,hinge,rate,angle]=flying[species]
  const f=g.frame(p,y,heading,size)
  const beat=time*rate*tau+phase
  if(!model){
    const color=species==='parrot'?0x218562:species.endsWith('gull')?0xfffbec:0x382825
    const flap=.14+angle*Math.sin(beat)
    for(const side of [-1,1]){
      const shoulder=f(.12,.15+flap*.39,side*.48)
      g.tri(f(.25,0,0),f(-.34,0,0),shoulder,color,alpha)
      g.tri(f(-.34,0,0),shoulder,f(-.36,flap+side*bank,side),color,alpha)
    }
    return g.tri(f(.39,.06,0),f(-.56,0,-.14),f(-.56,0,.14),color,alpha)
  }
  const {points}=model
  const power=species==='parrot'?.9:.12+.88*Math.max(0,Math.sin(time*.81+phase))**2
  const rotation=angle*Math.sin(beat)*power
  const tip=rotation-.52*angle*Math.cos(beat)*power
  const s=Math.sin(rotation),c=Math.cos(rotation),sf=Math.sin(tip),cf=Math.cos(tip)
  const roll=Math.sin(bank),level=Math.cos(bank)
  for(let i=0;i<points.length;i+=3){
    const x=points[i]/256,h=points[i+1]/256,z=points[i+2]/256
    const span=Math.max(0,Math.abs(z)-hinge)
    const inner=Math.min(span,.55-hinge),outer=span-inner
    const side=z+Math.sign(z)*(inner*(c-1)+outer*(cf-1))
    const up=h+inner*s+outer*sf
    posed[i/3]=f(x,up*level-side*roll,side*level+up*roll)
  }
  paint(g,model,alpha)
}

function perch(g,site,t){
  const {species,p,y,seed}=site
  const model=models[species]
  const [size,shoulder,width,angle]=resting[species]
  const phase=seed*tau
  const walk=species==='penguin'&&site.route?waddle(site,t):null
  const heading=walk?.heading??phase,rock=walk?.rock??0
  const f=g.frame(walk?.p??p,(walk?.y??y)-.003,heading,size)
  // Two short stretches separated by long pauses. Keep the feet planted.
  const pulse=Math.max(0,Math.cos(t*.68+phase))**6
  const swing=angle*pulse*(.55+.45*Math.sin(t*6+phase))
  const sway=.024*Math.sin(t*1.6+phase)
  if(!model){
    const color=species==='restParrot'?0x218562:species==='restGull'?0xfffbec:0x382825
    gem(g,f,0,.39,.035*rock,.26,.39,.24,color)
    gem(g,f,.14+sway,.8,.073*rock,.19,.2,.18,color)
    return gem(g,f,.36+sway,.78,.073*rock,.14,.06,.06,0xe4a238)
  }
  const {points}=model
  for(let i=0;i<points.length;i+=3){
    const x=points[i]/256,h=points[i+1]/256,z=points[i+2]/256
    const side=Math.sign(z),arm=Math.max(0,shoulder-h)
    const wing=clamp((Math.abs(z)-width)*19)*clamp((h-.13)*9)*clamp(arm*8)
    const shift=arm*wing*swing
    // Shift weight over the planted foot and lift the opposite foot.
    const foot=walk?clamp(1-h*8)*clamp((x+.12)*16):0
    const lift=.05*foot*Math.max(0,-side*rock)
    const step=.064*foot*side*(walk?.stride??0)
    posed[i/3]=f(x+sway*h*h+step,h+shift*swing*.5+lift+.016*h*rock*rock,z+side*shift+.091*h*rock)
  }
  paint(g,model,1,perchOrder(model,site,g.camera,heading))
}

export function flight(g,s,t){
  const [x,z]=s.p,phase=s.seed*tau
  if(s.kind==='flock'){
    const age=t-s.start
    for(let i=0;i<2;i++){
      const u=(age-i*.12)/2.8
      if(!(u>0&&u<1))continue
      const a=phase+i*2.4,k=u*(1.24+.083*i)
      airborne(g,'parrot',[x+Math.cos(a)*k,z+Math.sin(a)*k],s.y+.96*Math.sqrt(u),
        a,age,phase+i*1.8,.09*Math.sin(5*u+i),clamp((1-u)*4))
    }
    return
  }
  if(s.members){
    for(const member of s.members)perch(g,member,t)
    return
  }
  if(resting[s.species])return perch(g,s,t)
  // Adjacent birds take different paths within the surveyed clearance.
  const direction=s.seed<.5?-1:1
  const rate=.24+.15*((s.seed*7)%1),radius=.28+.1*((s.seed*13)%1)
  const a=direction*t*rate+phase
  airborne(g,s.species,[x+Math.cos(a)*radius,z+Math.sin(a)*radius],s.y+Math.sin(a*2)*.084,
    a+direction*Math.PI/2,t,phase,direction*(.21+.09*Math.cos(a*2)))
}
