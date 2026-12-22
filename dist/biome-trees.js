import * as T from './lib/three.module.min.js'

// One vertex-colored mesh per species. All trunks share the ground origin,
// so the same instance buffers work with or without the landscape pack.
function tree(species,build){
  const positions=[],colors=[],up=new T.Vector3(0,1,0)
  function append(geometry,tint){
    const color=new T.Color(tint)
    const {position}=geometry.attributes
    for(let i=0;i<(geometry.index?.count??position.count);i++){
      const j=geometry.index?.getX(i)??i
      positions.push(position.getX(j),position.getY(j),position.getZ(j))
      colors.push(color.r,color.g,color.b)
    }
    geometry.dispose()
  }
  function limb(a,b,r,tip,tint=0x75482b){
    const origin=new T.Vector3(...a),axis=new T.Vector3(...b).sub(origin)
    const mid=origin.addScaledVector(axis,.5)
    const tube=new T.CylinderGeometry(tip,r,axis.length(),5,1,true)
    tube.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
    append(tube.translate(mid.x,mid.y,mid.z),tint)
  }
  function crown(at,scale,tint,turn=0){
    append(new T.DodecahedronGeometry(1).scale(...scale).rotateY(turn).translate(...at),tint)
  }
  function face(a,b,c,tint){
    const rgb=new T.Color(tint)
    positions.push(...a,...b,...c)
    for(let i=0;i<3;i++)colors.push(rgb.r,rgb.g,rgb.b)
  }
  build(limb,crown,face)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  geometry.userData.species=species
  return geometry
}

const foot=[0,0,0]
const acacia=tree('acacia',(limb,crown)=>{
  const fork=[-.05,.39,.02]
  limb(foot,fork,.063,.042)
  for(const [i,tip] of [[.26,.63,.08],[-.23,.66,.12],[.03,.72,-.2],[-.09,.79,.02]].entries()){
    const joint=[tip[0]*.78,.48+i*.043,tip[2]*.8]
    limb(fork,joint,.036,.024)
    limb(joint,tip,.025,.012)
    crown(tip,[.35,.126,.26],[0x939838,0x879035,0xa4a341,0xb3af48][i],i)
  }
})

const yucca=tree('yucca',limb=>{
  const fork=[.035,.38,0]
  limb(foot,fork,.083,.059,0x87512e)
  for(const [i,p] of [[.21,.57,.08],[-.18,.53,.1],[.01,.79,-.055]].entries()){
    const joint=[p[0],.43,p[2]]
    limb(fork,joint,.053,.04)
    limb(joint,p,.044,.032)
    for(let j=0;j<10;j++){
      const a=j*2.4+i,r=.19-j*.014
      const tip=[p[0]+r*Math.cos(a),p[1]+.038+j*.021,p[2]+r*Math.sin(a)]
      limb(p,tip,.043,0,[0x757a32,0x9ba348,0xb5ae53][j%3])
    }
  }
})

const cypress=tree('cypress',(limb,crown)=>{
  const knee=[0,.29,0]
  limb(foot,knee,.125,.046,0x694631)
  limb(knee,[.03,.94,0],.05,.015)
  for(let j=0;j<5;j++){
    const a=j*2.51
    limb([.16*Math.cos(a),0,.16*Math.sin(a)],knee,.044,.024)
    crown([.095*Math.cos(a),.52+.07*j,.095*Math.sin(a)],
      [.22-.014*j,.185,.18],[0x306443,0x427448,0x527f42,0x588a48,0x659540][j],a)
  }
  crown([.03,.92,0],[.141,.214,.126],0x76a64a)
})

const mangrove=tree('mangrove',(limb,crown)=>{
  const fork=[-.02,.39,.01]
  for(let j=0;j<6;j++){
    const a=j*Math.PI/3
    const joint=[.19*Math.cos(a),.24,.19*Math.sin(a)]
    limb([.29*Math.cos(a+.23),0,.29*Math.sin(a+.23)],joint,.018,.035,0x693929)
    limb(joint,fork,.034,.045,0x693929)
  }
  for(let j=0;j<4;j++){
    const a=j*2.4,p=[.175*Math.cos(a),.55+j*.042,.175*Math.sin(a)]
    limb(fork,p,.048,.023)
    crown(p,[.29,.198,.242],[0x196648,0x287b4d,0x348652,0x519841][j],a)
  }
})

