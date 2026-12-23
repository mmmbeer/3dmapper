import assert from 'node:assert/strict'
import {Worker as NodeWorker} from 'node:worker_threads'
import {Scene} from './dist/lib/three.module.min.js'
import {terrain} from './dist/terrain.js'

export function setup(t,preview){
  const sent=[],errors=[],updates=[]
  const ctx=new Proxy({getImageData(x,y,width,height){
    const data=new Uint8ClampedArray(width*height*4)
    for(let i=0;i<width*height;i+=31)data[i*4+2]=data[i*4+3]=255
    return {data}
  }},{get:(o,k)=>o[k]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  globalThis.Path2D=class{moveTo(){} lineTo(){}}
  // Exercise the real module and structured-clone protocol in a separate
  // thread, including browser-style initialization and transfers.
  globalThis.Worker=class{
    constructor(url){
      const source=`
        import {parentPort} from 'node:worker_threads'
        globalThis.self={postMessage:(value,transfer)=>parentPort.postMessage(value,transfer)}
        await import(${JSON.stringify(url.href)})
        parentPort.on('message',data=>self.onmessage({data}))`
      this.thread=new NodeWorker(new URL('data:text/javascript,'+encodeURIComponent(source)))
      t.after(()=>this.terminate())
      this.thread.on('message',data=>{
        if(data.ground)updates.push({floodVertices:data.floodPatch?.indices.length??data.flood?.level.length,
          vertices:data.ground.indices?.length,keepWaves:!!data.keepWaves,
          keptRoutes:!!data.keepRoutes&&!data.graph&&!data.channels&&!data.paths,keptFlood:!!data.keepFlood&&!data.flood})
        this.onmessage({data})
      })
      this.thread.on('error',error=>{errors.push(error);this.onerror(error)})
    }
    postMessage(data,transfers){
      sent.push([data.type,!!data.base,!!data.surface])
      this.thread.postMessage(data,transfers)
    }
    terminate(){return this.thread.terminate()}
  }
  t.after(()=>{delete globalThis.document;delete globalThis.Path2D;delete globalThis.Worker})
  let resolve
  const land=terrain(new Scene(),{preview,busy(){},ready:()=>resolve?.()})
  async function run(fn){
    const done=new Promise(r=>{resolve=r})
    fn()
    assert(land.pending)
    await done
    assert.deepEqual(errors,[])
    assert(!land.pending)
  }
  return {land,run,sent,updates}
}
