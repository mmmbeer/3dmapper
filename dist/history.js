import {validate} from './world.js'

// Keep the full editing history in memory. Persist the nearest undo and
// redo steps in this tab only, bounded independently of the saved map.
export function editHistory(){
  const past=[],future=[],limit=60
  function commit(before,current){
    if(before===current)return false
    past.push(before)
    if(past.length>limit)past.shift()
    future.length=0
    return true
  }
  function step(redo,current){
    const from=redo?future:past,to=redo?past:future
    if(!from.length)return
    const restored=validate(JSON.parse(from.at(-1)))
    to.push(current)
    from.pop()
    return restored
  }
  function pack(current){
    const saved={current,past:[],future:[]}
    let budget=1500000-current.length
    for(let i=1;i<=Math.max(past.length,future.length);i++){
      for(const key of ['past','future']){
        const value=(key==='past'?past:future).at(-i)
        if(!value)continue
        budget-=value.length
        if(budget<0)return JSON.stringify(saved)
        saved[key].unshift(value)
      }
    }
    return JSON.stringify(saved)
  }
  function load(data,current){
    const saved=JSON.parse(data)
    if(saved?.current!==current)return
    for(const stack of [saved.past,saved.future]){
      if(!Array.isArray(stack)||stack.length>limit)return
      for(const item of stack)validate(JSON.parse(item))
    }
    past.splice(0,past.length,...saved.past)
    future.splice(0,future.length,...saved.future)
  }
  return {commit,step,pack,load,get canUndo(){return !!past.length},get canRedo(){return !!future.length}}
}
