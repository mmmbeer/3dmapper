// One axial step spans the distance between opposite faces. At the
// regional zoom real-world footprints would be subpixel. Use square-root
// area exaggeration for town symbols and bounded line weights for routes.
export const hexMiles=60
export const miles=n=>n*Math.sqrt(3)/hexMiles
export const townRadius=diameter=>miles(Math.sqrt(diameter*hexMiles))
export const roadWeight=w=>Math.max(.033,Math.min(.20,miles(10*w)))
export const riverWeight=w=>Math.max(.029,Math.min(.48,miles(13*w)))
export const laneWidth=miles(1)
