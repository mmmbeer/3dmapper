import test from 'node:test'
import assert from 'node:assert/strict'
import {mapLoading} from './dist/map-loading.js'
import {mapStore} from './dist/map-store.js'

function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']})
  const marks=new Set()
  const attributes={}
  const lore={replaceChildren(node){this.text=node.textContent}}
  const button={},meter={firstElementChild:{style:{}},setAttribute(k,v){attributes[k]=v}}
  const card={
    ownerDocument:{createElement:()=>({})},
    querySelector:k=>({'#mapLore':lore,button,'#mapMeter':meter})[k],
    classList:{add:k=>marks.add(k),remove:(...keys)=>keys.forEach(k=>marks.delete(k))},
    toggleAttribute:(k,v)=>v?marks.add(k):marks.delete(k),
    removeAttribute:k=>marks.delete(k)
  }
  const load=mapLoading(card)
  return {card,load,marks,button,lore,attributes,meter,tick:ms=>t.mock.timers.tick(ms)}
}

test('Rolling and rotating phrases never advances map generation',t=>{
  const {load,button,lore,attributes,tick,marks}=fixture(t)
  assert(load.active&&marks.has('data-first'))
  const first=lore.text
  tick(2600)
  assert.notEqual(first,lore.text)
  const second=lore.text
  button.onclick()
  assert.notEqual(lore.text,second)
  assert(marks.has('rolled'))
  assert.equal(attributes['aria-valuenow'],0)
  load.advance(2)
  load.advance(1)
  assert.equal(attributes['aria-valuenow'],2)
  assert.match(attributes['aria-valuetext'],/settlements/)
  load.finish()
  const final=lore.text
  tick(8000)
  assert.equal(lore.text,final)
})

test('The first frame releases the canvas immediately and ordinary edits never reopen the bar',t=>{
  const {load,card,button,marks,attributes,meter,tick}=fixture(t)
  load.finish()
  assert(!marks.has('data-first')&&marks.has('done')&&button.disabled)
  assert.equal(meter.firstElementChild.style.transform,'scaleX(1)')
  assert.equal(attributes['aria-valuetext'],'Map ready')
  assert(!load.active)
  tick(400)
  load.advance(2)
  load.advance(3)
  load.finish()
  assert(card.hidden)
  assert.equal(attributes['aria-valuenow'],4)
})

test('Opening another map during the fade cancels the old dismissal',t=>{
  const {load,card,marks,button,tick}=fixture(t)
  load.finish()
  tick(150)
  load.start()
  tick(600)
  assert(!card.hidden&&load.active&&!button.disabled)
  assert(!marks.has('data-first')&&!marks.has('done'))
  load.finish()
  tick(400)
  assert(card.hidden)
})

test('A replacement starts a new card but history replay does not',t=>{
  const {load}=fixture(t),session={}
  load.finish()
  const calls=[]
  const view={loading:load,land:{
    rebuild(){calls.push(['open',load.active])},
    replay(){calls.push(['undo',load.active])},
    seedRivers(){calls.push(['island',load.active])},
    paths(){},scenery(){}
  },redraw(){},reset(){}}
  const store=mapStore(session,{moving:()=>false},view,{clear(){}},()=>{})
  store.replace(session.map)
  load.finish()
  store.restore(session.map,false,{layer:'ground'})
  store.replace(session.map,true)
  assert.deepEqual(calls,[['open',true],['undo',false],['island',true]])
  load.finish()
  view.land.rebuild=()=>{throw Error('Could not open map')}
  assert.throws(()=>store.replace(session.map),/Could not open/)
  assert(!load.active)
})
