import {groundField} from './mesh-generation.js'
import {groundChange} from './history-change.js'

// Diff against the last input actually processed here. The queue can skip
// any number of intermediate pointer moves or history entries.
export function groundCache(){
  const field=groundField()
  let previous,ground,all=false
  let dirty=new Set(),changed,plants,cover=new Set(),centers=[]
  function update(world,source){
    if(source!==true){
      field.adopt(world,source)
      ground={...field.fields,coast:source.coast,vents:source.vents}
    }else{
      const change=previous?groundChange(previous,world,true):{layer:'world'}
      if(change){
        all||=!change.cells
        if(change.cells&&!all)centers.push(...change.cells)
        ground={...field.fields,...field.update(world,change.cells,dirty,false,cover,change.patch)}
      }
    }
    previous=world
    return ground
  }
  function commit(world,source){
    const result=update(world,source)
    changed=all||source!==true?null:dirty
    plants=changed?{cover,centers}:null
    cover=new Set()
    centers=[]
    dirty=new Set()
    all=false
    return result
  }
  function brush(world){
    update(world,true)
    return patch(all?null:dirty)
  }
  function patch(indicesToSend){
    const {base,dryColors,coast}=ground
    // A superseded reply might never reach the renderer. Include every
    // vertex touched since the last commit, including restored heights.
    const count=indicesToSend?.size??base.length
    const indices=new Uint32Array(count),values=new Float32Array(count*4)
    let i=0
    function pack(k){
      indices[i]=k
      values[i*4]=base[k]
      for(let c=0;c<3;c++)values[i*4+c+1]=dryColors[k*3+c]
      i++
    }
    if(indicesToSend)for(const k of indicesToSend)pack(k)
    else for(let k=0;k<count;k++)pack(k)
    return {indices,values,coast}
  }
  return {commit,brush,patch,get forest(){return field.forest},get changed(){return changed},get plants(){return plants}}
}
