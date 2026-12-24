// Run at most one computation at a time. Replacing a queued request
// drops its snapshot before it is copied across the worker boundary.
export function generationQueue(worker,onFailure){
  let active,queued,timer,closed=false
  function stop(){
    if(closed)return
    closed=true
    clearTimeout(timer)
    active=queued=null
    worker.terminate()
  }
  function fail(error){
    if(closed)return
    stop()
    onFailure(error)
  }
  function dispatch(job){
    active=job
    timer=setTimeout(()=>fail(new Error('Generation timed out')),30000)
    try{worker.postMessage(job.data,job.transfer)}
    catch(error){fail(error)}
  }
  function run(data,accept,transfer=[],progress){
    if(closed)return
    const job={data,accept,transfer,progress}
    if(!active)return dispatch(job)
    active.accept=null
    queued=job
  }
  function cancel(){
    if(active)active.accept=null
    queued=null
  }
  worker.onmessage=({data})=>{
    if(closed)return
    // A terrain preview is not a completion. Keep the timeout and queue
    // intact and ignore previews from cancelled or superseded requests.
    if(data?.progress){
      if(active?.accept)try{active.progress?.(data.progress)}catch(error){fail(error)}
      return
    }
    clearTimeout(timer)
    const job=active
    active=null
    if(queued){
      const next=queued
      queued=null
      dispatch(next)
    }else if(job.accept){
      try{job.accept(data)}catch(error){fail(error)}
    }
  }
  worker.onerror=worker.onmessageerror=fail
  return {run,cancel,stop}
}

export function startGeneration(onFailure){
  if(typeof Worker==='undefined')return
  try{
    const url=new URL('./generation-worker.js?v=133',import.meta.url)
    return generationQueue(new Worker(url,{type:'module',name:'Hexgrove generation'}),onFailure)
  }catch(error){
    onFailure(error)
  }
}
