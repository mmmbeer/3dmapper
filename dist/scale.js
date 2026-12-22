// A step between adjacent centers is one hex across the flats. Coordinates
// stay in grid units, so a change of scale never moves a painted boundary.
export const defaultMiles=60
export const validScale=n=>Number.isFinite(n)&&n>=1&&n<=500
export let hexMiles=defaultMiles
export const miles=n=>n*Math.sqrt(3)/hexMiles

// One active map per renderer and per worker. Compress extreme symbol
// sizes so a hamlet still has room for houses and paths stay pickable.
export let symbolScale=1
export let laneWidth=miles(1)
export function useScale(n=defaultMiles){
  if(!validScale(n))throw new RangeError('Invalid map scale')
  hexMiles=n
  const ratio=Math.log(defaultMiles/n)
  symbolScale=1+(ratio<0?.31:.95)*Math.tanh(ratio*.58)
  laneWidth=Math.sqrt(3)/defaultMiles*symbolScale
}
export const townRadius=diameter=>Math.sqrt(diameter*defaultMiles)*Math.sqrt(3)/defaultMiles*symbolScale
const weight=(w,min,max)=>Math.max(min,Math.min(max,w*Math.sqrt(3)/defaultMiles*symbolScale**1.5))
// Older maps used a wider minimum, including for narrow footpaths.
export const roadWeight=(w,fine=true)=>weight(10*w,fine?.013:.033,.20)
export const riverWeight=w=>weight(13*w,.029,.48)

// Doubling miles across a hex quadruples its area. Beyond 120 miles,
// taper the increase to six sites per hex to respect the .2-unit mesh.
export function landscapeScale(w){
  const ratio=(w.hexMiles??defaultMiles)/defaultMiles
  const density=ratio>2?6-4/ratio:ratio>=1?ratio*ratio:Math.max(1/1.35**2,ratio**1.06)
  const spacing=1/Math.sqrt(density),blend=Math.min(1,Math.max(0,(ratio-1)*2))
  // Retain the alpine color bands above the shared ridge shoulder.
  const snowLift=.72*Math.max(0,1/spacing-1)
  return {spacing,density,blend,snowLift,size:spacing*(w.sceneryPercent??100)/100,
    peakScale:ratio>1?spacing:spacing**.72,featureSize:spacing**.5}
}
