export function line(c,points,color,w=1,fill){
  c.beginPath()
  for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
  if(fill){c.fillStyle=fill;c.fill()}
  if(color){c.lineWidth=w;c.strokeStyle=color;c.stroke()}
}
export function oval(c,x,y,a,b,fill,color,w=1){
  c.beginPath()
  c.ellipse(x,y,a,b,0,0,Math.PI*2)
  if(fill){c.fillStyle=fill;c.fill()}
  if(color){c.lineWidth=w;c.strokeStyle=color;c.stroke()}
}
export function trace(c,points,closed=false){
  let drawing=false
  for(const p of points){
    if(!closed&&!p.visible){drawing=false;continue}
    if(drawing)c.lineTo(p.x,p.y)
    else c.moveTo(p.x,p.y)
    drawing=true
  }
  if(closed)c.closePath()
}
export function stroke(c,color,w){
  c.strokeStyle=color;c.lineWidth=w;c.stroke()
}
