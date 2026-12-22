import {townRadius} from './scale.js'
// IDs are part of the original map format. Append new brushes, never reorder.
// Surface tint, base level, routing cost, detail attempts and relief multiplier.
const profiles=[
 ['Grasslands','#91b760',.36,0,2],
 ['Forest','#508f48',.52,.52,17],
 ['Hills','#87b34e',.9,.21,4,.25],
 ['Mountains','#777989',1.08,1.5,5,1],
 ['Desert','#f0bf69',.38,.09,2],
 ['Snow','#e1f1ff',.93,.77,5,.47],
 ['Marsh','#78a880',.21,1.8,8],
 ['Water','#237baa',-.39,1.25,0],
 ['Forested hills','#598c3f',.81,.72,15,.26],
 ['Desert hills','#df9950',.72,.36,4,.31],
 ['Alpine forest','#6e9691',1.03,.97,13,.44],
 ['Rainforest','#268358',.48,1.1,19],
 ['Tundra','#a4b598',.48,.32,8,.07],
 ['Floodplain','#99c563',.31,.47,8],
 ['Oasis','#eac36b',.38,.33,3],
 // Legacy painted coasts keep their original IDs and rendering.
 ['Cliffs','#878491',.5,2.2,6],
 ['Rocky shore','#888784',.27,.94,11],
 ['Tiny island','#9bcc62',-.32,.65,0],
 ['Deep water','#113e79',-.61,1.25,0],
 ['Shallows','#46d7cf',-.135,1.25,0],
 ['Coral reef','#37cbbd',-.16,1.25,0],
 ['Savanna','#c8be53',.39,.18,4]
]
export const surfaces=profiles.map(([name,tint,level,cost,count,relief=0])=>({name,tint,level,cost,count,relief}))
export const biomes=surfaces.map(s=>s.name)
export const groups={Land:[0,2,3,4,21,6,5],Features:[1,2,3,22,14],Coast:[7,18,19,20,17]}
export const brushNames=[...biomes,'Volcano']
export const isWater=id=>id===7||id>=18&&id<=20
// The beach tint extends inland. Use elevation above still water for
// the square and all corners of a building, independent of that tint.
export const siteFloor=.072,lotFloor=.046
export const settlementSizes={Village:townRadius(1.5),Town:townRadius(3.5),City:townRadius(7.5),Castle:.39,Fort:.29}
export const isStronghold=type=>type==='Castle'||type==='Fort'
export const radiusOf=p=>settlementSizes[p[2]??'Village']
export const defaultRiver=.32
