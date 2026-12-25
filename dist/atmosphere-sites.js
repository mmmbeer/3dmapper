import {dragonSites,marineSites} from './creature-sites.js'
import {hasCreatures} from './optional-creatures.js'
import {drawWhale} from './optional-whale.js'
import {whaleSites} from './whale-sites.js'
import {schoolRoute} from './reef-fish.js'
import {penguins} from './penguins.js'
import {treetops,groundBird,habitat} from './bird-sites.js'
import {iceId} from './biomes.js'
import {center,hex,key,rand,mix,inGrid} from './world.js'
import {unsuitable} from './feature-sites.js'
import {layers} from './layers.js'
import {anchors,woods} from './segments.js'
import {offset,distance,bearing,ring} from './landmarks.js'
import {symbolScale} from './scale.js'
import {modelName,footprints} from './models.js'
import {defaults} from './atmosphere-settings.js'

const tau=Math.PI*2
const salt=([x,z],seed)=>rand(Math.round(x*1000),Math.round(z*1000),seed+171)
const free=(p,list,r)=>!list.some(q=>distance(p,q.p)<r)
const blend=([x,z],[u,v],t)=>[mix(x,u,t),mix(z,v,t)]
function ice(w,p){
  const k=key(...hex(...p))
  return w.cells[k]===iceId||w.features?.[k]?.icebergs
}
const inBounds=p=>Math.max(Math.abs(p[0]),Math.abs(p[1]))<29.9
function airspace(p,r,h){
  let y=h(...p)
  for(const q of ring(p,r,12))y=Math.max(y,h(...q))
  return y
}

// Validate the whole swept route while idle. The frame loop only needs a
// distance on the stored path, even when there are thousands of shores.
export function seaLane(points,open,r=.15){
  let length=0
  const route=[{p:points[0],run:0}]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],n=Math.ceil(distance(a,b)/.095)
    if(!n)return
    const side=bearing(a,b)+Math.PI/2
    for(let j=0;j<=n;j++){
      const p=blend(a,b,j/n)
      if(!open(p)||!open(offset(p,side,r))||!open(offset(p,side,-r)))return
    }
    length+=distance(a,b)
    route.push({p:b,run:length})
  }
  return {route,length}
}

function* harbors(w,land,ctx,add){
  const {ocean,nearPath}=ctx,h=land.elevation,{ports=[],lots=[]}=land.plan
  const sea=ports.filter(d=>d.kind==='sea').slice(0,32)
  const open=p=>inBounds(p)&&inGrid(w,...hex(...p))&&h(...p)<.002&&!land.onRiver(...p)&&ocean(...p)&&
    !ice(w,p)&&!ports.some(d=>distance(d.boat,p)<.22)
  const terminals=[],towers=[]
  for(const {base,end,boat} of sea){
    yield
    const a=bearing(base,end)
    const start=offset(boat,a,.42)
    // Leave room for the moored hull, pier and harbor entrance.
    if(open(start)){
      terminals.push(start)
      for(const turn of [.45,-.45,0,1,-1]){
        const out=offset(start,a+turn,1.4)
        const track=seaLane([start,out],open,.105)
        if(track){add('fishing',start,0,{...track,reach:1.7});break}
      }
    }
    if(towers.length>=6||!free(base,towers,2.3))continue
    let best,score=-Infinity
    for(const d of [.55,.85,1.16,1.47])for(const p of ring(base,d,16,a)){
      const y=h(...p)
      if(!inBounds(p)||ice(w,p)||y<.052||nearPath(...p)||!free(p,towers,2.3))continue
      const coast=ring(p,.48,10).filter(open)
      if(coast.length<2||lots.some(l=>distance(l.p,p)<.25)||land.plan.walls.some(l=>distance(l.p,p)<.2))continue
      if(ring(p,.078,6).some(q=>nearPath(...q)||Math.abs(h(...q)-y)>.065))continue
      const s=coast.length+y*2-d*.3
      if(s>score){score=s;best={p,y}}
    }
    if(best)towers.push(add('beacon',best.p,best.y))
  }
  const used=new Set()
  for(const a of terminals){
    if(used.has(a))continue
    const others=terminals.filter(b=>!used.has(b)&&distance(a,b)>1.8).sort((u,v)=>distance(a,u)-distance(a,v))
    for(const b of others.slice(0,4)){
      yield
      const mid=blend(a,b,.5),side=bearing(a,b)+Math.PI/2
      let track
      for(const bend of [0,.24,-.24,.6,-.6]){
        const via=offset(mid,side,bend*distance(a,b))
        track=seaLane(bend?[a,via,b]:[a,b],open)
        if(track)break
      }
      if(!track)continue
      used.add(a);used.add(b)
      add('merchant',mid,0,{...track,reach:track.length*.65})
      break
    }
  }
}

