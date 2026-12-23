import test from 'node:test'
import assert from 'node:assert/strict'
import {graphics} from './dist/graphics.js'

test('Graphics restores an idle scene and only reduces the initial budget on software adapters',t=>{
  globalThis.devicePixelRatio=2
  t.after(()=>delete globalThis.devicePixelRatio)
  for(const name of ['GPU','ANGLE (SwiftShader Device)','llvmpipe']){
    const gl={getExtension:()=>({UNMASKED_RENDERER_WEBGL:1}),getParameter:()=>name}
    const canvas=Object.assign(new EventTarget(),{clientWidth:1800,clientHeight:1000})
    const notice={hidden:true}
    let ratio,paused=0,frames=0
    const renderer={getContext:()=>gl,shadowMap:{},setPixelRatio:r=>{ratio=r}}
    const budget=graphics(renderer,canvas,notice,()=>paused++,()=>frames++)
    budget.configure()
    assert.equal(renderer.shadowMap.enabled,name==='GPU')
    assert.equal(budget.interval,name==='GPU'?42:84)
    assert(name==='GPU'?ratio===2:ratio<1)
    const loss=new Event('webglcontextlost',{cancelable:true})
    canvas.dispatchEvent(loss)
    assert(loss.defaultPrevented&&!notice.hidden&&paused===1)
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    assert.equal(frames,1)
    assert(notice.hidden&&ratio===.5&&!renderer.shadowMap.enabled)
    assert.equal(budget.interval,84)
  }
})
