import {roles} from './map-colors.js'
import {hex,key} from './world.js'
import {ground} from './export-camera.js'
import {artwork,watercolorWaves} from './engraving.js'
import {openWater,reefDots} from './atlas-ground.js'
import {trace} from './map-pen.js'

// Color washes, ink and paper grain can give unrelated regions identical
// pixels. Use distinct IDs for the drawing layers, independent of the palette.
const keys=Object.keys(roles)
const tags=Object.fromEntries(keys.map((name,i)=>{
  const rgb=[i%4,Math.floor(i/4)%4,Math.floor(i/16)]
  return [name,'#'+rgb.map(n=>(32+n*64).toString(16)).join('')]
}))
const rgb=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16))
const codes=Object.fromEntries(keys.map(key=>[key,rgb(tags[key])]))
const stampRoles={
  oak:'forest',pine:'forest',thicket:'forest',palms:'forest',deadwood:'forest',
  ice:'snow',iceberg:'snow',seaIce:'snow',glacier:'snow',snowdrift:'snow',
  bog:'marsh',reeds:'marsh',hill:'hill',grass:'grass',drifts:'sand',
  flowers:'flower',fungi:'flower'
}
const stamps=new Map()
function stamp({type,snow}){
  const role=snow&&type==='hill'?'snow':stampRoles[type]??'stone'
  if(!stamps.has(role)){
    const colors=Object.fromEntries(keys.map(k=>[k,tags[role]]))
    // Hatching and translucent shadows belong to the same terrain stamp.
    stamps.set(role,{...colors,picking:true,snow:tags.snow,lava:tags.lava})
  }
  return stamps.get(role)
}

export function waterRegion(map,cam,point){
  const {x,z}=ground(cam,point)
  const id=map.cells[key(...hex(x,z))]
  return id===18?'deep':id===19||id===20?'shallows':'sea'
}

function inside(ring,x,y){
  let odd=false,a=ring.at(-1)
  for(const b of ring){
    if((a.y>y)!==(b.y>y)&&x<a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y))odd=!odd
    a=b
  }
  return odd
}

export function landRegion(m,x,y,style){
  if(style==='hexcrawl'){
    return m.hexes.find(tile=>inside(tile.ring,x,y))?.shade??'land'
  }
  if(style==='survey'){
    const bands=m.elevationBands
    for(let i=bands.length-1;i>=0;i--){
      let odd=false
      for(const ring of bands[i])if(inside(ring,x,y))odd=!odd
      if(odd)return i<4?'hill':i<10?'stone':'snow'
    }
  }
  // Compare the weights of overlapping radial washes at the selected point.
  const weights={}
  let best=0,role='land'
  for(const spot of m.wash){
    const dist=Math.hypot(spot.x-x,spot.y-y)
    if(dist>=spot.r)continue
    const shade=spot.shade==='glacier'?'snow':spot.shade==='ash'?'lava':spot.shade
    const weight=(weights[shade]??0)+1-dist/spot.r
    weights[shade]=weight
    if(weight>best){best=weight;role=shade}
  }
  return role
}

function background(c,m,style,water,x,y){
  // Preserve the underlying depth on textured water. Open sea decorations
  // and the individual coral symbols have their own palette entries.
  if(water==='sea'){
    if(style==='watercolor')watercolorWaves(c,m,tags)
    else openWater(c,m,tags,style)
    // Read decorative strokes over transparency before flattening. Alpha
    // blending two region IDs could otherwise produce an unrelated ID.
    const pixel=c.getImageData(0,0,1,1).data
    if(pixel[3]>65)water=nearest(pixel,codes)
  }
  c.fillStyle=tags[water];c.fillRect(0,0,m.width,m.height)
  for(const cell of m.water)if(cell.id===20)reefDots(c,{...tags,paper:tags.reef},cell)
  c.beginPath()
  for(const ring of m.sea)trace(c,ring,true)
  c.lineWidth=5;c.strokeStyle=tags.coast;c.stroke()
  c.fillStyle=tags[landRegion(m,x,y,style)]
  c.fill('evenodd')
}

function nearest(data,palette){
  let best=Infinity,result
  for(const [key,[r,g,b]] of Object.entries(palette)){
    const d=(data[0]-r)**2+(data[1]-g)**2+(data[2]-b)**2
    if(d<best){result=key;best=d}
  }
  return result
}

// Paint only the selected point, magnified for subpixel paths. Reuse the
// projected plate and skip distant terrain stamps, paper grain and PNG work.
export function pickFeature(canvas,m,map,cam,options,point){
  const {style,colors}=options
  if(style==='ink'){
    const x=Math.min(canvas.width-1,Math.floor(point.x*canvas.width))
    const y=Math.min(canvas.height-1,Math.floor(point.y*canvas.height))
    const pixel=canvas.getContext('2d').getImageData(x,y,1,1).data
    return nearest(pixel,{paper:rgb(colors.paper),ink:rgb(colors.ink)})
  }
  const x=point.x*m.width,y=point.y*m.height
  const tile=document.createElement('canvas')
  tile.width=tile.height=1
  const c=tile.getContext('2d',{willReadFrequently:true})
  c.setTransform(8,0,0,8,.5-8*x,.5-8*y)
  c.lineJoin=c.lineCap='round'
  background(c,m,style,waterRegion(map,cam,point),x,y)
  artwork(c,m,tags,options,false,style!=='watercolor',{
    stamp,
    near(mark){
      const reach=2.5*Math.max(mark.size,mark.rise||0)+12
      const close=p=>Math.abs(x-p.x)<=reach&&Math.abs(y-p.y)<=reach
      return close(mark)||(mark.anchor&&close(mark.anchor))
    }
  })
  return nearest(c.getImageData(0,0,1,1).data,codes)
}
