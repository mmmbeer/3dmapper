import * as T from './lib/three.module.min.js'
import {bedPatches} from './bathymetry.js'
import {segmentAt} from './segments.js'
import {landscapeScale} from './scale.js'
import {climateAt} from './climate.js'
import {root,clamp,noise,rand,localSeed,center} from './world.js'
import {attachInstances,instanceBatch} from './instances.js'
import {forms,kelpAt,kelpGeometry,kelpMaterial} from './kelp.js'

const kelpShapes=forms.map((_,i)=>kelpGeometry(i))
const shapes={columns:new T.CylinderGeometry(.74,1,1,6).translate(0,.5,0),boulders:new T.DodecahedronGeometry(1)}
const labels={reeds:'Reed bed',kelp:'Kelp forest',columns:'Submerged pillars',boulders:'Submerged boulders'}
const colors={reeds:[0xefe7a6,0xbcd76c,0xcdcc69],columns:[0x57858a,0x557582,0x63878a],boulders:[0x70999a,0x497788,0x617979]}

// Keep natural stands out of saved brush data. Generated shelves use
// the same central warm belt as generated coral until climate is set.
export function naturalForests(w){
  const features={}
  for(const k in w.cells){
    if(w.cells[k]!==19)continue
    const f=w.features?.[k]
    if(f?.bed?.kelp||f?.volcano||f?.icebergs)continue
    const [q,r]=k.split(',').map(Number),[x,z]=center(q,r)
    const {warm,cold}=climateAt(w,x,z)
    if(warm>=.24)continue
    const temperate=w.climate?.equator!==undefined?1-warm*4:
      !w.climate&&w.autoWater?.[k]!==undefined&&Math.abs(r)>=4?1:0
    const cool=Math.max(cold,temperate*.77)
    if(!cool)continue
    const bank=noise(x*.29,z*.29,w.seed+5821)
    if(rand(q,r,localSeed(w,k)+5822)>=cool*(.12+.55*bank))continue
    const level=bank*cool>.39?2:1
    features[k]={bed:{kelp:Array(8).fill(level)}}
  }
  return features
}

export function seafloorSites(w,depth,blocked,forests=naturalForests(w)){
  const placed=new Map(),scale=clamp(landscapeScale(w).size,.65,1.2)
  function scatter({name,x,z,cx,cz,roll,seed,size,segment,mask,level,k},natural=false){
    if(!Object.hasOwn(labels,name))return
    const kelp=name==='kelp',columns=name==='columns',reeds=name==='reeds'
    const count=reeds?[0,18,42,74][level]:kelp?[0,16,35,62][level]:columns?12:[0,7,15,24][level]
    const limit=Math.ceil(count*(segment===undefined?1:.19)/scale)
    const group=placed.get(k)??[],start=group.length
    let used=0
    for(let j=0;j<limit*12&&used<limit;j++){
      const a=roll(j*8+4)*6.2832,d=size*Math.sqrt(roll(j*8+5))*(columns?.73:1)
      // Grow most shoots beside a nearby holdfast. Occasional independent
      // recruits start new clumps, leaving winding channels of open sand.
      let u=x+Math.cos(a)*d,v=z+Math.sin(a)*d
      if(kelp&&group.length>start&&roll(50000+j*3)<(segment===undefined?.68:.47)){
        const parent=group[start+Math.floor(roll(50001+j*3)*(group.length-start))]
        const reach=(.075+.12*roll(50002+j*3))*scale
        u=parent.x+Math.cos(a)*reach
        v=parent.z+Math.sin(a)*reach
      }
      if(segment!==undefined&&segmentAt(u-cx,v-cz)!==segment)continue
      const bed=depth(u,v)
      if(bed<(reeds?.015:.09)||natural&&(bed<.12||bed>.41))continue
      if(kelp&&j>2){
        const stand=noise(u*1.7,v*1.7,w.seed+731)*.48+noise(u*3.7,v*3.7,seed)*.52
        if(stand<.36+.25*clamp(bed-.3)&&(segment===undefined||j<20))continue
      }
      const plant=kelp?kelpAt(w,u,v,bed,seed,j):null
      const radius=(reeds?.069:kelp?.082*plant.width:columns?.055:.078)*(.59+roll(j*8+6))*scale*(segment===undefined?1:.8)
      const dx=Math.abs(u-cx),dz=Math.abs(v-cz)
      if(Math.max(dx,.5*(dx+root*dz))+radius>root/2)continue
      if(blocked(u,v,radius))continue
      if(group.some(p=>{
        const gap=kelp&&p.name==='kelp'?.54:.79
        return (p.x-u)**2+(p.z-v)**2<(gap*(radius+p.radius))**2
      }))continue
      // Reeds break the surface even when the user changes water depth.
      const room=bed-.044
      const height=reeds?(.15+.13*roll(j*8+7))*scale:kelp?room*plant.rise:
        Math.min(room,columns?(.15+.12*level)*(.48+.7*roll(j*8+7)):radius*(.66+.82*roll(j*8+7)))
      const palette=colors[name]
      const color=plant?.color??palette[Math.floor(roll(j*8+8)*palette.length)]
      const site={name,x:u,z:v,radius,bed,height,color,angle:roll(j*8+9)*6.2832}
      if(plant){site.form=plant.kind;site.aspect=plant.aspect}
      group.push(site)
      used+=kelp?1+2.6*clamp(bed-.35):1
    }
    // Thin after sampling so cutting out a segment leaves the other plants in place.
    if(segment===undefined&&mask!==127)for(let i=group.length-1;i>=start;i--){
      if(!(mask&(1<<segmentAt(group[i].x-cx,group[i].z-cz))))group.splice(i,1)
    }
    if(group.length)placed.set(k,group)
  }
  // Give painted objects first choice of space on the bed.
  bedPatches(w,scatter)
  bedPatches({...w,features:forests},p=>scatter(p,true))
  return placed
}

