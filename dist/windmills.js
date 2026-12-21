import * as T from './lib/three.module.min.js'

// One rigid rotor per mill. Model the four spars and linen sails around
// the local Z axle so only the instance matrices change during animation.
function blades(){
  const positions=[],colors=[]
  for(let i=0;i<4;i++){
    function piece(x,y,w,h,depth,ink){
      const g=new T.BoxGeometry(w,h,depth).toNonIndexed()
      g.translate(x,y,0).rotateZ(i*Math.PI/2)
      const tint=new T.Color(ink)
      positions.push(...g.attributes.position.array)
      for(let j=0;j<g.attributes.position.count;j++)colors.push(tint.r,tint.g,tint.b)
    }
    piece(0,.268,.035,.55,.042,0x6e412b)
    piece(.075,.366,.118,.331,.022,0xfff1c9)
    piece(.074,.488,.116,.033,.025,0xc34c32)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
const rotor=blades()
const material=new T.MeshPhongMaterial({vertexColors:true,flatShading:true,specular:0,depthWrite:false})
export function windmills(group,mills){
  if(!mills.length)return
  const mesh=new T.InstancedMesh(rotor,material,mills.length)
  mesh.name='Windmill sails'
  mesh.layers.set(1)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.receiveShadow=true
  group.add(mesh)
  const pose=new T.Object3D(),v=new T.Vector3()
  function rotate(seconds){
    mills.forEach(({x,y,z,angle,size,tint},i)=>{
      pose.position.set(x,y,z)
      pose.rotation.set(0,angle,tint*Math.PI/2-seconds*2*Math.PI/(20+6*tint),'YXZ')
      pose.scale.setScalar(size)
      pose.updateMatrix()
      mesh.setMatrixAt(i,pose.matrix)
    })
    mesh.instanceMatrix.needsUpdate=true
  }
  function visible(camera){
    return mills.some(m=>{
      v.set(m.x,m.y,m.z).project(camera)
      return v.z>=-1&&v.z<=1&&Math.abs(v.x)<1.13&&Math.abs(v.y)<1.16
    })
  }
  rotate(0)
  return {rotate,visible}
}

// Keep the depth of the static landscape for correct occlusion. While
// the camera is still, restore its color and redraw only moving sails and smoke.
export function windLayer(renderer,scene,camera){
  const quadScene=new T.Scene(),quadCamera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const surface=new T.ShaderMaterial({
    depthWrite:false,depthTest:false,
    uniforms:{image:{value:null}},
    vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 coord;uniform sampler2D image;void main(){gl_FragColor=texture2D(image,coord);}'
  })
  quadScene.add(new T.Mesh(new T.PlaneGeometry(2,2),surface))
  for(const child of scene.children)if(child.isLight)child.layers.enable(1)
  const size=new T.Vector2()
  let saved
  function capture(){
    renderer.getDrawingBufferSize(size)
    if(!saved||saved.image.width!==size.x||saved.image.height!==size.y){
      saved?.dispose()
      saved=new T.FramebufferTexture(size.x,size.y)
      surface.uniforms.image.value=saved
    }
    renderer.copyFramebufferToTexture(saved)
  }
  function draw(motion,seconds,restore){
    const bg=scene.background
    renderer.autoClear=false
    scene.background=null
    camera.layers.set(1)
    try{
      if(restore)renderer.render(quadScene,quadCamera)
      motion.update(seconds)
      renderer.render(scene,camera)
    }finally{
      camera.layers.set(0)
      scene.background=bg
      renderer.autoClear=true
    }
  }
  return {capture,draw}
}
