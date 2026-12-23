import {useScale,hexMiles} from './scale.js'
import {fillShelf} from './shelf.js'
import {validate,generate} from './world.js'
import {historyChange} from './history-change.js'
import {editHistory} from './history.js'
import {mergePaths,clearPaths} from './strokes.js'
import {$,toast,modal} from './editor-dom.js'

export function mapStore(session,mode,view,overlay,select){
  const storeKey='hexgrove.map.v1'
  session.map=null
  try{const saved=localStorage.getItem(storeKey);if(saved)session.map=validate(JSON.parse(saved))}catch{}
  session.map??=generate()
  const historyKey=storeKey+'.history'
  const edits=editHistory()
  const snapshot=()=>JSON.stringify(session.map)
  try{edits.load(sessionStorage.getItem(historyKey),snapshot())}catch{}
  fillShelf(session.map)
  // Repair older overlapping strokes once, while retaining the original
  // as an undo step. History playback itself always restores exact snapshots.
  function repaired(w){
    if(w.pathVersion===2)return w
    const paths=mergePaths([],w.paths)
    if(!fits(paths))return w
    return {...w,paths,pathVersion:2}
  }
  function fits(paths){
    return paths.length<=2500&&paths.reduce((n,p)=>n+p.points.length,0)<=80000&&
      paths.every(p=>!p.linear||p.points.every(([x,z])=>Math.max(Math.abs(x),Math.abs(z))<=32))
  }
  useScale(session.map.hexMiles)
  const original=session.map
  session.map=repaired(session.map)
  if(original.paths!==session.map.paths&&JSON.stringify(original.paths)!==JSON.stringify(session.map.paths)){
    // An explicit undo of the repair also survives a refresh.
    edits.commit(JSON.stringify({...original,pathVersion:2}),snapshot())
  }
  function state(){
    $('undo').disabled=!edits.canUndo;$('redo').disabled=!edits.canRedo
    $('scale').textContent=hexMiles+' mi / hex'
    $('name').textContent=session.map.name
    $('file').title=session.map.name+' · Map menu'
    if($('climateOpen'))$('climateOpen').title=session.map.climate?'Edit climate zones':'Set up optional climate zones'
    for(const button of document.querySelectorAll('[data-clear]')){
      button.disabled=!session.map.paths.some(p=>button.dataset.clear==='Both'||button.dataset.clear===p.type)
    }
  }
  function saveStatus(saved){
    const status=$('saved')
    status.title=status.lastElementChild.textContent=saved?'Saved locally':'Unsaved'
    status.classList.toggle('unsaved',!saved)
  }
  function save(current=snapshot()){
    state()
    try{
      localStorage.setItem(storeKey,current)
      saveStatus(true)
      try{sessionStorage.setItem(historyKey,edits.pack(current))}catch{}
    }catch{saveStatus(false);toast('Storage unavailable. Export a map file to save.')}
  }
  function commit(before,current=snapshot()){
    if(edits.commit(before,current))save(current)
  }
  function restore(w,island=false,change){
    useScale(w.hexMiles)
    session.map=w
    if(island){
      view.land.seedRivers(session.map)
      const prepared=repaired(session.map)
      Object.assign(session.map,prepared)
      view.land.paths(session.map.paths)
      view.land.scenery()
    }
    else if(change)view.land.replay(w,change)
    else view.land.rebuild(session.map)
    if(mode.tool==='Label'&&!session.drag)select('Label')
    if(change?.layer==='metadata'){session.labels?.draw();if(change.atmosphere)view.redraw();return}
    view.redraw(true);overlay.clear()
    if((mode.tool==='Road'||mode.moving())&&!session.drag)select(mode.tool)
  }
  function historyStep(redo){
    if(session.drag||$('dialog').open)return
    const w=edits.step(redo,snapshot())
    if(!w)return
    fillShelf(w)
    restore(w,false,historyChange(session.map,w));save();toast(redo?'Change redone.':'Change undone.')
  }
  function replace(w,island=false){
    useScale(w.hexMiles)
    const before=snapshot()
    view.loading?.start()
    try{
      restore(island?w:repaired(w),island)
      commit(before)
      view.reset()
    }catch(error){
      view.loading?.finish()
      throw error
    }
  }
  function appendPaths(paths){
    const next=mergePaths(session.map.paths,paths)
    if(!fits(next)){toast('Map path limit reached.');return false}
    if(next.length===session.map.paths.length&&next.every((p,i)=>p===session.map.paths[i])){
      toast(paths[0].type==='Road'?'Already part of this road.':'Already part of this river.')
      return false
    }
    session.map.paths=next
    return true
  }
  function clearLayer(kind){
    const label={Road:'roads',River:'rivers',Both:'roads and rivers'}[kind]
    const remaining=clearPaths(session.map.paths,kind)
    if(remaining.length===session.map.paths.length)return
    modal('Clear all '+label+'?', '<p>Terrain and settlements will stay in place. You can undo this in one step.</p><button type="button" id="cancelClear">Cancel</button>', 'Clear '+label,()=>{
      const before=snapshot()
      session.map.paths=remaining
      view.land.paths(session.map.paths);view.land.scenery();overlay.clear();view.redraw(true);commit(before)
      toast('Cleared '+label+'.')
    })
    $('cancelClear').onclick=()=>$('dialog').close()
  }
  return {save,state,snapshot,commit,restore,historyStep,replace,appendPaths,clearLayer}
}
