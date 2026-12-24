// Use the same isometric tile and common baseline in the tool and flyout.
const path=(d,color)=>`<path fill="${color}" d="${d}"/>`
const group=(x,y,s,art)=>`<g transform="translate(${x} ${y}) scale(${s})">${art}</g>`
const disc=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const plots=[[33,34,.84],[62,37,1],[50,47,.98],[76,39,.7],[23,39,.75],[52,28,.67],[40,42,.6],[65,45,.63]]
function tuft(i){
  return path('M-9 0 -15 -16 -5 -10 -7 -25 0 -9 7 -23 6 -7 15 -16 10 -1 0 3Z',i%2?'#6e9330':'#459251')+
    path('M-8 0 -11 -11 -2 -4 2 -14 4 -5 10 -10 5 0Z','#bbcf49')
}
function rock(i){
  return path('M-14 -4 -10 -15 2 -21 13 -12 14 -4 0 2Z','#7b7883')+
    path('M-10 -15 2 -21 13 -12 1 -9Z',i%2?'#d6c3a9':'#c5cdd7')+path('M1 -9 13 -12 14 -4 0 2Z','#525165')
}
const water=path('M-35 -7 -22 -15 1 -20 29 -14 36 -5 13 4 -12 4Z','#b4de71')+
  path('M-31 -7 -15 -14 4 -17 28 -11 30 -6 12 1 -12 1Z','#38bddc')+
  path('M-17 -8 -8 -10 3 -8 -8 -6ZM0 -3 12 -6 21 -5 13 -3Z','#bbffff')

