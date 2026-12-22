// This module starts before the editor's larger dependency graph has loaded.
const phrases=[
  'Sketching infinite coastlines…',
  'Closing bottomless pits…',
  'Refactoring gravity…',
  'Placing dragons here and there…',
  'Teaching rivers to go downhill…',
  'Asking the hills to hold still…',
  'Untangling trade routes…',
  'Counting every last pine…',
  'Negotiating with the tide…',
  'Giving the mountains a raise…',
  'Checking bridges for trolls…',
  'Convincing north to stay up…',
  'Looking for the lost continent…',
  'Folding the map back up…',
  'Unfolding it the right way…'
]
const stages=['Opening editor','Shaping terrain and rivers','Placing settlements and trees','Rendering map','Map ready']

export function mapLoading(card){
  const lore=card.querySelector('#mapLore'),button=card.querySelector('button')
  const meter=card.querySelector('#mapMeter')
  let index=Math.floor(Math.random()*phrases.length),step=-1,timer,fade
  function next(){
    if(step===4)return
    index=(index+1)%phrases.length
    const line=card.ownerDocument.createElement('span')
    line.textContent=phrases[index]
    lore.replaceChildren(line)
    clearTimeout(timer)
    timer=setTimeout(next,2600)
  }
  button.onclick=()=>{
    if(step===4)return
    next()
    // Restart the little fire burst even on consecutive taps.
    card.classList.remove('rolled')
    void button.offsetWidth
    card.classList.add('rolled')
  }
  function advance(value){
    if(value<=step)return
    step=value
    meter.setAttribute('aria-valuenow',value)
    meter.setAttribute('aria-valuetext',stages[value])
    meter.firstElementChild.style.transform='scaleX('+value/4+')'
  }
  function start(first=false){
    clearTimeout(fade)
    clearTimeout(timer)
    card.hidden=false
    card.classList.remove('done','rolled')
    card.toggleAttribute('data-first',first)
    button.disabled=false
    step=-1
    advance(first?0:1)
    next()
  }
  function finish(){
    if(step===4)return
    advance(4)
    clearTimeout(timer)
    button.disabled=true
    card.removeAttribute('data-first')
    card.classList.add('done')
    fade=setTimeout(()=>{card.hidden=true},380)
  }
  start(true)
  return {start,advance,finish,get active(){return step<4}}
}

const card=globalThis.document?.getElementById?.('mapLoad')
export const loading=card?mapLoading(card):null
if(card){
  document.getElementById('editorBundle').addEventListener('error',()=>{
    loading.finish()
    const notice=document.getElementById('notice')
    notice.textContent='The map editor could not load. Reload the page to try again.'
    notice.hidden=false
  },{once:true})
}
