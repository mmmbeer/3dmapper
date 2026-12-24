import test from 'node:test'
import assert from 'node:assert/strict'
import {generate} from './dist/world.js'
import {listMaps,mapKey,readMap,saveMap,deleteMap} from './dist/browser-maps.js'

// Model request order and transaction completion without a browser dependency.
function database(t){
  const stores={},db={
    createObjectStore(name){stores[name]=new Map()},
    close(){},
    transaction(){
      const pending=[]
      function request(result){
        const req={result:structuredClone(result)}
        pending.push(req)
        return req
      }
      const tx={objectStore(name){
        const records=stores[name]
        return {
          get:key=>request(records.get(key)),
          getAll:()=>request([...records.values()]),
          put:(value,key=value.key)=>records.set(key,structuredClone(value)),
          delete:key=>records.delete(key)
        }
      }}
      queueMicrotask(()=>{
        for(const req of pending)req.onsuccess()
        tx.oncomplete()
      })
      return tx
    }
  }
  const original=globalThis.indexedDB
  t.after(()=>{if(original)globalThis.indexedDB=original;else delete globalThis.indexedDB})
  globalThis.indexedDB={open(){
    const req={result:db}
    queueMicrotask(()=>{
      if(!stores.maps)req.onupgradeneeded()
      req.onsuccess()
    })
    return req
  }}
  return stores
}

test('Named maps are independent snapshots and deleting one leaves the other intact',async t=>{
  const stores=database(t)
  const draft=generate(123,'blank')
  draft.hexMiles=120
  draft.atmosphere={clouds:false}
  const before=JSON.stringify(draft)
  assert.deepEqual(await listMaps(),[])
  assert.equal(await saveMap('  North  ',before),true)
  draft.hexMiles=20
  assert.equal(await saveMap('South',JSON.stringify(draft)),true)
  assert.equal(draft.name,'Untitled map')
  const entries=await listMaps()
  assert.equal(entries.length,2)
  const north=entries.find(e=>e.name==='North'),south=entries.find(e=>e.name==='South')
  assert.deepEqual(await readMap(north),{...JSON.parse(before),name:'North'})
  assert.equal((await readMap(south)).hexMiles,20)
  assert.equal(await deleteMap(north),true)
  assert.equal(stores.maps.has(north.key),false)
  assert.deepEqual(await listMaps(),[south])
  assert.equal(await readMap(north),null)
  assert.equal((await readMap(south)).name,'South')
})

test('Replacing a copy requires its current revision, including across deletion and recreation',async t=>{
  database(t)
  const data=JSON.stringify(generate(1,'blank'))
  assert.equal(mapKey('  SÛR '),mapKey('su\u0302r'))
  await saveMap('Island',data)
  const [old]=await listMaps()
  assert.equal(await saveMap('ISLAND',data),false)
  assert.equal(await saveMap('Island',data,old),true)
  assert.equal(await deleteMap(old),false)
  assert.equal(await readMap(old),null)
  const [current]=await listMaps()
  await deleteMap(current)
  await saveMap('Island',data)
  assert.equal(await saveMap('Island',data,current),false)
  assert.equal(await deleteMap(current),false)
  assert.equal((await listMaps()).length,1)
})

test('Invalid names and damaged data cannot replace a working map',async t=>{
  const stores=database(t),draft=JSON.stringify(generate(3,'blank'))
  assert.throws(()=>saveMap(' ',draft))
  assert.throws(()=>saveMap('a'.repeat(51),draft))
  await saveMap('Town',draft)
  const [entry]=await listMaps()
  assert.throws(()=>saveMap('Town','{}',entry))
  assert.equal((await readMap(entry)).seed,3)
  stores.maps.set(entry.key,'{}')
  await assert.rejects(readMap(entry))
  assert.equal(await deleteMap(entry),true)
})
