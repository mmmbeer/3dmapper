import {center,localSeed,rand} from './world.js'
import {landscapeScale} from './scale.js'
import {variation,variedSeed} from './feature-variants.js'

export const bergKinds=['Mixed','Tabular','Pinnacle','Dome','Floe']
export const bergCounts=[1,3,8]
export const defaultBerg={kind:0,count:3}
export function validBerg(value){
  return !!value&&Object.keys(value).length===2&&Number.isInteger(value.kind)&&
    !!bergKinds[value.kind]&&bergCounts.includes(value.count)
}

// Sample only the painted cell. A clearance ring keeps both the waterline
// and the overhang off nearby shores, generated islets and harbor berths.
export function icebergs(w,height,ports=[]){
  const result=[],scale=Math.min(1.16,Math.max(.56,landscapeScale(w).size))
  for(const [k,f] of Object.entries(w.features??{})){
    if(!f.icebergs)continue
    const {kind,count}=f.icebergs,[q,r]=k.split(',').map(Number),[cx,cz]=center(q,r)
    const seed=variedSeed(localSeed(w,k),variation(f,'icebergs'))
    const roll=(i,j)=>rand(q*43+i,r*271+j,seed+7718)
    const group=[]
    for(let i=0;i<count;i++){
      const shape=kind||1+(Math.floor(4*roll(0,3))+i)%4
      const radius=(count===1?.39:count===3?.245:.15)*scale*(i?.61+.4*roll(i,0):1)
      for(let j=0;j<48;j++){
        const a=roll(i,10+2*j)*Math.PI*2
        const size=radius*(j<24?1:.7)
        const d=(.83-size)*Math.sqrt(roll(i,11+2*j))*(i||j>4?1:.54)
        const x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d
        if(group.some(b=>Math.hypot(x-b.x,z-b.z)<size+b.size+.035))continue
        if(ports.some(p=>[p.boat,p.base].some(t=>t&&Math.hypot(x-t[0],z-t[1])<size+.24)))continue
        if(height(x,z)>.001)continue
        let clear=true
        for(let t=0;t<8;t++){
          const angle=t*Math.PI/4
          if(height(x+(size+.035)*Math.cos(angle),z+(size+.035)*Math.sin(angle))>.001){clear=false;break}
        }
        if(!clear)continue
        const h=Math.max(.062,size*[0,.73,1.65,1.02,.27][shape]*(.8+roll(i,2)*.36))
        const berg={x,z,size,h,shape,angle:roll(i,4)*6.28,width:.64+.28*roll(i,5),s:Math.floor(roll(i,6)*1e6)}
        result.push(berg)
        group.push(berg)
        break
      }
    }
  }
  return result
}
