import {clamp,rand} from './world.js'

const snowColors=[0xffffff,0xeafaff,0xffffff,0x94b4ce]
const sandColors=[0xffedbd,0xad6c34,0xffda8c,0xfff1cf]

// One short pass per window. Hash the phase separately because the survey
// sorts by seed. Neighbors picked near the start of that list need independent
// weather. Local time also keeps motion continuous after hours in the editor.
export function gust(g,site,t,options,count){
  if(!options.weather||!options.activity||options.wind===1)return
  const snow=site.kind==='snow',seed=Math.floor(site.seed*4294967296)
  const time=t+20*rand(seed,0,71),pass=Math.floor(time/20)
  const age=time-20*pass-8*rand(seed,pass,72)
  const strength=options.wind===3?1:options.wind===2?.25:.38+.45*rand(seed,pass,73)
  const duration=8.2+2.5*rand(seed,pass,74)-1.6*strength
  const u=age/duration
  if(u<=0||u>=1)return

  const angle=.45+(rand(seed,pass,75)-.5)*.58
  const dx=Math.cos(angle),dz=Math.sin(angle)
  const spread=.16+.14*rand(seed,pass,76)
  const intensity=(.67+.33*rand(seed,pass,77))*(.8+.2*strength)
  const colors=snow?snowColors:sandColors
  const minRadius=Math.min(.045,1.45/(site.pixels??120))
  const particles=8+5*count
  for(let i=0;i<particles;i++){
    // Stagger the leading and trailing grains without wrapping any particle
    // back to the start. Each one lifts and settles on a single smooth arc.
    const k=seed+i*7919
    const start=.23*rand(k,pass,1),end=1-.22*rand(k,pass,2)
    const life=(u-start)/(end-start)
    if(life<=0||life>=1)continue
    const arc=Math.sin(Math.PI*life),phase=6.283*rand(k,pass,3)
    const along=(u-.5)*(1.03+.26*strength)+(rand(k,pass,4)-.5)*.44
    const across=(rand(k,pass,5)*2-1)*spread+arc*(snow?.059:.032)*Math.sin(phase+life*5)
    const x=site.p[0]+dx*along-dz*across,z=site.p[1]+dz*along+dx*across
    const ground=g.elevation?.(x,z)??site.y
    const lift=(snow?.215:.072)*(.25+.75*rand(k,pass,6))*(.72+.45*strength)
    const radius=Math.max(minRadius,snow?.012:.009)*(.8+.7*rand(k,pass,7))
    const y=ground+radius+.016+arc*lift*(1+.18*Math.sin(phase+life*7))
    const alpha=arc*arc*intensity*clamp(ground/.06)*(.45+.32*rand(k,pass,8))
    if(alpha>.002)g.speck(x,y,z,radius,colors[i%4],alpha,g.camera)
  }
}
