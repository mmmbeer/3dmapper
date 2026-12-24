// Resolve geometry in logical map units. Control points bound the entire
// curve, including the parts a line between its endpoints would miss.
export function maskGeometry(mask,matrix){
  const {outline}=mask
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  const plate=[]
  function point(x,y){
    const u=matrix.a*x+matrix.c*y+matrix.e,v=matrix.b*x+matrix.d*y+matrix.f
    x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v)
    plate.push(u,v)
  }
  function points(...args){
    for(let i=0;i<args.length;i+=2)point(args[i],args[i+1])
  }
  if(typeof outline==='function'){
    const local=new Path2D()
    outline(local)
    mask.path=new Path2D()
    mask.path.rect(0,0,mask.width,mask.height)
    mask.path.addPath(local,matrix)
    outline({moveTo:point,lineTo:point,bezierCurveTo:points,quadraticCurveTo:points,
      ellipse(x,y,w,h){
        const r=Math.max(w,h)
        points(x-r,y-r,x+r,y-r,x+r,y+r,x-r,y+r)
      }})
  }else{
    for(let i=0;i<outline.length;i+=2)point(outline[i],outline[i+1])
    mask.plate=plate
  }
  return {x0,x1,y0,y1}
}

// The outermost possible paint extent of each family of settlement,
// including tall flags, windmill sails and the wall around a keep.
export function settlementBounds({x,y,scale,place:{size,type}},style){
  const city=type==='City',large=city||type==='Castle'||type==='Fort'||type==='Town'
  let w=18,h=31,b=8,k=size/32*(city?1.36:large?1.16:type==='Village'?.9:.54)
  if((large||type==='Village')&&style!=='watercolor'&&style!=='ink'){
    k=Math.max(.7,Math.min(1.72,size/34))*(city?1.12:type==='Village'?.68:1)
    if(['survey','hexcrawl','portolan','moonlight'].includes(style))w=h=b=18
    else {w=large?24:13;h=large?47:32}
  }else if(large){w=23;h=45}
  k*=scale
  return {x0:x-w*k-2,x1:x+w*k+2,y0:y-h*k-2,y1:y+b*k+2}
}