function* mills(w,land,ctx,add){
  const h=land.elevation,{lots,ports=[],walls}=land.plan
  if(!w.villages.length&&!lots.length)return
  let count=0
  const placed=[]
  for(const {samples,delta} of land.channels){
    if(delta)continue
    for(let i=1;i<samples.length;i++){
      if(++count%8===0)yield
      const a=samples[i-1],b=samples[i],p=[a.x,a.z]
      if(a.width<.043||!free(p,placed,2.2)||!inBounds(p))continue
      const level=h(...p)
      if(level<.055||ctx.lake?.(...p)||!land.onRiver(...p))continue
      if(!w.villages.some(v=>distance(v,p)<2.6)&&!lots.some(l=>distance(l.p,p)<1.3))continue
      const span=Math.hypot(b.x-a.x,b.z-a.z)
      if(span<.001)continue
      let slope=(level-h(b.x,b.z))/span
      if(Math.abs(slope)>.4)continue
      const angle=Math.atan2(b.z-a.z,b.x-a.x)+(slope<0?Math.PI:0)
      for(const side of [1,-1]){
        const normal=angle+side*Math.PI/2
        const wheel=offset(p,normal,Math.max(0,a.width*.44-.018))
        const house=offset(wheel,normal,.139),y=h(...house)
        if(y<level-.01||y>level+.093||ctx.nearPath(...house)||ctx.lake?.(...house))continue
        if(ring(house,.083,8).some(q=>Math.abs(h(...q)-y)>.048||ctx.nearPath(...q)))continue
        if(ports.some(d=>distance(d.base,house)<.38)||!free(house,lots,.23)||!free(house,walls,.18))continue
        placed.push(add('watermill',house,y,{wheel,angle,level,speed:.58+Math.abs(slope)*4+Math.min(.64,a.width*3)}))
        if(placed.length>=8)return
        break
      }
    }
  }
}

function* villages(w,land,ctx,add){
  const h=land.elevation,plan=land.plan
  let n=0
  for(const l of [...plan.lots,...(plan.farms??[])]){
    if(++n%64===0)yield
    const {p,role,tint,size,high}=l
    if(!['house','inn','hut','hall','manor','barn'].includes(role))continue
    const [,roof,,sink]=footprints[modelName(role,tint)]
    add('smoke',p,(high??h(...p))+(roof-sink-.13)*size,{size})
  }
  for(const {p,q,stronghold,towerScale=1,gate,roof} of plan.walls){
    if(++n%64===0)yield
    if(q||!stronghold&&!gate)continue
    const unit=stronghold?symbolScale:1,castle=stronghold==='Castle',fort=stronghold==='Fort'
    const top=(castle?(gate?.247:.284):fort?.164:gate?.221:.20)*towerScale
    add('flag',p,h(...p)+(top-.04+(!fort&&(gate||roof)?.08:0))*unit,{unit,castle})
  }
  yield* harbors(w,land,ctx,add)
  yield* mills(w,land,ctx,add)
}

