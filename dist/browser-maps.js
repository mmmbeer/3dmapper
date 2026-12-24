import {validate} from './world.js'
import {fillShelf} from './shelf.js'

// Keep the catalog lightweight. Only opening a map reads its full snapshot.
function connect(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('hexgrove.maps',1)
    let blocked=false
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('catalog',{keyPath:'key'})
      request.result.createObjectStore('maps')
    }
    request.onblocked=()=>{
      blocked=true
      reject(new DOMException('Close other Hexgrove tabs and try again.','BlockedError'))
    }
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const db=request.result
      db.onversionchange=()=>db.close()
      if(blocked)db.close()
      else resolve(db)
    }
  })
}

async function transaction(mode,run){
  const db=await connect()
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['catalog','maps'],mode)
      let result
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(tx.error??new DOMException('Transaction aborted','AbortError'))
      run(tx.objectStore('catalog'),tx.objectStore('maps'),value=>{result=value})
    })
  }finally{db.close()}
}

export const mapKey=name=>name.trim().normalize().toLowerCase()

export async function listMaps(){
  const entries=await transaction('readonly',(catalog,maps,done)=>{
    const request=catalog.getAll()
    request.onsuccess=()=>done(request.result)
  })
  return entries.sort((a,b)=>b.updated-a.updated)
}

// Check the revision in the same transaction as the write. A second tab
// can change a copy while the user is reading a confirmation.
function change(key,expected,entry,snapshot){
  return transaction('readwrite',(catalog,maps,done)=>{
    const request=catalog.get(key)
    request.onsuccess=()=>{
      if(request.result?.revision!==expected?.revision)return done(false)
      if(entry){
        catalog.put(entry)
        maps.put(snapshot,key)
      }else{
        catalog.delete(key)
        maps.delete(key)
      }
      done(true)
    }
  })
}

export function saveMap(name,snapshot,expected){
  name=name.trim()
  if(!name||name.length>50)throw new RangeError('Invalid map name')
  const key=mapKey(name)
  const map=JSON.parse(snapshot)
  map.name=name
  const data=JSON.stringify(validate(map))
  const entry={key,name,updated:Date.now(),revision:crypto.randomUUID()}
  return change(key,expected,entry,data)
}

export function deleteMap(entry){
  return change(entry.key,entry)
}

export async function readMap(entry){
  const data=await transaction('readonly',(catalog,maps,done)=>{
    const request=catalog.get(entry.key)
    request.onsuccess=()=>{
      if(request.result?.revision!==entry.revision)return done(null)
      const snapshot=maps.get(entry.key)
      snapshot.onsuccess=()=>done(snapshot.result)
    }
  })
  if(data===null)return null
  return fillShelf(validate(JSON.parse(data)))
}
