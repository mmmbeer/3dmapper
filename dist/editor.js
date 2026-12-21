import {$,toast} from './editor-dom.js'
import {hexMiles} from './scale.js'
import {loadModels} from './models.js'

import {viewport} from './viewport.js'
import {toolState} from './tool-state.js'
import {createOverlay} from './overlay.js'
import {mapStore} from './map-store.js'
import {bindFiles} from './map-files.js'
import {bindPalette} from './palette.js'
import {createStroke} from './edit-stroke.js'
import {bindInput} from './input.js'

const session={map:null,drag:null}
const mode=toolState(session)
const canvas=$('view'),hud=$('overlay'),pen=hud.getContext('2d')
const view=viewport(session,canvas,hud,pen,()=>overlay.clear())
const overlay=createOverlay(session,mode,view,canvas,pen)
const select=tool=>palette.select(tool)
const store=mapStore(session,mode,view,overlay,select)
const files=bindFiles(session,view,store,canvas,select)
const palette=bindPalette(session,mode,view,overlay,store,canvas,files.openClimate)
const stroke=createStroke(session,mode,view,overlay,store,canvas,select)
bindInput(session,mode,view,overlay,store,canvas,select,files.menus,stroke)

$('scale').textContent=hexMiles+' mi / hex'
window.onresize=view.resize
view.resize()
view.land.setPavingScale(mode.pavingScale)
view.land.rebuild(session.map)
view.redraw(true)
select(mode.tool)

// Map editing and local recovery still work while the model pack loads.
if(new URLSearchParams(location.search).get('models')==='1')loadModels().then(data=>{view.land.setModels(data);view.redraw(true)}).catch(error=>{
  console.warn(error)
  toast('Detailed scenery unavailable. Reload to try again.')
})
