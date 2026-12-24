import * as T from './lib/three.module.min.js'

function union(a,b){
  if(!a)return b
  if(!b)return a
  const left=Math.min(a.left,b.left),top=Math.min(a.top,b.top)
  return {left,top,width:Math.max(a.left+a.width,b.left+b.width)-left,
    height:Math.max(a.top+a.height,b.top+b.height)-top}
}
function rect(p){
  if(!p)return
  const {left,top,width,height}=p
  return {left,top,width,height}
}

// Compare the two already-read route masks in map coordinates. Ignore
// transparent padding even when adding a road changes the crop origin.
export function changedRoutes(a,b){
  if(a===b)return
  if(!a||!b)return rect(a??b)
  const box=union(a,b)
  if(box.width*box.height>2000000||!a.data.buffer||!b.data.buffer)return box
  const old=new Uint32Array(a.data.buffer,a.data.byteOffset,a.data.length/4)
  const next=new Uint32Array(b.data.buffer,b.data.byteOffset,b.data.length/4)
  let left=Infinity,right=-1,top=Infinity,bottom=-1
  // Most inland edits keep the crop. Only the first and last changed
  // pixel on each row can expand the upload rectangle.
  const aligned=a.left===b.left&&a.top===b.top&&a.width===b.width&&a.height===b.height
  for(let y=box.top;y<box.top+box.height;y++){
    if(aligned){
      const row=(y-box.top)*box.width
      let lo=0,hi=box.width-1
      while(lo<=hi&&old[row+lo]===next[row+lo])lo++
      if(lo>hi)continue
      while(hi>lo&&old[row+hi]===next[row+hi])hi--
      left=Math.min(left,box.left+lo);right=Math.max(right,box.left+hi)
      top=Math.min(top,y);bottom=y
      continue
    }
    const i=(y-a.top)*a.width-a.left,j=(y-b.top)*b.width-b.left
    const endA=y>=a.top&&y<a.top+a.height?a.left+a.width:0
    const endB=y>=b.top&&y<b.top+b.height?b.left+b.width:0
    const end=Math.max(endA,endB)
    for(let x=box.left;x<end;x++){
      const u=x>=a.left&&x<endA?old[i+x]:0
      const v=x>=b.left&&x<endB?next[j+x]:0
      if(u===v)continue
      left=Math.min(left,x);right=Math.max(right,x)
      top=Math.min(top,y);bottom=y
    }
  }
  if(right>=0)return {left,top,width:right-left+1,height:bottom-top+1}
}

// Only the base roads, rivers and lakes belong to the placement mask.
// Track the later paint separately, including the ends of lava and deltas.
export function overlayBounds(size,plan,channels,flows){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  function add(x,z,r=.06){
    left=Math.min(left,x-r);right=Math.max(right,x+r)
    top=Math.min(top,z-r);bottom=Math.max(bottom,z+r)
  }
  function line(points){
    if(points)for(const [x,z] of points)add(x,z)
  }
  for(const lane of plan.lanes)line(lane)
  for(const {center,r} of plan.plazas)add(...center,r)
  for(const track of plan.tracks)line(track)
  for(const f of plan.fields){
    line(f.poly);line(f.rows);line(f.drive);line(f.yard);line(f.gate?.approach)
    for(const edge of f.edges)line(edge.points)
  }
  for(const c of channels){
    const mouth=c.outlet??c.lakeMouth
    if(!mouth)continue
    const p=c.samples.at(mouth.reverse?0:-1)
    add(p.x,p.z,mouth.reach+1.75*p.width)
  }
  for(const flow of flows)for(const p of flow){
    add(p.x,p.z,.42)
    if(p.contact)add(p.contact.x,p.contact.z,.42)
  }
  const scale=size/64
  left=Math.max(0,Math.floor((left+32)*scale)-2)
  top=Math.max(0,Math.floor((top+32)*scale)-2)
  right=Math.min(size,Math.ceil((right+32)*scale)+2)
  bottom=Math.min(size,Math.ceil((bottom+32)*scale)+2)
  if(right>left&&bottom>top)return {left,top,width:right-left,height:bottom-top}
}

export function routeAtlas(texture,ctx){
  const canvas=texture.image,size=canvas.width
  let base,image,overlays,dirty,ready=false,partial,patch
  texture.onUpdate=()=>{ready=true}
  function clear(area){
    if(!area)return
    ctx.setTransform(1,0,0,1,0,0)
    ctx.clearRect(area.left,area.top,area.width,area.height)
  }
  function begin(placesOnly=false){
    // A second worker request may supersede an unfinished layout.
    // Accumulate all affected regions until a complete frame commits.
    if(placesOnly){
      clear(overlays)
      if(base&&overlays){
        ctx.putImageData(image,base.left,base.top,
          overlays.left-base.left,overlays.top-base.top,overlays.width,overlays.height)
      }
    }else clear(union(base,overlays))
    dirty=union(dirty,overlays)
    overlays=undefined
    ctx.setTransform(size/64,0,0,size/64,size/2,size/2)
    ctx.lineCap=ctx.lineJoin='round'
  }
  function capture(mask){
    const {pixels}=mask
    image=mask.image
    mask.changes=changedRoutes(base,pixels)??null
    dirty=union(dirty,mask.changes)
    base=pixels
  }
  function commit(plan,channels,flows){
    overlays=overlayBounds(size,plan,channels,flows)
    dirty=union(dirty,overlays)
    if(!dirty)return
    const area=dirty
    dirty=undefined
    if(!ready||area.width*area.height>size*size*.4){
      texture.needsUpdate=true
      ready=false
      partial=undefined
    }else partial=union(partial,area)
  }
  function upload(renderer){
    if(!partial)return
    const {left,top,width,height}=partial
    partial=undefined
    // Copy only the changed texels. Three flips the source, then builds
    // mipmaps on the original texture shared by ground, water and currents.
    patch??=new T.CanvasTexture(document.createElement('canvas'))
    const tile=patch.image
    if(tile.width!==width)tile.width=width
    if(tile.height!==height)tile.height=height
    const pen=tile.getContext('2d')
    pen.globalCompositeOperation='copy'
    pen.drawImage(canvas,left,top,width,height,0,0,width,height)
    // Three r180 binds the destination on unit zero but skips switching
    // units when it is already bound there. The last draw may have sampled
    // a much smaller soil or shadow texture on another active unit.
    renderer.state.activeTexture(renderer.getContext().TEXTURE0)
    renderer.copyTextureToTexture(patch,texture,null,new T.Vector2(left,size-top-height))
  }
  return {begin,capture,commit,upload}
}
