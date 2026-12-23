import {landscapeIds,landscapes} from './landscape-brushes.js'
import {townRadius,symbolScale} from './scale.js'
// IDs are part of the original map format. Append new brushes, never reorder.
// Surface tint, base level, routing cost, detail attempts and relief multiplier.
const profiles=[
 ['Grasslands','#91b760',.36,0,2],
 ['Forest','#508f48',.52,.52,17],
 ['Hills','#87b34e',.9,.21,4,.25],
 ['Mountains','#777989',1.08,1.5,0,1],
 ['Desert','#f0bf69',.38,.09,2],
 ['Snow','#e5f4ff',.39,.77,5],
 ['Marsh','#78a880',.21,1.8,8],
 ['Water','#237baa',-.39,1.25,0],
 ['Forested hills','#598c3f',.81,.72,15,.26],
 ['Desert hills','#df9950',.72,.36,4,.31],
 ['Alpine forest','#6e9691',1.03,.97,13,.44],
 ['Rainforest','#268358',.48,1.1,19],
 ['Tundra','#a4b598',.48,.32,8,.07],
 ['Floodplain','#99c563',.31,.47,8],
 ['Oasis','#eac36b',.38,.33,3],
 ['Cliffs','#878491',.5,2.2,6],
 ['Rocky shore','#888784',.27,.94,11],
 ['Tiny island','#9bcc62',-.32,.65,0],
 ['Deep water','#113e79',-.61,1.25,0],
 ['Shallows','#46d7cf',-.135,1.25,0],
 ['Coral reef','#37cbbd',-.16,1.25,0],
 ['Savanna','#c8be53',.39,.18,4],
 , // 22 is the volcano tool, never a saved base.
 ['Steppe','#b9b564',.43,.08,4,.04],
 ['Heath','#918462',.55,.31,8,.09],
 ['Taiga','#567e69',.62,.76,11,.09],
 ['Swamp','#436e54',.195,2.3,10],
 ['Badlands','#bf6947',.56,1.26,4],
 ['Plateau','#ac9c68',.83,.48,3],
 ['Dunes','#e9ad56',.42,.62,1],
 ['Glacier','#75cfe7',1.03,2.65,0],
 ['Beach','#ffdc92',.24,.28,1],
 ['Lava field','#574e54',.46,1.35,6,.12],
 ['Salt flats','#e6dbcc',.32,.23,0],
 ['Scrubland','#a99f52',.42,.26,9,.06]
]
// 35 through 51 are overlay tools. Ice is solid, so it participates in
// coastline and route planning without becoming navigable open water.
export const iceId=52
profiles[iceId]=['Ice','#91d8ef',.062,.68,0]
export const surfaces=profiles.map(([name,tint,level,cost,count,relief=0])=>({name,tint,level,cost,count,relief}))
export const biomes=surfaces.map(s=>s.name)
export const terrainFamilies={
  'Plains & scrub':[0,21,23,24,34],
  'Forests':[1,8,10,11,25],
  'Highlands':[2,3,28,15,32],
  'Drylands':[4,9,29,27,33],
  'Wetlands & shores':[6,26,13,31,16],
  'Cold regions':[12,5,30]
}
export const landBrushes=Object.values(terrainFamilies).flat()
export const groups={Land:landBrushes.filter(i=>![1,8,9,10].includes(i)),Features:[1,2,3,22,14,51,53,...landscapeIds],Coast:[7,18,19,20,17,iceId,51]}
export const brushNames=[...biomes]
brushNames[22]='Volcano'
brushNames[51]='Icebergs'
brushNames[53]='Kelp forest'
for(const id of landscapeIds)brushNames[id]=landscapes[id][1]
export const barren=id=>[27,29,30,31,32,33,iceId].includes(id)
export const wetland=id=>id===6||id===13||id===26
export const isWater=id=>id===7||id>=18&&id<=20
// The beach tint extends inland. Use elevation above still water for
// the square and all corners of a building, independent of that tint.
export const siteFloor=.072,lotFloor=.046
export const settlementSizes={
  get Village(){return townRadius(1.5)},
  get Town(){return townRadius(3.5)},
  get City(){return townRadius(7.5)},
  get Castle(){return .39*symbolScale},
  get Fort(){return .29*symbolScale}
}
export const isStronghold=type=>type==='Castle'||type==='Fort'
export const radiusOf=p=>settlementSizes[p[2]??'Village']
export const defaultRiver=.32
