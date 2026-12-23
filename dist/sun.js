// Map north is -Z. Bearings increase clockwise from north, independent of the camera.
const rad=Math.PI/180
export const defaultSun=Object.freeze({mode:'time',minute:840})
export const durations=[1,2,5,10,30,60]
export function validSun(s){
  if(!s||typeof s!=='object'||Array.isArray(s))return false
  const within=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max
  const count=Object.keys(s).length
  if(s.mode==='manual')return count===3&&within(s.bearing,359)&&within(s.height,90)
  return within(s.minute,1439)&&(s.mode==='time'&&count===2||s.mode==='cycle'&&count===3&&durations.includes(s.duration))
}
export function sunPosition(s=defaultSun,minute=s.minute){
  if(s.mode==='manual')return {bearing:s.bearing,height:s.height,night:false}
  // A tilted circular orbit gives a due-east sunrise and due-west sunset.
  // Follow the opposite point for moonlight after the sun sets.
  const arc=(minute-720)*Math.PI/720,tilt=Math.atan2(11,28)
  const night=minute<360||minute>=1080,sign=night?-1:1
  const x=-Math.sin(arc)*sign,z=Math.cos(arc)*Math.sin(tilt)*sign
  const height=Math.asin(Math.abs(Math.cos(arc))*Math.cos(tilt))/rad
  return {bearing:(Math.atan2(x,-z)/rad+360)%360,height,night}
}
export function direction({bearing,height}){
  const h=height*rad,b=bearing*rad
  return [Math.sin(b)*Math.cos(h),Math.sin(h),-Math.cos(b)*Math.cos(h)]
}
// Animation state never mutates the map, undo history or local storage.
export function solarClock(settings=defaultSun){
  let minute=settings.minute,last
  function sample(now,paused=false){
    if(settings.mode==='cycle'&&last!=null)minute=(minute+(now-last)*1440/(settings.duration*60000))%1440
    last=paused?null:now
    return minute
  }
  return {settings,sample,pause(){last=null},get minute(){return minute}}
}
