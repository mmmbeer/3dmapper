// The public editor paints roads and builds gates procedurally.
// Enable additional local meshes with ?models=1 when you have the packs.
const local=typeof location==='undefined'
const requested=local||new URLSearchParams(location.search).get('models')==='1'
let kit={}
if(requested){
  try{
    kit=(await import('./paving-kit.js?v=20')).kit
  }catch(error){
    if(local&&error.code!=='ERR_MODULE_NOT_FOUND')throw error
    if(!local)console.warn('Optional paving unavailable',error)
  }
}
export {kit}
