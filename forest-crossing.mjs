// A mountain range, dense taiga, two roads and a river-fed lake.
// Painting at the crossing can move the bridge or redirect the river.
import {generate,brush,key} from './dist/world.js'
import {editCell,paintCell} from './dist/layers.js'

export function forestCrossing(){
  const w=generate(931,'blank')
  for(const [q,r] of brush(0,0,10)){
    const k=key(q,r)
    w.cells[k]=0
    if(r===-1||r===-2)w.cells[k]=3
    else if((q+2*r)%3!==0)paintCell(w,k,editCell(w,k,25,false,'Land'))
  }
  w.paths=[
    {type:'Road',kind:'dirt',width:.3,points:[[-12,-6],[0,0],[12,5]]},
    {type:'Road',kind:'dirt',width:.3,points:[[-8,-11],[-4,2],[-7,12]]},
    {type:'River',linear:true,width:.32,points:[[0,-5],[.3,1],[.5,17]]}
  ]
  return w
}
