import {$,modal} from './editor-dom.js'
import {listMaps,mapKey,saveMap,readMap,deleteMap} from './browser-maps.js'

const library=`
  <div id="mapLibrary">
    <fieldset id="libraryPanel">
      <label for="copyName">Save current map as</label>
      <div class="copyRow">
        <input id="copyName" maxlength="50" required pattern=".*\\S.*" autocomplete="off" autofocus>
        <button class="primary" id="saveCopy" type="submit" disabled>Save copy</button>
      </div>
      <p>Edits autosave to your draft. Saved copies stay unchanged until you replace them.</p>
      <h3>Saved in this browser</h3>
      <ul id="copyList" aria-label="Saved maps"></ul>
      <p class="libraryHint">Clearing site data removes these maps. Use Export → Editable map for a backup.</p>
    </fieldset>
    <div id="copyPrompt" hidden>
      <p id="copyQuestion"></p>
      <button type="button" id="cancelCopy">Cancel</button>
      <button type="button" class="primary" id="confirmCopy" aria-describedby="copyQuestion"></button>
    </div>
    <div id="libraryStatus" role="status"></div>
  </div>`

function row(entry,open,remove){
  const item=document.createElement('li')
  item.innerHTML=`<div><strong></strong><time></time></div>
    <button type="button">Open</button><button type="button" class="deleteCopy">Delete</button>`
  item.querySelector('strong').textContent=entry.name
  const time=item.querySelector('time'),date=new Date(entry.updated)
  time.dateTime=date.toISOString()
  time.textContent=date.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
  const [load,del]=item.querySelectorAll('button')
  load.setAttribute('aria-label','Open '+entry.name)
  del.setAttribute('aria-label','Delete '+entry.name)
  load.onclick=()=>open(entry,load)
  del.onclick=()=>remove(entry,del)
  return item
}

function failure(error,action){
  if(error.name==='QuotaExceededError')return 'Browser storage is full. Delete a copy or export an editable map.'
  if(error.name==='BlockedError')return error.message
  if(action==='open')return 'Could not open this copy. Check that it is a valid Hexgrove map.'
  return 'Could not '+action+' maps in this browser. Check site storage permissions or export an editable map.'
}

export function showMapLibrary(session,store){
  modal('Browser maps',library,'Close',()=>{
    save()
    return false
  })
  const root=$('mapLibrary'),panel=$('libraryPanel'),prompt=$('copyPrompt')
  const input=$('copyName'),list=$('copyList'),status=$('libraryStatus')
  const confirm=$('confirmCopy'),cancel=$('cancelCopy'),submit=$('saveCopy')
  const active=()=>root.isConnected&&$('dialog').open
  input.value=session.map.name
  input.select()
  let entries=[],busy=false

  function ask(label,message,trigger,proceed){
    panel.hidden=true
    prompt.hidden=false
    status.textContent=''
    $('copyQuestion').textContent=message
    confirm.textContent=label
    confirm.onclick=proceed
    cancel.onclick=()=>{
      panel.hidden=false
      prompt.hidden=true
      trigger.focus()
    }
    cancel.focus()
  }

  async function run(action,operation){
    if(busy)return
    busy=true
    submit.disabled=confirm.disabled=cancel.disabled=true
    list.inert=true
    status.textContent=action==='list'?'Loading maps…':''
    try{
      const message=await operation()
      if(!active())return
      entries=await listMaps()
      if(!active())return
      list.replaceChildren(...entries.map(entry=>row(entry,open,remove)))
      if(!entries.length)list.innerHTML='<li>No saved copies yet.</li>'
      status.textContent=message
      submit.disabled=false
      if(action!=='list'){
        list.scrollTop=0
        input.select()
      }
    }catch(error){
      if(active()){
        status.textContent=failure(error,action)
        submit.disabled=action==='list'
      }
    }finally{
      busy=false
      list.inert=false
      cancel.disabled=confirm.disabled=false
    }
  }

  const changed='This copy changed in another tab. Review the updated list and try again.'
  function execute(action,operation){
    panel.hidden=false
    prompt.hidden=true
    run(action,operation)
  }

  function save(){
    if(busy||submit.disabled||panel.hidden)return
    const name=input.value.trim()
    const entry=entries.find(item=>item.key===mapKey(name))
    const write=()=>execute('save',async()=>{
      const ok=await saveMap(name,store.snapshot(),entry)
      return ok?'Saved “'+name+'”.':changed
    })
    if(entry)ask('Replace copy','Replace “'+entry.name+'” with the current map? This overwrites the saved copy.',input,write)
    else write()
  }

  function open(entry,trigger){
    ask('Open map','Open “'+entry.name+'”? This replaces your current draft. Save a copy first to keep it.',trigger,()=>{
      execute('open',async()=>{
        const map=await readMap(entry)
        if(!map)return changed
        if(active()){
          store.replace(map)
          $('dialog').close()
        }
      })
    })
  }

  function remove(entry,trigger){
    ask('Delete copy','Delete “'+entry.name+'” from this browser? Your draft stays open. You can’t undo this deletion.',trigger,()=>{
      execute('delete',async()=>await deleteMap(entry)?'Deleted “'+entry.name+'”.':changed)
    })
  }

  run('list',()=> '')
}
