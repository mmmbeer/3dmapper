import {styles} from './roads.js'
import {brushNames} from './biomes.js'

export const tools=['Terrain','Road','River','Places','Erase','Move','Label']

// Only new strokes use these defaults. Lake capacity and the reference
// widths for surface previews and percentages stay on the original scale.
export const brushRoadWidths=Object.fromEntries(Object.entries(styles).map(([k,s])=>[k,s.width/2]))
export const brushRiverWidth=.16

export function toolState(session){
  const mode={
    regionPaint:false,townPaint:false,levelTerrain:true,carveValley:true,
    line:{kind:'canyon',width:2,strength:2,flip:false},removeLine:false,
    category:'Land',peakLevel:0,flowLimit:0,landscapeLevels:{},featureFamily:'',settlement:'Village',walls:false,placeMode:'build',ruralKind:'Farm',
    roadKind:'dirt',routing:true,resurfacing:false,spring:false,valley:true,
    tool:'Terrain',removeFeature:false,biome:0,radius:0,erasing:'Paths',
    widths:{Road:brushRoadWidths.dirt,River:brushRiverWidth},segmentBrush:false
  }
  function moving(){return mode.tool==='Places'&&mode.placeMode==='move'}
  function farming(){return mode.tool==='Places'&&mode.placeMode==='farms'}
  function towns(){return mode.tool==='Places'&&mode.placeMode==='build'}
  function regionMode(){
    return towns()?(mode.townPaint||!!session.drag?.autoRegion):farming()&&mode.regionPaint&&['Field','Orchard'].includes(mode.ruralKind)
  }
  const terrainName=id=>mode.category==='Features'?({2:'Hill',3:'Mountain'})[id]??brushNames[id]:brushNames[id]
  const clearingForest=()=>mode.tool==='Erase'&&mode.erasing==='Forest'
  const groundBrush=()=>mode.tool==='Terrain'&&mode.category!=='Lines'||mode.tool==='Erase'&&(mode.erasing==='Terrain'||clearingForest())
  const brushId=()=>mode.tool==='Erase'?(clearingForest()?1:7):mode.biome
  const brushLayer=()=>mode.tool==='Terrain'?mode.category:clearingForest()?'Features':'Erase'
  const removing=()=>clearingForest()||mode.tool==='Terrain'&&(mode.category==='Features'||mode.biome===51)&&mode.removeFeature
  const segmentMode=()=>mode.segmentBrush&&brushLayer()==='Features'&&![22,51].includes(brushId())
  return Object.assign(mode,{clearingForest,groundBrush,brushId,brushLayer,removing,moving,farming,towns,regionMode,terrainName,segmentMode})
}