// Yield between independent groups to let input cancel unfinished work.
// No scenery placement or extra data transfers occur in generation workers.
export function* siteSurvey(w,land){
  const options={...defaults,...w.atmosphere},sites=[]
  if(!options.activity||!land.plan)return sites
  const ctx=land.atmosphereSites,h=land.elevation
  const add=(kind,p,y,details)=>{
    const seed=salt(p,w.seed)
    const site={kind,p,y,seed,reach:.64,...details}
    sites.push(site)
    return site
  }
  if(options.settlements)yield* villages(w,land,ctx,add)
  if(!options.weather&&!options.wildlife)return sites
  const surveyCreatures=hasCreatures||typeof location==='undefined'
  const reefs=land.reefHabitat
  if(options.wildlife&&reefs)for(const [k,colonies] of reefs.colonies){
    yield
    const school=schoolRoute(w,k,colonies,reefs.depth,reefs.occupied)
    if(school)add('reefFish',school.p,school.y,school)
  }
  if(options.wildlife&&reefs?.distance&&ctx.ocean){
    if(drawWhale||typeof location==="undefined")yield* whaleSites(w,ctx,reefs,add)
    if(surveyCreatures)yield* marineSites(w,ctx,reefs,sites,options.fantasy,add)
  }
  const peaks=[]
  const birds=options.wildlife&&options.birds
  const tops=birds?yield* treetops(ctx.objects):null
  let n=0
  for(const k of Object.keys(w.cells)){
    if(++n%6===0)yield
    const [q,r]=k.split(',').map(Number),[id,f]=layers(w,k)
    if(!inGrid(w,q,r)||f.volcano||f.icebergs||id===32)continue
    const seed=rand(q,r,w.seed+887),origin=center(q,r)
    const p=offset(origin,seed*tau,.17+rand(q,r,w.seed+9)*.28)
    if(!inBounds(p))continue
    const y=h(...p),forest=unsuitable(id,'forest')?0:woods(f),cold=id===5||id===30||id===iceId||ctx.cover?.frost(...p)>.65
    const high=id===3||f.relief===3||f.peaks,rain=id===11||ctx.cover?.rain(...p)>.52
    if(surveyCreatures&&high&&options.wildlife&&options.fantasy)peaks.push({q,r,priority:rand(q,r,w.seed+6230)})
    const top=tops?.get(k)
    if(birds){
      const {fly,idle}=habitat(id,high,forest,rain,cold,seed)
      if(fly)add('birds',p,Math.max(airspace(p,.64,h)+.54,(top?.y??0)+.19),{species:fly,reach:.52})
      if(idle==='restParrot'){
        if(top)add('birds',top.p,top.y,{species:idle,rest:true,reach:.13})
      }else if(idle==='penguin')penguins(land,ctx,add,p,seed,options.birds>1)
      else if(idle&&seed<.35)groundBird(land,ctx,add,idle,p,seed)
    }
    if(birds&&options.hover&&forest&&rain&&!cold){
      const index=anchors.findIndex((_,i)=>forest&(1<<i))
      const a=anchors[index],at=[origin[0]+a[0],origin[1]+a[1]]
      add('flock',at,Math.max(h(...at)+.18,top?.y??0),{k,forest,reach:1.8})
    }
    if(y<.03||land.onRiver(...p))continue
    if(options.weather){
      if(cold)add('snow',p,y,{reach:.88})
      else if([4,29].includes(id)||f.landscape?.drifts)add('sand',p,y,{reach:.88})
      else if(forest)add('leaves',p,y)
    }
    if(!options.wildlife||cold)continue
    if([6,26].includes(id)||f.landscape?.bog&&!unsuitable(id,'bog'))add('wisps',p,y)
    else if(forest||id===13)add('fireflies',p,y)
    else if([0,21,24].includes(id)||f.landscape?.flowers)add('butterfly',p,y)
  }
  if(options.wildlife){
    if(peaks.length)yield* dragonSites(w,h,peaks,options.fantasy,add)
    if(birds)for(const {boat,kind} of land.plan.ports??[])if(kind==='sea')add('birds',boat,h(...boat)+.55,{species:salt(boat,w.seed)<.5?'gull':'seagull'})
    for(const plot of land.plan.fields??[])if(plot.orchard)add('butterfly',plot.p,h(...plot.p))
  }
  return sites.sort((a,b)=>a.seed-b.seed)
}
