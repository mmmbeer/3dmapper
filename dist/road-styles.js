// Multipliers on grade, steering, rough ground and local variations in cost.
// Wide roads favor long sightlines. Walkers can take short, steep bends.
export const styles={
  dirt:{name:'Dirt road',width:.18,slope:8,turn:.38,rough:.8,wander:.64,colors:['#805132','#bc8657','#dba569']},
  stone:{name:'Cobblestone',width:.25,slope:12,turn:1.15,rough:1.25,wander:.28,colors:['#514747','#95877b','#e0d7bc']},
  cart:{name:'Cart track',width:.20,slope:10,turn:.6,rough:1,wander:.53,colors:['#79502f','#dab16d','#ad8047']},
  trail:{name:'Footpath',width:.10,slope:3,turn:.14,rough:.23,wander:1.15,colors:['#765033','#a77d4b','#d7a467']},
  gravel:{name:'Gravel',width:.22,slope:9,turn:.83,rough:.95,wander:.45,colors:['#69594a','#a89a84','#d6c6a7']},
  snow:{name:'Snow cobble',width:.25,slope:13,turn:1.2,rough:1.32,wander:.23,colors:['#615958','#a39d9d','#fffefa']}
}
// Paint all shoulders before the surfaces, so no outer stroke cuts across
// another road at a junction. Use the same renderer for the palette samples.
export function drawRoads(ctx,net){
  const lines=net.strokes.map(s=>{
    const path=new Path2D()
    path.moveTo(s.samples[0].x,s.samples[0].z)
    for(const v of s.samples)path.lineTo(v.x,v.z)
    return {...s,line:path}
  }).sort((a,b)=>a.width-b.width)
  ctx.save()
  ctx.lineJoin=ctx.lineCap='round'
  ctx.setLineDash([])
  function paint(s,mult,c){
    ctx.lineWidth=s.width*mult
    ctx.strokeStyle=c
    ctx.stroke(s.line)
  }
  for(const [index,mult] of [1.34,.96,.70].entries()){
    ctx.globalAlpha=[.22,.42,.77][index]
    for(const s of lines)paint(s,mult,styles[s.kind].colors[index])
    for(const {p,width,kind} of net.junctions){
      ctx.fillStyle=styles[kind].colors[index]
      ctx.beginPath();ctx.arc(...p,width*mult*.66,0,2*Math.PI);ctx.fill()
    }
  }
  ctx.globalAlpha=.72
  for(const s of lines){
    if(s.kind==='cart'){
      paint(s,.74,'#ffe0a1')
      paint(s,.32,'#9e924c')
      paint(s,.16,'#ac9f58')
    }
    if(s.kind==='gravel'){
      paint(s,.56,'#c0ae94')
    }
    if(s.kind==='stone'||s.kind==='snow'){
      paint(s,.76,s.kind==='snow'?'#f5f3ed':'#c1b6a5')
    }
    if(s.kind==='trail')paint(s,.46,'#d59d62')
  }
  ctx.restore()
}

// Replace just the surface. Preserve the exact centerline and width,
// including on curved strokes saved before road types were introduced.
export function resurface(paths,road,kind){
  const i=paths.indexOf(road?.path)
  if(i<0||road.path.type!=='Road'||!Object.hasOwn(styles,kind)||(road.path.kind??'dirt')===kind)return false
  paths[i]={...road.path,kind}
  return true
}
