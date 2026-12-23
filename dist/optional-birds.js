// Match the paving kit. A default browser session never requests local assets.
const local=typeof location==='undefined'
let birds={}
if(local||new URLSearchParams(location.search).get('models')==='1'){
  try{
    birds=await import('./bird-models.js')
  }catch(error){
    if(local&&error.code!=='ERR_MODULE_NOT_FOUND')throw error
    if(!local)console.warn('Optional bird pack unavailable',error)
  }
}
export {birds}
