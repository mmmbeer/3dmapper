import {styles} from './roads.js'
import {isStronghold,brushNames} from './biomes.js'

export const tools=['Terrain','Road','River','Places','Erase','Move','Label']

// Only new strokes use these defaults. Lake capacity and the reference
// widths for surface previews and percentages stay on the original scale.
export const brushRoadWidths=Object.fromEntries(Object.entries(styles).map(([k,s])=>[k,s.width/2]))
export const brushRiverWidth=.16

export function toolState(session){
  const mode={
    regionPaint:false,townPaint:false,levelTerrain:true,carveValley:true,
    category:'Land',peakLevel:0,settlement:'Village',walls:false,placeMode:'build',ruralKind:'Farm',
    roadKind:'dirt',routing:true,resurfacing:false,spring:false,valley:true,
    tool:'Terrain',removeFeature:false,biome:0,radius:0,erasing:'Paths',
    widths:{Road:brushRoadWidths.dirt,River:brushRiverWidth},segmentBrush:false
  }
  function moving(){return mode.tool==='Places'&&mode.placeMode==='move'}
  function farming(){return mode.tool==='Places'&&mode.placeMode==='farms'}
  function towns(){return mode.tool==='Places'&&mode.placeMode==='build'}
  function regionMode(){
    return towns()?!isStronghold(mode.settlement)&&(mode.townPaint||!!session.drag?.autoRegion):farming()&&mode.regionPaint&&['Field','Orchard'].includes(mode.ruralKind)
  }
  const terrainName=id=>mode.category==='Features'?({2:'Hill',3:'Mountain'})[id]??brushNames[id]:brushNames[id]
  const segmentMode=()=>mode.tool==='Terrain'&&mode.category==='Features'&&mode.segmentBrush&&mode.biome!==22
  return Object.assign(mode,{moving,farming,towns,regionMode,terrainName,segmentMode})
}