// A tall emergent with buttress roots, a broad, uneven crown and vines.
const kapok=tree('kapok',(limb,crown,face)=>{
  const fork=[-.04,.63,.025]
  limb(foot,fork,.064,.038,0x754d32)
  for(let i=0;i<5;i++){
    const a=i*2.4,x=Math.cos(a),z=Math.sin(a)
    face([.21*x,0,.21*z],[-.02,.32,0],[-.05*z,0,.05*x],0x60442b)
    const tip=[.23*x,.78+i*.036,.19*z]
    limb(fork,tip,.034,.014,0x674129)
    crown(tip,[.36,.162,.292],[0x105943,0x16784c,0x248b4d,0x399a52,0x63ab48][i],a)
    if(i%2)limb([.34*x,tip[1],.24*z],[.35*x,.42+i*.06,.25*z],.012,.005,0x346431)
  }
  crown([-.03,.98,.02],[.32,.173,.30],0x78b646)
})

// Upper and lower whorls of folded blades on a curved palm trunk.
const featherPalm=tree('featherPalm',(limb,crown,face)=>{
  const knee=[.07,.47,.025],head=[.042,.87,.04]
  limb(foot,knee,.055,.036,0x925a32)
  limb(knee,head,.037,.025,0xaf7841)
  for(let i=0;i<12;i++){
    const a=i*2.4,x=Math.cos(a),z=Math.sin(a),upper=i>=8
    const point=(r,y,w=0)=>[head[0]+r*x-w*z,y,head[2]+r*z+w*x]
    const length=upper?.37:.52+.045*Math.sin(i*4)
    const arch=(upper?1.1:.96)+.04*Math.cos(i*3)
    const ridge=point(.24,arch),tip=point(length,upper?.99:.69+.1*Math.sin(i))
    const left=point(.24,arch-.048,-.091),right=point(.24,arch-.064,.094)
    const light=upper?0x9bcf4b:i%2?0x55af3f:0x419d56
    const dark=upper?0x56a933:i%2?0x25803e:0x137548
    face(head,ridge,left,light);face(left,ridge,tip,light)
    face(head,right,ridge,dark);face(right,tip,ridge,dark)
  }
})

// Shade-loving, rounded trees fill gaps below the taller crowns.
const jungleFig=tree('jungleFig',(limb,crown)=>{
  const fork=[0,.34,0]
  limb(foot,fork,.065,.049,0x684130)
  for(let i=0;i<3;i++){
    const a=i*2.09,tip=[.19*Math.cos(a),.55+i*.052,.19*Math.sin(a)]
    limb(fork,tip,.039,.018)
    crown(tip,[.31,.25,.30],[0x0b5542,0x147149,0x22875d][i],a)
  }
  crown([0,.79,0],[.28,.25,.26],0x38915a)
})

// Broken snags have exposed heartwood and short, blackened forks.
const snag=tree('snag',limb=>{
  const char=0x2b2225,ash=0x604a40
  const fork=[.036,.45,-.02],tip=[-.055,.81,.02]
  limb(foot,fork,.089,.059,char)
  limb(fork,tip,.061,.037,ash)
  limb(tip,[.01,1.03,0],.041,.009,char)
  for(let i=0;i<5;i++){
    const a=i*2.4,x=Math.cos(a),z=Math.sin(a)
    const y=.27+.1*i,r=.24-.023*i
    const joint=[x*r,y+.11,z*r]
    limb([0,y,0],joint,.038,.022,char)
    limb(joint,[x*r*1.25,y+.29,z*r*1.15],.024,.007,i%2?ash:char)
    if(i%2)limb(joint,[x*r*1.6,y+.13,z*r*1.6],.019,.003,0xbb8250)
    limb([x*.15,0,z*.15],[0,.18,0],.022,.051,char)
  }
})
export const biomeTrees={acacia,yucca,cypress,mangrove,snag,kapok,featherPalm,jungleFig}
