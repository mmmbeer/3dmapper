// Load the baked poses only for local tests or an opt-in scenery install.
const local=typeof location==='undefined'
let pack
if(local||new URLSearchParams(location.search).get('models')==='1'){
  try{
    pack=await import('./creature-models.js')
  }catch(error){
    if(local&&error.code!=='ERR_MODULE_NOT_FOUND')throw error
    if(!local)console.warn('Optional creature pack unavailable',error)
  }
}
export const hasCreatures=!!(pack?.dragon&&pack?.kraken&&pack?.shark)
export const {dragon,kraken,shark}=pack??{}