export function landscapeArt(name,level=2){
  const s=[0,.55,.79,1][level]
  if(name==='cave')return group(50,46,s,
    path('M-40 -4 -29 -23 -16 -35 5 -42 19 -35 33 -19 41 -3 24 2 -23 3Z','#676379')+
    path('M-40 -4 -29 -23 -16 -35 5 -42 19 -35 4 -29 -16 -23 -23 -5Z','#beb6aa')+
    path('M-23 2 -18 -18 -7 -26 6 -27 18 -17 23 2Z','#191429')+
    path('M-14 2 -7 -3 9 -3 25 4 15 9 -2 5Z','#ceab80')+group(-27,2,.45,rock(0))+group(25,1,.32,rock(1)))
  if(name==='crystals'){
    const gem=path('M-10 -4 -10 -34 -1 -47 9 -35 10 -4 0 2Z','#9150dc')+
      path('M-10 -34 -1 -47 9 -35 0 -29Z','#e2cdff')+path('M-10 -34 0 -29 0 2 -10 -4Z','#be9aff')+
      path('M-10 -34 -1 -47 -5 -32 -6 -6Z','#fff')
    return group(50,45,s,'<g transform="rotate(-33) scale(.7)">'+gem+'</g><g transform="rotate(39) scale(.77)">'+gem+'</g>'+gem+group(10,3,.4,gem))
  }
  if(name==='floating'){
    const chip=path('M-21 -3 -7 -11 15 -9 22 -2 13 8 3 19 -6 13 -16 8Z','#79718b')+
      path('M-21 -3 -7 -11 15 -9 22 -2 0 3Z','#b6bc86')+path('M0 3 22 -2 13 8 3 19Z','#494261')
    return '<ellipse cx="50" cy="45" rx="21" ry="5" fill="#25314166"/>'+group(47,40-s*29,1,chip)+
      group(75,44-s*18,.44,chip)+group(19,41-s*23,.35,chip)
  }
  if(name==='ridge')return `<g transform="translate(0 43) scale(1 ${s})">`+
    path('M8 -5 22 -21 34 -18 46 -35 58 -32 68 -39 91 -10 48 6Z','#87936c')+
    path('M8 -5 22 -21 34 -18 46 -35 58 -32 68 -39 49 -22 36 -5 24 -13Z','#dad2a2')+
    path('M34 0 49 -22 68 -39 57 -20 69 -16 76 -3 49 6Z','#686659')+'</g>'
  if(name==='ravine')return group(50,39,s,path('M-41 -3 -17 -12 -2 -6 19 -18 40 -8 20 -3 7 10 -15 4 -25 9Z','#c98758')+
    path('M-41 -3 -16 -7 -2 -1 18 -12 40 -8 18 -7 5 7 -14 0 -25 9Z','#633d35')+
    path('M-41 -3 -15 -3 0 2 18 -9 30 -8 18 -6 4 6 -14 0Z','#413743'))
  if(name==='mesa')return `<g transform="translate(0 44) scale(1 ${s})">`+
    path('M13 -4 27 -32 68 -35 87 -5 51 9Z','#cf7048')+path('M51 -17 68 -35 87 -5 51 9Z','#854231')+
    path('M27 -32 47 -41 68 -35 70 -28 50 -19 26 -25Z','#ffc372')+
    path('M22 -15 51 -8 78 -17 81 -13 51 -3 19 -10Z','#ef9c58')+'</g>'
  if(name==='crater')return group(50,42,s,path('M-41 -3 -31 -19 -4 -29 29 -22 41 -6 4 9Z','#77626a')+
    path('M-31 -19 -4 -29 29 -22 11 -8 -15 -9Z','#ddaa76')+path('M-21 -17 0 -24 20 -19 7 -12 -9 -13Z','#48313e')+
    path('M-31 -19 -15 -9 11 -8 3 8 -41 -3Z','#af7661'))
  if(name==='drifts')return `<g transform="translate(0 46) scale(1 ${s})">`+
    path('M9 -8Q25 -32 46 -26L86 -14 53 -10 68 -2 42 6Z','#ffdc77')+
    path('M9 -8Q34 -30 46 -26L32 -13ZM26 0Q50 -25 80 -7L43 6Z','#e79641')+
    path('M26 0Q50 -25 80 -7Q59 -16 44 5Z','#fff0a2')+'</g>'
  if(name==='pond')return group(50,43,s,water)
  const tall=name==='ice'||name==='columns'
  const spots=tall?[[30,39,.66],[61,34,.71],[47,47,1],[73,43,.55]]:plots.slice(0,[0,2,4,8][level])
  let svg=name==='bog'?group(50,42,.97,water):''
  for(const [i,[x,y,k]] of spots.entries()){
    let art
    switch(name){
      case 'reeds':case 'bog':
        art=tuft(i)+path('M-5 -4V-28H-3V-4ZM3 -3V-20H5V-3Z','#74993c')+path('M-6 -24V-33H-2V-24ZM2 -19V-26H6V-19Z','#8b512d');break
      case 'flowers':art=group(0,0,.59,tuft(i))+disc(-4,-11,4,i%2?'#ffe448':'#ff7194')+disc(4,-16,4,'#fffae7')+disc(4,-16,1.7,'#ffa021');break
      case 'thicket':art=group(0,0,.85,tuft(i));break
      case 'deadwood':art=path('M-5 2 -2 -14 -11 -24 -12 -32 -7 -24 -2 -20 -3 -38 1 -34 3 -19 11 -26 12 -31 13 -22 4 -14 4 1Z','#704b37')+path('M-5 2 -2 -14 -3 -38 1 -33 1 0Z','#c69465');break
      case 'palms':art=path('M-4 0Q6 -13 0 -27H4Q10 -13 1 0Z','#9d5c29')+path('M0 -26Q-10 -38 -18 -23L-2 -26Q-14 -22 -10 -12L2 -25Q8 -15 16 -15L6 -26Q16 -32 20 -22Q16 -38 3 -29L5 -39Z','#16694a')+path('M-18 -23Q-10 -38 2 -27L-9 -29ZM3 -27Q12 -38 20 -22L13 -29Z','#64c443');break
      case 'fungi':art=path('M-4 0 -3 -19H3L5 0Z','#ffedce')+path('M-13 -12 -8 -23 2 -27 10 -22 14 -12 2 -9Z',i%2?'#fc8430':'#d63b40')+disc(-5,-19,2.5,'#ffe7c9')+disc(3,-22,2,'#ffe7c9');break
      case 'boulders':art=rock(i);break
      case 'columns':art=path('M-10 -3 -9 -39 10 -39 12 -4 1 2Z','#a1775f')+path('M1 2 1 -34 10 -39 12 -4Z','#674c4b')+path('M-9 -39 1 -44 10 -39 1 -34Z','#fed7a7');break
      case 'ice':art=path('M-12 -5 -5 -38 4 -45 11 -21 8 -1 0 3Z','#acf1ff')+path('M0 3 4 -45 11 -21 8 -1Z','#438fc8')+path('M-12 -5 -5 -38 4 -45 -2 -32Z','#fff');break
    }
    svg+=group(x,y,k*(tall?s:name==='flowers'||name==='fungi'?1:.85),art)
  }
  return svg
}
