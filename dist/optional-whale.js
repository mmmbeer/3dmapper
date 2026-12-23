// Load the separately supplied whale only when local scenery is enabled.
const local=typeof location==='undefined'
let pack
if(local||new URLSearchParams(location.search).get('models')==='1'){
  try{
    pack=await import('./whale-model.js')
  }catch(error){
    if(local&&error.code!=='ERR_MODULE_NOT_FOUND')throw error
    if(!local)console.warn('Optional whale unavailable',error)
  }
}
export const drawWhale=pack?.drawWhale
export const whaleTriangles=pack?.whaleTriangles??0
// Packs predating the resize draw at their original size.
export const whaleScale=pack?.whaleScale??1
