// Run node tools/brush-masks.cjs with sharp installed. Bake the brush grain
// once so scrolling a palette or moving the pointer needs no noise filters.
const sharp = require('sharp')
const path = require('node:path')

const clamp = t => Math.min(1, Math.max(0, t))
const ease = t => t * t * (3 - 2 * t)
const mix = (a,b,t) => a + (b - a) * t

function noise(x,y,seed) {
  const i = Math.floor(x), j = Math.floor(y)
  const u = ease(x-i), v = ease(y-j)
  function sample(a,b) {
    let n = Math.imul(a,374761393) + Math.imul(b,668265263) + seed
    n = Math.imul(n ^ (n >>> 13),1274126177)
    return (n ^ (n >>> 16)) / 2147483648
  }
  return mix(mix(sample(i,j),sample(i+1,j),u),mix(sample(i,j+1),sample(i+1,j+1),u),v)
}

// Bend groups of fine parallel bristles along a wider, wandering stroke.
// The outermost tips taper to transparent. Leave the entire center opaque.
function edge(along,depth,size,seed,end=false) {
  if (depth >= size) return 1
  const u = along / size, d = depth / size
  const bend = .19*noise(u*.45,0,seed) + .07*noise(u*1.3,1,seed)
  const grain = (d - bend) * size
  const fibers = end
    ? .23*noise(along*.36,d,seed) + .16*noise(along*.98,d*2,seed)
    : .21*noise(u*.72,grain*.45,seed) + .19*noise(u*1.1,grain*1.08,seed)
  const paint = ease(clamp(.5 + (d - .49 - bend + fibers)*2.3))
  const fade = ease(clamp((d-.04)/.9))
  return mix(fade,paint,.79) * ease(clamp(d*4)) + (1-paint)*.79*ease(clamp(5*d-4))
}

// Each pass has its own axis. Vary the length of the bristles across the
// brush and curve them together, so the tips follow the direction of travel.
function dab(x,y,[x0,y0,x1,y1,radius,opacity],seed) {
  const u=x1-x0, v=y1-y0, length=Math.hypot(u,v)
  const along=((x-x0)*u+(y-y0)*v)/length
  const across=((y-y0)*u-(x-x0)*v)/length
  if (along<0 || along>length || Math.abs(across)>radius*1.25) return 0
  const t=along/length
  const fiber=across-radius*(.13*noise(t*2,3,seed)+.06*noise(t*5,7,seed))
  const side=Math.abs(fiber)/radius
  const bristles=.55*noise(fiber*.24,0,seed)+.45*noise(fiber*1.3,1,seed)
  const tip=Math.min(along,length-along)/Math.min(length*.24,radius*1.6)
  const cover=Math.min((1-side)*2.8,tip-.15*side*side)
  return opacity*ease(clamp(cover+bristles*.77))*ease(clamp(tip*4))*
    (.91+.09*noise(fiber*.75,t*3,seed))
}

// Broad crossing sweeps give the scene and the caption a common silhouette.
// The sky uses just the alpha channel. The caption also shows the pigment.
const wash=[
  [10,26,220,62,26,.86,4], [40,55,235,13,18,.83,8],
  [145,20,423,43,22,.85,2], [345,47,515,13,17,.72,9],
  [296,24,521,61,25,.93,-3], [420,84,530,41,20,.81,4],
  [15,71,170,34,32,.95,1], [358,51,519,103,28,.93,-4],
  [4,49,171,115,23,.77,6], [14,111,177,57,26,.96,-5],
  [31,83,216,127,17,.81,2], [157,97,337,123,15,.82,-4],
  [259,127,479,87,20,.83,6], [371,94,510,122,15,.89,-2],
  [38,133,207,81,12,.7,5], [380,125,524,73,13,.74,3],
  [8,95,114,54,6,.58,10], [395,78,521,110,7,.6,8],
  [65,103,303,55,23,.58,-3], [245,54,442,96,24,.54,2]
]

// Preserve one continuous center line beneath the shorter overlapping strokes.
const meter=[
  [1,15,70,5,5,.97], [32,6,114,16,5,.88], [80,15,156,6,5,.91],
  [108,5,202,15,5,.98], [168,16,241,6,5,.93], [207,7,312,16,5,.98],
  [274,15,361,5,5,.97], [331,6,409,15,5,.88], [371,15,407,5,4,.86]
]

// Break up long panel edges with shorter strokes in local edge coordinates.
// The spacing bounds each pixel to at most two additional passes.
function panelEdge(along,depth,size,seed) {
  if(depth>=size) return 1
  let a=edge(along,depth,size,seed)*ease(clamp(depth/(size*.82)))
  const step=size*2.7, index=Math.floor(along/step)
  for(let i=index-1;i<=index;i++){
    const x=i*step, slope=noise(i,0,seed)
    const outer=size*(.32+.09*noise(i,2,seed)), inner=size*.96
    const pass=[x,slope>0?outer:inner,x+step*(1.7+.26*slope),slope>0?inner:outer,size*.32,.87]
    a+=(1-a)*dab(along,depth,pass,seed+119*i)
  }
  return a*ease(clamp(depth/(size*.16)))
}

async function mask(name,w,h,sx,sy,seed) {
  const panel = ['header','panel','palette','controls'].includes(name)
  const rim = panel ? panelEdge : edge
  const width = w*2, height = h*2
  const data = Buffer.alloc(width*height*4,255)
  for (let j=0; j<height; j++) {
    for (let i=0; i<width; i++) {
      const x=(i+.5)/2, y=(j+.5)/2
      const dx=Math.min(x,w-x), dy=Math.min(y,h-y)
      let a
      if (name==='header') {
        a=panelEdge(x,h-y,sy,seed)
      } else if (name==='dial') {
        a=edge(36*Math.atan2(y-36,x-36),36-Math.hypot(x-36,y-36),sx,seed)
      } else {
        const horizontal=rim(x,dy,sy,seed+(y<h/2?0:28541))
        const vertical=rim(y,dx,sx,seed+(x<w/2?7547:49321),!panel)
        const corner=clamp((dx/sx+dy/sy-.94)*1.55)
        a=horizontal*vertical*ease(corner)
      }
      const k=(j*width+i)*4
      if (name==='wash'||name==='meter') {
        const scene=name==='wash'
        const passes=scene?wash:meter
        // Pull back the base at the perimeter to expose individual tips.
        a*=ease(clamp(dx/(scene?57:18)))*ease(clamp(dy/(scene?27:7)))
        let pigment=0
        for(let n=0;n<passes.length;n++){
          const pass=passes[n]
          const ink=dab(x,y,pass,seed+n*4181)
          a+=ink*(1-a)
          if(scene) pigment=mix(pigment,pass[6],ink)
        }
        a*=ease(clamp(Math.min(dx,dy)/(scene?5:1.5)))
        if(scene){
          pigment=Math.round(pigment/2)*2
          data[k]=21+pigment*.7
          data[k+1]=39+pigment
          data[k+2]=58+pigment*1.3
        }
      }
      data[k+3]=Math.round(255*clamp(a))
    }
  }
  await sharp(data,{raw:{width,height,channels:4}}).webp({lossless:true})
    .toFile(path.join(__dirname,'../dist/brush-'+name+'.webp'))
}

mask('palette',280,640,26,23,83)
mask('panel',300,230,24,23,397)
mask('header',1400,94,1,27,28732)
mask('controls',64,190,17,18,773)
mask('dial',72,72,13,953)
mask('stroke',112,46,14,10,3141)
mask('wash',530,138,64,33,721)
mask('meter',410,22,21,12,1093)
