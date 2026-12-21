import {furrows} from './parcels.js'
import {edging} from './edges.js'
import {offset} from './landmarks.js'

// Project the proposed layout onto the editor overlay. The preview never
// enters the 3D scene, the map history or image exports.
export function sketch(ctx,plan,project,scale){
  ctx.save()
  ctx.globalAlpha=.88
  ctx.lineJoin=ctx.lineCap='round'
  function line(points,ink,width,fill){
    ctx.beginPath()
    for(const p of points)ctx.lineTo(...project(...p))
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
    ctx.strokeStyle=ink;ctx.lineWidth=Math.max(.8,width*scale);ctx.stroke()
  }
  function dot(p,r,ink){
    ctx.fillStyle=ink
    ctx.beginPath()
    ctx.arc(...project(...p),Math.max(.65,r*scale),0,Math.PI*2)
    ctx.fill()
  }
  for(const field of plan.fields){
    const {poly,crop,trees,gate}=field
    line(poly,'#704e2a',.012,crop[0])
    if(field.yard)line(field.yard,'#adab61',.005,'#bfbc78')
    if(field.drive)line(field.drive,'#efc888',.023)
    for(const pair of furrows(field))line(pair,crop[1],.016)
    for(const {type,points} of field.edges)line(points,edging[type],type==='hedge'?.027:.015)
    if(gate){
      if(gate.approach)line(gate.approach,'#ffe1a5',.026)
      for(const post of [gate.left,gate.right])dot(post,.009,'#fff0bf')
    }
    for(const {p} of trees)dot(p,.028,'#38612d')
  }
  for(const path of [...plan.lanes,...plan.tracks]){
    line(path,'#715038',.042)
    line(path,'#ffe1a5',.026)
  }
  for(const {p,q} of plan.walls){
    if(q)line([p,q],'#e6e4dc',.048)
    else dot(p,.041,'#384761')
  }
  for(const {p,role,angle,halfW,halfD} of [...plan.lots,...plan.farms]){
    const corner=(u,v)=>offset(offset(p,-angle,u*halfW),Math.PI/2-angle,v*halfD)
    const roof=['keep','hall'].includes(role)?'#435777':'#c85d39'
    line([corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1)],'#fff1ca',.009,roof)
    if(role==='mill'){
      for(const a of [.72,2.29])line([offset(p,a,-.09),offset(p,a,.09)],'#fff6d8',.024)
    }
  }
  for(const {base,end,boat,angle,kind} of plan.ports){
    line([base,end],'#84512a',.077)
    line([base,end],'#edc584',.047)
    const len=kind==='river'?.058:.11
    line([offset(boat,angle,-len),offset(boat,angle,len)],'#583626',len*.65)
    dot(boat,len*.38,'#fff2d3')
  }
  ctx.restore()
}
