import {overlapsCrater} from './feature-clearance.js'
import {inSite} from './outlines.js'
import {isStronghold,settlementSizes,siteFloor} from './biomes.js'

// Used for hover, touch positioning and commit. Only the caller commits
// the proposed site. Reroll attempts never change the saved variant.
export function placement(map,land,p,type,walls,carve=false,level=false){
  const old=map.villages.find(v=>inSite(v,p))
  const center=old?old.slice(0,2):p,r=settlementSizes[type]
  const reject=reason=>({center,reason})
  if(isStronghold(type)){
    if(old?.[5]&&!isStronghold(old[2]))return reject('Choose open ground outside the painted town')
    walls=true
  }
  if(!old&&map.villages.length>=800)return reject('Settlement limit reached')
  if(Math.max(...center.map(Math.abs))>Math.min(30,31.65-r))return reject('Too close to the map edge')
  if(!old?.[5]&&overlapsCrater(map,center,r))return reject('Choose ground outside the crater')
  if(!old?.[5]&&(land.elevation(...center)<siteFloor||land.onRiver(...center)))return reject('Choose higher, dry ground')
  if(!old?.[5]&&map.villages.some(v=>v!==old&&inSite(v,center,r+.08)))return reject('Too close to another settlement')
  const site=[...center,type,walls]
  const changeLevel=old&&!old[6]?.valley&&!!old[6]?.level!==level
  const repeat=old&&!changeLevel&&(old[2]??'Village')===type&&(old[3]??false)===walls
  const keepLevel=level&&old?.[6]?.level
  if(old?.[4]||keepLevel)site.push(old[4])
  if(old?.[5]||old?.[6]?.valley||keepLevel){
    site.push(old[5])
    if(old[6]){
      const meta={...old[6],cores:repeat||old[2]!==type?[]:old[6].cores}
      if(!level)delete meta.level
      site.push(meta)
    }
  }
  for(let i=0;i<(repeat?4:1);i++){
    if(repeat)site[4]=(site[4]??0)%2147483646+1
    const plan=land.previewSite(site,old,undefined,carve,level)
    if(plan)return {site,old,repeat,center,plan}
  }
  return reject(!level?'Needs more dry ground. Try Level terrain':carve?'Try a wider area away from water':'Needs level ground. Try Carve valley')
}
