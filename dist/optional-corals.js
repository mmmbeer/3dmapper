// The default editor builds the colonies from primitives. Scans are optional.
const local=typeof location==='undefined'
let scans
if(local||new URLSearchParams(location.search).get('models')==='1'){
  try{
    scans=(await import('./coral-scans.js')).corals
  }catch(error){
    if(local&&error.code!=='ERR_MODULE_NOT_FOUND')throw error
    if(!local)console.warn('Optional coral scans unavailable',error)
  }
}
export const corals=scans??['Finger','Staghorn','Branch','Plate','Dome'].map(name=>({name:name+' coral'}))
export const hasScans=!!scans
