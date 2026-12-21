export const $=id=>document.getElementById(id)
let timeout
export function toast(str){
  $('notice').textContent=str;$('notice').hidden=false
  clearTimeout(timeout);timeout=setTimeout(()=>$('notice').hidden=true,2600)
}
export function modal(title,html,action,ok){
  $('dialog').querySelector('h2').textContent=title
  $('content').innerHTML=html;$('accept').textContent=action
  $('form').onsubmit=e=>{e.preventDefault();if(ok?.()!==false)$('dialog').close()}
  $('dialog').showModal()
}