export function bedScenery(scene){
  const group=new T.Group(),time={value:0}
  group.name='Seafloor features'
  scene.add(group)
  const stone=new T.MeshPhongMaterial({flatShading:true,specular:0})
  const blade=kelpMaterial(time)
  const forest=new T.Group()
  forest.name=labels.kelp
  function refresh(sites,models){
    for(const mesh of forest.children)mesh.dispose()
    forest.clear()
    group.remove(forest)
    for(const mesh of group.children)mesh.dispose()
    group.clear()
    const batch=instanceBatch()
    let reeds
    for(const list of sites.values())for(const p of list){
      const {name,x,z,radius:r,bed,height:h,angle,color}=p
      if(name==='reeds'){
        reeds??=instanceBatch()
        const base=-Math.min(bed,.18*h)
        if(models?.reeds)reeds.place(name,color,x,base,z,h*1.08,h,h*1.08,angle)
        else for(let i=-1;i<=1;i++)reeds.place('trunk',0x92a63b,x+.032*i,base+h*.5,z,.012,h,.012,angle,i*.22)
      }else if(name==='kelp')batch.place(p.form,color,x,-bed-.012,z,r,h+.012,r*p.aspect,angle)
      else if(name==='boulders')batch.place(name,color,x,-bed,z,r,h,.83*r,angle)
      else batch.place(name,color,x,-bed-.018,z,r,h+.018,r,angle)
    }
    if(reeds){
      attachInstances(group,models,reeds.parts)
      group.children[0].name=labels.reeds
    }
    for(const [key,{matrices,colors,count}] of batch.parts){
      const plant=typeof key==='number'
      const mesh=new T.InstancedMesh(plant?kelpShapes[key]:shapes[key],plant?blade:stone,0)
      mesh.name=plant?forms[key].name:labels[key]
      if(plant)mesh.layers.set(1)
      mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices.subarray(0,count*16),16)
      mesh.instanceColor=new T.InstancedBufferAttribute(colors.subarray(0,count*3),3)
      mesh.count=count
      mesh.receiveShadow=true
      if(plant)forest.add(mesh)
      else group.add(mesh)
    }
    if(forest.children.length)group.add(forest)
  }
  return {refresh,update(t){time.value=t}}
}
