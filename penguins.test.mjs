import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from './worker-fixture.mjs'
import {brush,generate,hex,key} from './dist/world.js'
import {iceId} from './dist/biomes.js'
import {distance} from './dist/landmarks.js'
import {birds} from './dist/optional-birds.js'
const {penguin}=birds
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {defaults} from './dist/atmosphere-settings.js'
import {siteSurvey} from './dist/atmosphere-sites.js'
import {drawActivity,visibleSites} from './dist/atmosphere.js'
import {stream} from './dist/atmosphere-mesh.js'
import {waddle} from './dist/penguins.js'

function survey(w,land){
  const it=siteSurvey(w,land)
  let step
  do step=it.next();while(!step.done)
  return step.value.filter(b=>b.species==='penguin')
}

test('Snow and sea ice support both solitary penguins and independently moving groups',async t=>{
  const {land,run}=setup(t),w=generate(72,'blank')
  w.atmosphere={weather:false,settlements:false}
  for(const [q,r] of brush(0,0,5))w.cells[key(q,r)]=q<0?5:iceId
  await run(()=>land.rebuild(w))
  const sites=survey(w,land)
  assert.deepEqual(survey(w,land),sites)
  for(const id of [5,iceId]){
    const local=sites.filter(s=>w.cells[key(...hex(...s.p))]===id)
    assert(local.some(s=>!s.companions))
    assert(local.filter(s=>s.companions).length>=2)
    for(const s of local){
      const group=[s,...s.companions??[]]
      assert(group.length<=4)
      assert.equal(new Set(group.map(b=>b.period)).size,group.length)
      for(let i=0;i<group.length;i++){
        const b=group[i]
        let left=false,right=false,paused=false
        for(let j=0;j<300;j++){
          const time=j*b.period/300
          const {p,y,rock}=waddle(b,time)
          assert.equal(w.cells[key(...hex(...p))],id)
          assert(distance(p,b.p)<.038)
          assert(Math.abs(land.elevation(...p)-y)<.01)
          assert(!land.onRiver(...p)&&!land.atmosphereSites.nearPath(...p))
          assert(distance(p,waddle(b,time+10*b.period).p)<1e-10)
          for(let k=0;k<i;k++)assert(distance(p,waddle(group[k],time).p)>.075)
          if(rock<-.3)left=true
          if(rock>.3)right=true
          if(rock===0)paused=true
        }
        assert(left&&right&&paused)
      }
    }
  }
  const cam=new PerspectiveCamera(32,1.5,.05,100),g=stream('birds')
  cam.position.set(0,8,4);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  g.camera=cam
  const pick=(low,birds=2,activity=1)=>visibleSites(sites,cam,1000,{...defaults,birds,activity},low).active
  assert(pick(false).filter(s=>s.members).length>=2)
  for(const low of [true,false])for(const activity of [1,2,3]){
    const active=pick(low,2,activity)
    const count=active.reduce((n,s)=>n+(s.members?.length??1),0)
    assert(count<=(low?4:8))
    drawActivity(g,active,1,defaults,low)
    assert.equal(g.mesh.geometry.drawRange.count,count*(penguin?penguin.faces.length/5:24)*3)
    assert.equal(pick(low,1,activity).length,1)
    assert(!pick(low,1,activity)[0].members)
    assert.equal(pick(low,0,activity).length,0)
  }
  if(!penguin)return
  // Two toe vertices on opposite feet alternate between planted and lifted.
  g.camera=null // Keep triangles in source order to identify the toes.
  const bird=sites[0],leg=bird.route[0]
  function toes(u){
    drawActivity(g,[bird],(1-bird.seed)*bird.period+leg.wait+leg.duration*u,defaults,false)
    const ys=[Infinity,Infinity]
    for(let j=0;j<penguin.faces.length;j+=5)for(let k=0;k<3;k++){
      const i=penguin.faces[j+k]*3
      if(penguin.points[i+1]>2||penguin.points[i]<15)continue
      const side=Number(penguin.points[i+2]>0)
      ys[side]=Math.min(ys[side],g.mesh.geometry.attributes.position.getY(j/5*3+k))
    }
    return ys[0]-ys[1]
  }
  assert(toes(1/6)>.002&&toes(.5)<-.002&&toes(5/6)>.002)
})
