// A marsh behind a low spillway and a second island with seven towns.
// Trace the river on the original island so both versions edit the same map.
export function lakeTowns(land,w,brush,key,center){
  for(const p of brush(0,0,5))w.cells[key(...p)]=0
  for(const k of ['-1,-2','0,-2','1,-2','2,-2'])w.cells[k]=3
  for(const p of brush(0,0,2))if(p[1]>-2&&key(...p)!=='0,2')w.cells[key(...p)]=2
  for(const k of ['0,0','1,0','0,1'])w.cells[k]=6
  land.ground(w)
  w.paths.push({type:'River',width:.32,linear:true,points:land.trace([-.3,-3])})
  for(const p of brush(11,0,5))w.cells[key(...p)]=0
  w.villages=brush(0,0,1).map(([q,r])=>[...center(11+3*q,3*r),'Town',false])
}
