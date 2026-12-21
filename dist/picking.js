import {spatialIndex} from './spatial-index.js'
import {clamp} from './world.js'
import {distance} from './landmarks.js'

export function segmentDistance(p,a,b){
  const x=b[0]-a[0],y=b[1]-a[1]
  const f=clamp(((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1))
  return distance(p,[a[0]+f*x,a[1]+f*y])
}

// Channels are immutable between route passes. Build this lazily since
// most sessions never hit-test rivers with the eraser.
export function pathPicker(){
  let previous,segments
  function rebuild(channels){
    previous=channels
    segments=spatialIndex(1)
    for(const {samples,path} of channels){
      for(let i=1;i<samples.length;i++){
        const u=samples[i-1],v=samples[i]
        const a=[u.x,u.z],b=[v.x,v.z],radius=.22+v.width/2
        segments.insert({path,a,b,radius},a,b,radius)
      }
    }
  }
  return (land,p,removed)=>{
    if(previous!==land.channels)rebuild(land.channels)
    const hits=new Set()
    segments.each(p,({path,a,b,radius})=>{
      if(!removed?.has(path)&&!hits.has(path)&&segmentDistance(p,a,b)<radius)hits.add(path)
    })
    const road=land.network.nearest(p,.95,r=>!removed?.has(r.path))
    if(road&&road.d<.23+road.road.width*.67)hits.add(road.road.path)
    return hits
  }
}
