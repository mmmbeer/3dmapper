import {unsuitable} from './feature-sites.js'
import {variedSeed,variation} from './feature-variants.js'
import {landscapeScale} from './scale.js'
import {anchors,full,segmentAt,localSegment} from './segments.js'
import {wooded} from './layers.js'
import {dryGround,ease} from './climate.js'
import {center,noise,rand,localSeed,hex,key} from './world.js'

// The brush contributes to a continuous forest. Bins bound the search for
// nearby paint and give each potential trunk a single owner across strokes.
const span=7*.151
// Unit radius plus maximum displacement and half the fade width.
const reachFactor=1+(.58+.35+.17+.54)/2
const binKey=(i,j)=>i*128+j
export function forestField(w){
  const steps=Math.round(7/landscapeScale(w).spacing),spacing=span/steps
  const bins=new Map(),shifts=new Map()
  function add(x,z,radius,seed,gaps=0){
    const reach=radius*reachFactor,source={x,z,radius,seed,gaps}
    for(let i=Math.floor((x-reach)/span);i<=Math.floor((x+reach)/span);i++)
    for(let j=Math.floor((z-reach)/span);j<=Math.floor((z+reach)/span);j++){
      const k=binKey(i,j)
      if(!bins.has(k))bins.set(k,{i,j,sources:[]})
      bins.get(k).sources.push(source)
    }
  }
  for(const k of Object.keys(w.cells).sort()){
    const f=w.features?.[k]
    if(f?.groves?unsuitable(w.cells[k],'forest'):!wooded(w,k))continue
    if(dryGround(w.cells[k])&&f?.relief!==3&&!f?.peaks)continue
    const [x,z]=center(...k.split(',').map(Number)),seed=localSeed(w,k)
    if(f?.variations?.forest)shifts.set(k,f)
    if(!f?.groves||f.groves===full)add(x,z,.975,seed,f?.gaps)
    else for(let i=0;i<7;i++)if(f.groves&(1<<i)){
      const [u,v]=anchors[i]
      add(x+u,z+v,.364,seed)
    }
  }

  // Broad lobes and finer gaps follow world coordinates. Nearby strokes
  // reinforce one another before the falloff, filling their shared edge.
  function density(x,z,bin=bins.get(binKey(Math.floor(x/span),Math.floor(z/span)))){
    if(!bin)return 0
    let total=0,support=0,bridge=0
    for(const p of bin.sources){
      const dx=x-p.x,dz=z-p.z,d=(dx*dx+dz*dz)/(p.radius*p.radius)
      if(d>=reachFactor**2)continue
      // An erased sector also withdraws this brush's contribution beyond
      // its face. Other brushes can still grow there independently.
      if(p.gaps&&(p.gaps&(1<<segmentAt(dx,dz))))continue
      if(d<.32**2)return 1
      const f=p.radius<.5?2.4:1
      const broad=noise((x*.98+z*.49)*f,(z*.98-x*.49)*f,p.seed+523)-.5
      const fine=noise((x*2.4-z*1.2)*f,(z*2.4+x*1.2)*f,p.seed+524)-.5
      const fringe=noise(x*5.1*f,z*5.1*f,p.seed+525)-.5
      const edge=1+.58*broad+.35*fine+.17*fringe
      const distance=Math.sqrt(d)
      total+=ease(.5+(edge-distance)/.54)
      // Two nearby cores shelter their shared edge, including when a
      // small painted segment faces a whole forest. Keep exposed edges wild.
      const nearby=ease((1.27-distance)/.58)
      bridge=Math.max(bridge,Math.min(nearby,support))
      support=Math.max(support,nearby)
      if(total>=1)return 1
    }
    return total+(1-total)*bridge
  }

  // Jitter in map space. Changing a neighbor changes the survival chance
  // of a tree, never the positions or random streams of other candidates.
  function visit(plant,visitBin){
    for(const [id,bin] of bins){
      if(visitBin)visitBin(id,(bin.i+.5)*span,(bin.j+.5)*span,()=>scatter(bin))
      else scatter(bin)
    }
    function scatter(bin){
      for(let a=0;a<steps;a++)for(let b=0;b<steps;b++){
        const i=bin.i*steps+a,j=bin.j*steps+b
        let x=(i+.11+.78*rand(i,j,w.seed+526))*spacing
        let z=(j+.11+.78*rand(i,j,w.seed+527))*spacing
        if(shifts.size){
          const k=key(...hex(x,z)),f=shifts.get(k)
          if(f){
            const sector=localSegment(k,x,z),n=variation(f,'forest',sector)
            if(n){
              const s=variedSeed(w.seed,n)
              const u=(i+.11+.78*rand(i,j,s+526))*spacing,v=(j+.11+.78*rand(i,j,s+527))*spacing
              if(key(...hex(u,v))===k&&localSegment(k,u,v)===sector){x=u;z=v}
            }
          }
        }
        const cover=density(x,z,bin)
        if(cover<=0||Math.abs(x)>=31.5||Math.abs(z)>=31.5)continue
        plant(x,z,cover,i,j)
      }
    }
  }
  return {density,visit}
}
