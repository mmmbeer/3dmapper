import {center,clamp,localSeed,noise,rand,root} from './world.js'
import {anchors,segmentAt,patchStrength} from './segments.js'
import {variation,variedSeed} from './feature-variants.js'

// The same deterministic patch controls both the floor and its attached scenery.
export function bedPatches(w,visit){
  for(const [k,f] of Object.entries(w.features??{})){
    if(!f.bed)continue
    const [q,r]=k.split(',').map(Number),[cx,cz]=center(q,r)
    for(const name of Object.keys(f.bed).sort()){
      const v=f.bed[name]
      // Cut holes in the original shape when erasing from a whole hex.
      const slots=v.slice(1),wholeLevel=slots.find(Boolean)
      const mask=slots.reduce((m,n,i)=>n?m|(1<<i):m,0)
      const common=v[0]&&slots.every(n=>!n||n===wholeLevel)&&!f.variations?.['bed.'+name]?.slice(1).some(Boolean)
      for(let j=0;j<(common?1:7);j++){
        const level=common?wholeLevel:v[j+1]
        if(!level)continue
        const [u,b]=anchors[j],size=common?.87:.346
        const salt=[...name].reduce((a,c)=>Math.imul(a,31)+c.charCodeAt(0)|0,0)
        const seed=variedSeed(localSeed(w,k)+salt+j*173,variation(f,'bed.'+name,common?undefined:j))
        const roll=i=>rand(q,r,seed+i)
        const x=cx+u+(roll(1)-.5)*size*.29,z=cz+b+(roll(2)-.5)*size*.29
        visit({name,level,seed,roll,x,z,cx,cz,size,mask:common?mask:1<<j,segment:common?undefined:j,k})
      }
    }
  }
}

function relief(name,u,v,t,level,wobble){
  const fall=(1-t*t)**2,levelScale=.45+.28*level
  switch(name){
    case 'hill':return .41*fall
    case 'mountain':{
      const h=[0,.79,.49,.68,.85,.97][level]
      const spur=Math.abs(v+.12*Math.sin(6*u))
      return h*fall*(1-.62*t+.27*Math.max(0,.8-spur*5))
    }
    case 'ridge':return levelScale*.71*fall*Math.exp(-22*(v+.18*Math.sin(u*5)+wobble)**2)
    case 'ravine':return -.23*levelScale*fall*Math.exp(-18*(v+.2*Math.sin(4*u)+wobble)**2)
    case 'mesa':return .59*levelScale*clamp((.82-t)*5)
    case 'crater':return levelScale*(.42*Math.exp(-65*(t-.60)**2)-.23*clamp((.56-t)*3))
    case 'drifts':return .34*levelScale*fall*(.58+.42*Math.cos(11*v+2*Math.sin(u*3)+3*wobble))
    default:return 0
  }
}

// Positive relief consumes a fraction of the local water column. Depressions
// use absolute depth so shallow craters can still collect dark blue water.
export function sculptBed(w,n,drop,sand){
  const step=64/n
  bedPatches(w,p=>{
    const {name,level,x,z,cx,cz,size,roll,seed}=p
    if(['kelp','reeds','columns','boulders'].includes(name))return
    const a=roll(3)*Math.PI*2,c=Math.cos(a),s=Math.sin(a)
    const i0=Math.round((x+32)/step),j0=Math.round((z+32)/step),reach=Math.ceil(size*1.3/step)
    for(let j=j0-reach;j<=j0+reach;j++)for(let i=i0-reach;i<=i0+reach;i++){
      const k=j*(n+1)+i,d=drop[k]
      if(!(d>.055))continue
      const px=i*step-32,pz=j*step-32,dx=px-cx,dz=pz-cz
      const rim=root/2-Math.max(Math.abs(dx),.5*(Math.abs(dx)+root*Math.abs(dz)))
      if(rim<=0)continue
      const part=p.mask===127?0:segmentAt(dx,dz)
      if(!(p.mask&(1<<part)))continue
      const u=((px-x)*c+(pz-z)*s)/size,v=((pz-z)*c-(px-x)*s)/size
      const warp=.19*(noise(px*4,pz*4,seed)-.5)
      const t=Math.hypot(u,v*1.08)*(1+warp)
      if(t>=1)continue
      const fade=p.mask===127?clamp(rim/.16):patchStrength(p.mask,part,dx,dz)
      const h=relief(name,u,v,t,level,warp)*fade*clamp((d-.055)/.09)
      drop[k]=clamp(d-(h>0?h*(d-.055):h),.055,.965)
      // Deposit more sand on the crests. Taper it with the actual relief
      // instead of drawing the circular extent of the brush.
      if(name==='drifts')sand[k]=Math.max(sand[k],Math.sqrt(Math.max(0,h)*fade/.44)*(1-t*t))
    }
  })
}
