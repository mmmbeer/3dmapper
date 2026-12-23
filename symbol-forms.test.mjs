import test from 'node:test'
import assert from 'node:assert/strict'
import {illustrate,pigments} from './dist/engraving.js'
import {inkColors} from './dist/black-ink.js'
import {schemes} from './dist/map-colors.js'
import {profile,woodland,hillShape} from './dist/symbol-forms.js'
import {generate} from './dist/world.js'
import {PerspectiveCamera} from './dist/lib/three.module.min.js'
import {regionalMap} from './dist/regional-map.js'
import {setup} from './worker-fixture.mjs'

const towns=['Village','Town','City','Castle','Fort','Farm','Windmill','watermill','camp','beacon']
const features=['glacier','iceberg','snowdrift','pine','oak','thicket','palms','deadwood',
  'flowers','fungi','reeds','bog','ridge','rock','boulders','columns','ice','mesa','hill',
  'drifts','crater','ravine']
// Record local pen coordinates, ignoring position, color and output scaling.
function recorder(){
  const paths=[]
  const c=new Proxy({paths,beginPath(){paths.push([])}},{
    get(obj,k){
      if(k in obj)return obj[k]
      if(['lineTo','moveTo','bezierCurveTo','quadraticCurveTo','ellipse'].includes(k))return (...pts)=>{
        assert.ok(pts.every(Number.isFinite))
        paths.at(-1).push(...pts)
      }
      return ()=>{}
    }
  })
  return c
}
function sketch(type,s,style,colors,width){
  const c=recorder()
  const m={width:80,height:80,seed:123,water:[],sea:[],wash:[],ridges:[],fieldsOnMap:[],
    lava:[],lakes:[],rivers:[],roads:[],places:[],bridges:[],labels:[],marks:[],
    fibre:{},grainKey:colors.paper+colors.ink}
  const symbol={x:40,y:50,front:1,size:35,s,type,level:2,shape:2,u:[1,0],v:[0,.8]}
  if(towns.includes(type))m.places.push(symbol)
  else m.marks.push(symbol)
  illustrate({getContext:()=>c},m,colors,{style,width,height:width,labels:false,frame:false})
  return JSON.stringify(c.paths)
}
test('Adjacent symbols have distinct pen work that repeats at preview and download sizes',()=>{
  for(const style of ['watercolor','ink']){
    const p=style==='ink'?inkColors:pigments
    for(const type of [...features,...towns]){
      const row=new Set()
      for(const s of [90,91,92,93]){
        const path=sketch(type,s,style,p,80)
        assert.equal(path,sketch(type,s,style,p,240),type)
        if(style==='watercolor')assert.equal(path,sketch(type,s,style,schemes.park.colors,80),type)
        row.add(path)
      }
      assert.equal(row.size,4,type+' '+style)
    }
  }
})

test('Route masks reuse the exact tree and hill outlines. Shared rock vertices stay joined',()=>{
  for(let s=1;s<=64;s++){
    const shape=profile(s)
    const a=shape([0,0,-3,-9,5,-6]),b=shape([5,-6,0,0])
    assert.deepEqual(a.slice(4),b.slice(0,2))
    assert(a[0]===0&&a[1]===0)
    for(const type of ['pine','oak','hill','drifts']){
      const c=recorder(),m={type,size:34,s}
      const masks={add(ctx,mark,outline){
        const copy=recorder()
        copy.beginPath()
        if(typeof outline==='function')outline(copy)
        else copy.paths[0].push(...outline)
        const next=ctx.paths.length
        ctx.expected=[next,copy.paths[0]]
      }}
      if(type==='pine'||type==='oak')woodland(c,m,pigments,masks,false,pigments.forest,pigments.paper)
      else hillShape(c,m,pigments,masks,false,pigments.hill)
      const [i,path]=c.expected
      assert.deepEqual(c.paths[i],path)
    }
  }
})

test('Changing the camera or the order of places keeps each village drawing',async t=>{
  const {land,run}=setup(t),w=generate(55,'blank')
  for(let q=-2;q<=2;q++)w.cells[q+',0']=0
  w.villages=[[-1.5,0,'Village'],[1.5,0,'Village']]
  await run(()=>land.rebuild(w))
  const cam=new PerspectiveCamera(32,1.6,.2,350)
  function villages(x){
    cam.position.set(x,10,9);cam.lookAt(0,0,0);cam.updateMatrixWorld()
    return regionalMap(w,{land,cam,W:1600,H:1000}).places.filter(p=>p.type==='Village').map(p=>p.s)
  }
  const seeds=villages(4)
  assert.equal(new Set(seeds).size,2)
  w.villages.reverse()
  assert.deepEqual(villages(-6),seeds.reverse())
})
