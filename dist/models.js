import {symbolScale} from './scale.js'
import * as T from './lib/three.module.min.js'

// Static Fairway meshes share a unit box, centered in XZ with the bottom
// at y=0. An individual placement supplies its dimensions in map units.
// The header records the source IDs so assets can be replaced independently.
export function unpackModels(buffer){
  const size=new DataView(buffer).getUint32(0,true)
  const manifest=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)))
  let start=4+size+size%2
  const models={}
  for(const [name,{vertices,faces,source}] of Object.entries(manifest)){
    const geometry=new T.BufferGeometry()
    geometry.userData.fairway=source
    geometry.name=name
    geometry.setAttribute('position',new T.BufferAttribute(new Int16Array(buffer,start,3*vertices),3,true))
    start+=vertices*6
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(buffer,start,3*faces),1))
    start+=faces*6
    const rgb=new Uint8Array(buffer,start,vertices*3)
    start+=vertices*3+vertices%2
    const linear=new Float32Array(rgb.length),c=new T.Color()
    for(let i=0;i<rgb.length;i+=3)c.setRGB(rgb[i]/255,rgb[i+1]/255,rgb[i+2]/255,T.SRGBColorSpace).toArray(linear,i)
    geometry.setAttribute('color',new T.BufferAttribute(linear,3))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    models[name]=geometry
  }
  if(start!==buffer.byteLength)throw Error('Incomplete landscape data')
  return models
}
async function modelPack(path){
  const response=await fetch(new URL(path,import.meta.url))
  if(!response.ok)throw Error('Landscape download failed')
  return unpackModels(await response.arrayBuffer())
}

export async function loadModels(){
  const [landscape,outcrops]=await Promise.all([
    modelPack('./landscape.bin'),modelPack('./outcrops.bin').catch(error=>{console.warn(error);return {}})
  ])
  return {...landscape,...outcrops}
}

// Width, height, depth and the portion of the foundation below grade.
export const footprints={
  house:[.55,.82,.57,.16],cottage:[.53,.75,.57,.17],hut:[.43,.72,.57,.16],manor:[.49,.9,.5,.14],
  barn:[.59,.74,.53,.16],keep:[.69,1.51,.69,.06],hall:[.58,1.12,.71,.16],
  stall:[.43,.43,.52,.025],post:[.56,.59,.55,.035],inn:[.77,.81,.78,.17]
}
const houses=['cottage','manor','house','hut','house']
export const modelName=(role,tint)=>role==='house'?houses[Math.floor(tint*houses.length)]:role
export function placeBuildings(plan,height,place){
  for(const {p,q,gate,roof,stronghold,square,towerScale=1,angle=0} of plan.walls){
    const [x,z]=p,y=height(x,z)
    const fort=stronghold==='Fort',castle=stronghold==='Castle'
    const unit=stronghold?symbolScale:1
    const tint=fort?0xc09d79:0xffffff
    if(q){
      const [u,v]=q,h=height(u,v),length=Math.hypot(u-x,v-z)
      place('wall',tint,(x+u)/2,Math.min(y,h)-.034*unit,(z+v)/2,length+.006,(castle?.177:fort?.122:.145)*unit+Math.abs(y-h),.043*unit,-Math.atan2(v-z,u-x))
    }else{
      const h=(castle?(gate?.247:.284):fort?.164:gate?.221:.20)*towerScale*unit
      const d=(castle&&!gate?.102:fort?.071:.081)*unit
      place(gate||fort||square?'tower':'round',tint,x,y-.035*unit,z,d,h,d,angle)
      if(!fort&&(gate||roof))place('spire',0xffffff,x,y+h-.047*unit,z,d*1.13,d*1.08,d*1.13,angle)
    }
  }
  for(const {p:[x,z],role,size:s,angle,tint,high} of [...plan.lots,...(plan.farms??[])]){
    if(role==='camp'||role==='mill')continue
    const name=modelName(role,tint)
    const [w,h,d,sink]=footprints[name]
    const grade=height(x,z),floor=high??grade
    place(name,0xffffff,x,floor-sink*s,z,w*s,h*s,d*s,angle)
  }
}

// The Knights gate has a shallow front-to-back depth and its own arch.
// Use the same warm stone as the castle walls, with darker recessed faces.
export function castleGate({xyz,tri,source}){
  const mesh=new T.BufferGeometry()
  const positions=new Float32Array(xyz.length),colors=new Float32Array(xyz.length)
  const shade=new T.Color(0xcfc4ad)
  for(let i=0;i<xyz.length;i+=3){
    const x=xyz[i]/65535-.5,y=xyz[i+1]/65535,z=xyz[i+2]/65535-.5
    positions.set([x,y,z],i)
    const t=.76+.36*Math.abs(z)+.12*y
    colors.set([shade.r*t,shade.g*t,shade.b*t],i)
  }
  mesh.setAttribute('position',new T.BufferAttribute(positions,3))
  mesh.setAttribute('color',new T.BufferAttribute(colors,3))
  mesh.setIndex(new T.BufferAttribute(tri,1))
  mesh.computeVertexNormals()
  mesh.computeBoundingSphere()
  mesh.name='gate'
  mesh.userData.fairway=[source]
  return mesh
}
