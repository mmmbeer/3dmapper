import * as T from './lib/three.module.min.js'
import {rand,clamp,mix} from './world.js'

// A single repeatable tile for the shelf and the deep ocean. Build it once,
// not on brush strokes. Mipmaps average the small stones at map scale.
const size=256
const byte=x=>Math.round(255*clamp(x))
const index=(x,y)=>4*((y&255)*size+(x&255))

// Interpolate a small wrapped lattice rather than hashing each pixel's corners.
function lattice(n,seed){
  const row=n+1,points=new Float32Array(row*row),result=new Float32Array(size*size)
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++)points[y*row+x]=rand(x%n,y%n,seed)-.5
  for(let y=0;y<size;y++){
    const v=y*n/size,j=Math.floor(v),b=v-j
    for(let x=0;x<size;x++){
      const u=x*n/size,i=Math.floor(u),a=u-i,h=a*a*(3-2*a),k=i+j*row
      result[x+y*size]=mix(mix(points[k],points[k+1],h),mix(points[k+row],points[k+row+1],h),b*b*(3-2*b))
    }
  }
  return result
}

let texture
export function seafloorDetail(){
  if(texture)return texture
  const bytes=new Uint8Array(size*size*4)
  const broadField=lattice(5,192),fineField=lattice(13,161)
  const crossField=lattice(6,226),gritField=lattice(37,79)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const k=index(x,y),broad=broadField[k/4],fine=fineField[k/4]
    const grit=rand(x,y,204)-.5
    // Red breaks up sediment beds. Green stores forked sand ripples with
    // unequal faces and gaps where the two wave trains cancel.
    const phase=Math.PI*2*(y*19+x*3)/size+5*broad+1.55*fine
    const cross=Math.PI*2*(y*17-x*2)/size+4*crossField[k/4]
    const wave=.65*Math.sin(phase)+.35*Math.sin(cross)
    bytes[k]=byte(.5+.91*broad+.46*fine+.22*gritField[k/4])
    bytes[k+1]=byte(.48+.32*wave+.09*Math.sin(phase*2)+.29*grit)
    bytes[k+3]=byte(.31+.17*grit)
  }

  // A broken layer of overlapping angular stones. Blue gives height above
  // the sand, alpha gives the individual face tone and dark contact rims.
  for(let i=0;i<1650;i++)stone(bytes,i)
  texture=new T.DataTexture(bytes,size,size)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.generateMipmaps=true
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.needsUpdate=true
  return texture
}

function stone(bytes,i){
  const x=rand(i,0,77)*size,y=rand(i,1,77)*size
  const r=1.6+11*rand(i,2,77)**3,ratio=.42+.55*rand(i,3,77)
  const angle=rand(i,4,77)*Math.PI,c=Math.cos(angle),s=Math.sin(angle)
  const tone=.4+.42*rand(i,5,77),peak=.29+.7*rand(i,6,77)
  const cut=.21*(rand(i,7,77)-.5),reach=Math.ceil(r*1.25)
  for(let dz=-reach;dz<=reach;dz++)for(let dx=-reach;dx<=reach;dx++){
    const k=index(Math.floor(x)+dx,Math.floor(y)+dz)
    const u=(c*dx+s*dz)/r,v=(c*dz-s*dx)/(r*ratio)
    const edge=Math.max(Math.abs(u),Math.abs(v),.74*Math.abs(u+v)+cut,.68*Math.abs(u-v)-cut)
    const d=.68*edge+.32*Math.sqrt(u*u+v*v)+.08*(bytes[k+1]/255-.5)
    if(d>=1)continue
    const h=peak*Math.min(1-.48*d,2.6*(1-d))
    if(h*255<=bytes[k+2])continue
    bytes[k+2]=byte(h)
    bytes[k+3]=byte(tone+.16*h-.29*d*d+.075*(dx-dz)/r+.14*(bytes[k+1]/255-.5))
  }
}
