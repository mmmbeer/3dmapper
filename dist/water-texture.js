import * as T from './lib/three.module.min.js'

// A seamless, mipmapped slope field. Build once, then sample at different
// scales and headings in all three water shaders. No frame-time uploads.
let texture
export function ripples(){
  if(texture)return texture
  const size=256,field=new Float32Array(size*size)
  let seed=74891
  const fade=t=>t*t*(3-2*t)
  for(let n=8;n<=128;n*=2){
    const nodes=new Float32Array(n*n)
    for(let k=0;k<nodes.length;k++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      nodes[k]=seed/4294967296-.5
    }
    const gain=(8/n)**.82
    for(let j=0;j<size;j++){
      const y=j*n/size,row=Math.floor(y),a=row*n,b=((row+1)%n)*n,v=fade(y-row)
      for(let i=0;i<size;i++){
        const x=i*n/size,l=Math.floor(x),r=(l+1)%n,u=fade(x-l)
        field[j*size+i]+=gain*((1-v)*(nodes[a+l]*(1-u)+nodes[a+r]*u)+v*(nodes[b+l]*(1-u)+nodes[b+r]*u))
      }
    }
  }
  const data=new Uint8ClampedArray(size*size*4)
  for(let k=0;k<field.length;k++){
    const row=k&~255
    data[4*k]=128+1250*(field[row+((k+1)&255)]-field[row+((k-1)&255)])
    data[4*k+1]=128+1250*(field[(k+size)&65535]-field[(k-size)&65535])
    data[4*k+2]=128+211*field[k]
    data[4*k+3]=255
  }
  texture=new T.DataTexture(new Uint8Array(data.buffer),size,size)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}
