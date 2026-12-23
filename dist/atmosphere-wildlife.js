import {gem} from './atmosphere-mesh.js'
import {flight} from './bird-flight.js'

function insects(g,s,t,count){
  for(let i=0;i<count;i++){
    const a=t*.54+s.seed*9+i*2.4,r=.14+.11*Math.sin(i*7+t*.39)
    const f=g.frame([s.p[0]+Math.cos(a)*r,s.p[1]+Math.sin(a*1.6)*r],s.y+.21+.064*Math.sin(a*3+i),a)
    if(s.kind==='butterfly'){
      const flap=.85+.68*Math.cos(t*16+i)
      for(const d of [-1,1]){
        const wing=f(.027,.052*Math.sin(flap),d*.054*Math.cos(flap))
        g.tri(f(.026,0,0),wing,f(-.02,0,0),i%2?0xffd544:0x62d8ff)
        g.tri(f(-.02,0,0),wing,f(-.035,.029,d*.027),0xdf7126)
      }
    }else{
      const wisp=s.kind==='wisps',color=wisp?0x78fff3:0xffee59
      const pulse=.5+.5*Math.sin(4*a+i),size=(wisp?.028:.014)*(.36+pulse)
      gem(g,f,0,0,0,size*2,size*2,size*2,color,.15*pulse)
      gem(g,f,0,0,0,size,size,size,color,pulse)
    }
  }
}

function drift(g,s,t,wind,count){
  if(!wind)return
  const f=g.frame(s.p,s.y,.45),leaves=s.kind==='leaves',snow=s.kind==='snow'
  for(let i=0;i<count*2;i++){
    const u=(t*.23*wind+i*.618+s.seed)%1,r=i*3.7+t*2
    const x=u-.5,z=.26*Math.sin(i*21)+.05*Math.sin(r)
    const y=.065+(leaves?.42*(1-u):.09+.055*Math.sin(r))
    const alpha=Math.sin(u*Math.PI)
    if(leaves){
      const b=Math.cos(r)*.032
      g.quad(f(x-.04,y,z),f(x,y+.015,z+b),f(x+.04,y,z),f(x,y-.015,z-b),i%2?0xe4b740:0x8ca839,alpha)
    }else{
      const span=snow?.055:.21
      g.tri(f(x-span,y,z),f(x,y+.012,z+.018),f(x+.085,y-.004,z),snow?0xffffff:0xffe8aa,alpha*.72)
    }
  }
}
export function wildlife(g,s,t,wind,count){
  switch(s.kind){
    case 'birds':case 'flock':return flight(g,s,t)
    case 'leaves':case 'snow':case 'sand':return drift(g,s,t,wind,count)
    case 'butterfly':case 'fireflies':case 'wisps':return insects(g,s,t,count)
  }
}
