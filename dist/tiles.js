import {iceId} from './biomes.js'
import {landscapes} from './landscape-brushes.js'
import {landscapeArt} from './landscape-tiles.js'
// Miniature isometric samples for the brush palette.
const tiles=[
 ['#93c950','#78ae42','#549432','#bf924e'],
 ['#67a646','#4f8d34','#407639','#946334'],
 ['#a5c348','#859e39','#668638','#ac7338'],
 ['#8ca447','#64863e','#698345','#78624e'],
 ['#f9c265','#eaaa4f','#da8d46','#ae6335'],
 ['#eefbff','#d8e7fa','#bacfeb','#739abc'],
 ['#5da89a','#539d92','#458582','#614e3a'],
 ['#4ec3f6','#3baae2','#228ed4','#1466ae'],
 ['#89b954','#579347','#387842','#875634'],
 ['#edb465','#e89549','#c97b41','#a75a38'],
 ['#99cbbe','#6ca392','#518074','#59605d'],
 ['#43ac61','#368858','#21624a','#72452d'],
 ['#bfcca8','#9bad86','#839986','#716456'],
 ['#bfda69','#9abc53','#669841','#795534'],
 ['#f5c96c','#dfab56','#c78745','#a66335'],
 ['#9aab70','#819c63','#91929a','#585667'],
 ['#94acb1','#7b929b','#576b7c','#3c526c'],
 ['#51cdee','#2bb0dd','#228dca','#1466ae'],
 ['#2365a7','#16458e','#133e82','#142d62'],
 ['#89e8e1','#45cdbf','#27a6ad','#16739a'],
 ['#55dbcf','#39b6b3','#2697a3','#206485'],
 ['#e4cd66','#c6ba54','#97933c','#895c35'],
 ['#967665','#6d5552','#594542','#443438'],
 ['#d7cc72','#bfb266','#a99c54','#785634'],
 ['#a59874','#897e5b','#787250','#77503c'],
 ['#81ac8a','#568673','#35674e','#584833'],
 ['#679871','#3e7563','#296557','#604636'],
 ['#e39766','#bc654a','#984838','#793c30'],
 ['#c3b57a','#a5985a','#8f7448','#714b3c'],
 ['#ffcf72','#eeb05a','#d28b43','#95532f'],
 ['#d9fcff','#97d7ec','#73b1de','#437ba4'],
 ['#ffe8ae','#ffcf83','#d2a056','#98643f'],
 ['#88777b','#60505e','#453b49','#312e38'],
 ['#fff5de','#e1d7c8','#bcb3ae','#967766'],
 ['#c4b769','#ad9f59','#89793a','#805934']
]
tiles[iceId]=['#c5f4ff','#91d9ef','#54b7d6','#307faa']
function path(d,c){return '<path d="'+d+'" fill="'+c+'"/>'}
function pine(x,y,h,ice=false){
  const [a,b,c,d]=ice?['#acd5e6','#6798b4','#e9f9ff','#92c6df']:['#22834b','#105841','#55aa46','#187349']
  return `<g transform="translate(${x} ${y}) scale(${h/40})">`+
    path('M-3 0v-14h6V0z','#754328')+path('M0 -36L-13 -8L0 -4L13 -8Z',a)+path('M0 -36V-4L13 -8Z',b)+
    path('M0 -43L-10 -19L0 -15L10 -19Z',c)+path('M0 -43V-15L10 -19Z',d)+'</g>'
}
export function peak(x,y,h,ice=false){
  return `<g transform="translate(${x} ${y}) scale(${h/48})">`+
  path('M0 -48L-30 -6L-5 2L29 -6Z',ice?'#d5effe':'#9b9daf')+
  path('M0 -48L-6 2L29 -6Z',ice?'#90b6de':'#555d71')+
  path('M0 -48L-30 -6L-17 -4Z',ice?'#f5ffff':'#c5c4c9')+
  (ice?path('M0 -48L-15 -27L-8 -29L-5 -22L1 -29L7 -25L12 -28Z','#fff')+
  path('M0 -48L-2 -26L1 -29L7 -25L12 -28Z','#c3d7ed'):'')+'</g>'
}
function bergArt({kind=0,count=3}={}){
  const silhouettes=['','M-16 0L-15-13L-6-18L13-16L16 0Z','M-17 0L-9-15L-5-12L3-30L9-22L15 0Z','M-16 0L-13-11L-6-18L3-20L12-14L16 0Z','M-17 0L-16-6L-4-9L16-6L17 0Z']
  return [[48,39,1],[72,36,.62],[34,47,.64],[20,36,.35],[59,48,.43],[57,28,.37],[79,42,.3],[43,52,.32]].slice(0,count).map(([x,y,s],i)=>{
    const t=kind||[2,1,3,4][i%4]
    return '<g transform="translate('+x+' '+y+') scale('+s+')">'+path('M-21 0L0-4L22 0L1 6Z','#96e7fb')+
      path(silhouettes[t],'#f6ffff')+path(['','M-15-13L4-9L13-16L16 0L3 3L-16 0Z','M3-30L9-22L15 0L4 3L-3-5Z','M3-20L12-14L16 0L4 3L7-10Z','M-16-6L1-3L16-6L17 0L1 3L-17 0Z'][t],'#7fcae9')+
      path('M-16 0L1-2L16 0L1 3Z','#4aabda')+'</g>'
  }).join('')
}
export function tile(i,feature=false,level=2){
  const brush=landscapes[i]
  const ground=({36:9,37:4,38:32,39:4,40:13,41:6,42:6,45:24,47:1,48:16,49:27,50:5})[i]??0
  const [a,b,c,d]=tiles[i===53?19:i===51?7:brush?ground:feature&&(i===2||i===3)?0:i]
  let body=path('M6 38L94 38V52L50 72L6 52Z',d)+path('M50 72V53L94 38V52Z','#0003')+
    path('M6 37L50 17L94 37V45L50 65L6 45Z',c)+path('M50 65V55L94 37V45Z','#0002')+
    path('M6 37L50 17L94 37L50 57Z',a)+path('M6 37L34 33L66 40L94 37L50 57Z',b)
  const surf=path('M17 36l10 -4 8 1 -10 4ZM45 49L59 45L65 46L51 50ZM52 33L66 29L73 32L59 35Z','#d2ffff')
  const palm=path('M55 43L63 17L66 18L60 44Z','#804627')+path('M63 18Q48 7 42 24L60 20Q47 22 51 34L63 21L76 33Q79 21 67 19L85 21Q82 10 63 16L70 6Q59 6 63 18','#197445')
  const lagoon=path('M21 39L32 31L56 29L77 38L55 49L39 47Z','#a2bc3e')+path('M27 39L40 33L53 33L65 39L50 45L39 44Z','#33c7df')
  const trees=path('M29 42V20H34V42ZM55 46V17H61V46Z','#75482c')+path('M12 24L22 12L42 15L47 27L31 33L17 31Z','#14754a')+path('M37 21L50 6L68 8L79 25L58 32L42 29Z','#2c9746')+path('M37 21L50 6L68 8L58 21Z','#70b644')
  if(i===iceId)body+=path('M11 37L50 19L72 29L47 35L31 32ZM44 42L59 38L85 38L53 53Z','#e3fbff')+
    path('M27 28L45 35L39 40L58 48L34 41L40 36ZM42 36L64 31L59 27L69 31Z','#5fb9dc')+
    path('M18 39L29 36L37 37L26 40ZM50 43L65 39L70 40L56 44Z','#ffffff')
  else if(i===51)body+=bergArt(level)
  else if(i===53){
    for(const [x,y,s] of [[40,40,.83],[57,44,1],[27,42,.66],[71,39,.8],[47,48,.7],[62,49,.65],[32,48,.46]].slice(0,level*2+1)){
      body+='<g transform="translate('+x+' '+y+') scale('+s+')">'+
        path('M-2 0Q-9 -10 -3 -19Q4 -28 -2 -40Q10 -29 3 -17Q-1 -8 3 0Z','#12594c')+
        path('M0 -5Q-15 -9 -11 -24Q-7 -18 0 -13M1 -12Q1 -25 13 -29Q11 -16 1 -12','#87c956')+
        path('M0 -2Q1 -12 10 -14Q9 -5 0 -2M-1 -18Q-10 -26 -6 -33L3 -23Z','#408f46')+'</g>'
    }
  }
  else if(brush)body+=landscapeArt(brush[0],level)
  else if(feature&&i===3)body+=peak(50,46,32)
  else if(feature&&i===2)body+=path('M24 41Q49 6 76 41L51 50Z','#bad55d')+path('M48 24Q65 26 76 41L51 50Z','#719732')
  else body+=[
    path('M14 36L37 26L62 33L43 44Z','#a8d856')+path('M46 49l-6 -11 7 6 5 -12 -1 12 9 -5 -7 10M26 39l-5 -9 6 4 5 -10 -1 12 5 -3 -6 7','#51922b')+path('M61 39L68 31L76 33L80 39L74 42Z','#b8b6a0')+path('M68 31L74 42L80 39L76 33Z','#827c6b')+path('M38 30h4v3h-4M56 27h5v4h-5M61 45h4v4h-4','#fff8b3'),
    pine(36,34,24)+pine(56,35,30)+pine(69,43,24)+pine(26,44,23)+pine(46,50,40),
    path('M12 38L32 24L45 24L60 37L39 46Z','#bad55d')+path('M39 46L56 19L68 22L90 39L60 50Z','#97b940')+path('M56 19L64 39L90 39L68 22Z','#719732')+path('M23 43L40 31L52 30L72 46L50 54Z','#b3d94e')+path('M52 30L50 54L72 46Z','#8aaf39'),
    peak(63,39,32)+peak(42,47,44)+peak(65,49,22),
    path('M7 37L31 30L49 21L80 33L92 37L62 43L45 39L28 45Z','#ffdb82')+path('M49 21L45 39L62 43L92 37L80 33Z','#e99742')+path('M24 43L55 34L79 43L50 56Z','#ffcc70')+path('M55 34L50 56L79 43Z','#f4b04c')+path('M30 38v-8l-5 -1v-7h3v5h2v-11h4v8h3v-6h3v9h-6v11Z','#518747'),
    path('M11 37L50 18L89 37L50 55Z','#effbff')+path('M18 37Q34 27 49 33Q33 30 25 40ZM41 47Q61 35 81 37L73 42Q58 39 41 47Z','#acd6ee')+pine(66,36,14,true)+pine(32,45,11,true),
    path('M9 37L29 27L50 30L55 36L36 43L17 41ZM41 52L54 44L74 40L83 42L53 55Z','#94ad45')+path('M23 38l-3 -17h4l2 11 3 -16h3v15l7 -10 -5 17M57 48l-4 -19h4l5 11 5 -21h4l-3 18 9 -8 -7 18','#53792d')+path('M26 16h5v9h-5M64 17h5v9h-5M74 23h4v8h-4','#c77c3d'),
    path('M15 37L31 35L42 38L53 35L65 38L84 37L65 44L54 41L40 45L31 41Z','#60dafa')+path('M27 30l10 -4 8 1 -10 4ZM45 49L59 45L65 46L51 50ZM52 33L66 29L73 32L59 35Z','#c1f7ff')
    ,path('M13 37L40 18L70 36L43 48Z','#99c447')+pine(37,36,26)+pine(66,42,30)+pine(49,49,23),
    path('M12 38L39 15L73 41L44 49ZM44 49L64 23L87 39L59 51Z','#ffcd70')+path('M39 15L44 49L54 36L73 41ZM64 23L59 51L87 39Z','#d67937'),
    peak(46,40,37,true)+pine(28,44,26)+pine(64,44,33)+pine(47,51,25,true),
    trees+palm,
    path('M8 37L50 17L78 30L57 27L40 35L22 34ZM56 51L68 38L85 40Z','#e6f4fa')+path('M25 42l-4 -11 12 5 5 -5 -2 12ZM48 41l2 -10 10 -2 4 11Z','#94744c'),
    path('M34 24L44 20L65 29L44 40L70 47L58 53L29 41L50 30Z','#4bbad9')+pine(24,40,17)+pine(74,40,19),
    lagoon+palm,
    path('M16 20L44 15L74 22L74 44L46 54L15 43Z','#a09ca0')+path('M46 30L74 22V44L46 54Z','#5c5a6a')+path('M16 20L45 10L74 22L46 32Z','#a1c653'),
    surf+path('M13 39L25 26L46 33L54 15L69 18L82 38L52 46Z','#bdbaba')+path('M54 15L82 38L52 46L44 36Z','#6c7182'),
    path('M16 39L29 29L58 26L81 38L54 50L32 48Z','#ffdb85')+path('M28 37L44 29L73 36L48 44Z','#94bb49')+palm,
    surf,surf,
    surf+path('M38 44V33H24V18H30V27H38V12H44V32H55V21H61V37H44V44ZM66 45V27H71V36H78V41H71V45Z','#ff735b'),
    '<g transform="translate(0 16) scale(1 .61)">'+trees+'</g>'+path('M30 46V30H34V46ZM55 49V31H60V49Z','#825331'),
    path('M11 41L31 24L39 10H61L70 26L88 43L54 54L28 50Z','#514655')+
    path('M11 41L31 24L39 10L49 14L34 48Z','#93838a')+
    path('M61 10L70 26L88 43L54 54Z','#342e41')+
    path('M37 11L47 7H57L63 12L58 17L53 16L57 25L53 30L63 45L52 36L47 27L50 22L46 16L40 21L33 24Z','#ff5c27')+
    path('M38 11L48 8H56L62 12L51 14Z','#ffcc47'),
    path('M21 38l-4-11 7 8 2-14 3 14 8-9-6 14ZM52 45l-3-15 6 11 6-19-1 18 8-7-6 13Z','#947735'),
    path('M13 37l9-10 15-1 9 11-18 6ZM45 43l12-15 18 4 7 10-21 6Z','#78546f')+path('M21 30l9-9 10 6-7 6ZM52 35l12-10 10 6-9 5Z','#bf88a5'),
    pine(23,39,25)+pine(51,35,31)+pine(70,43,32)+pine(40,49,37,true),
    surf+trees+path('M30 33l-7 12 9-6 6 6-4-13M56 31l-9 14 10-6 10 8-6-16','#735836'),
    path('M13 40l9-23 22-3 6 21 9-15 15 2 11 20-32 8Z','#984e38')+path('M22 17l19 5 3-8-11-3ZM59 20l9 6 6-4-6-6Z','#ffbc7e')+path('M19 26l18 4-1 5-19-4ZM54 29l26 4 2 4-30-4Z','#e58a56'),
    path('M12 39l11-20 52 1 13 20-36 13Z','#a96c46')+path('M51 33l24-13 13 20-36 13Z','#80513e')+path('M23 19L47 9l28 11-24 13Z','#d4c479'),
    path('M8 36Q43 4 89 36Q59 25 48 42ZM24 46Q50 23 79 42L51 54Z','#ffe097')+path('M43 19Q71 20 89 36L53 37ZM53 35L79 42L51 54Z','#ce8234'),
    path('M16 39l4-21 26 8 9-15 24 9-3 21-29 11Z','#5999cc')+path('M20 18l29-10 30 12-31 12ZM47 52l1-20 9-4-3 21ZM29 43l-2-20 10 4 1 20Z','#eafbff'),
    path('M9 37Q57 56 72 27L93 37 50 57Z','#45c6db')+path('M12 36Q56 52 72 27L75 29Q56 57 12 36','#f7feff'),
    path('M12 39l12-15 14 3 14-12 20 6 14 18-34 11Z','#453946')+path('M20 36l15-6 5 5 14-12 17 4-13 2-17 12-6-5Z','#e47845'),
    path('M14 35l22 5 7-19 12 12 22-4-13 11 5 5-14-8-13 11-4-6ZM38 40l7 4 8-10-9-8Z','#b5a695'),
    path('M16 39l4-11 12-6 12 10-4 10ZM47 43l12-15 12 1 13 10-21 9Z','#6e7839')+path('M20 28l13-8 10 10-13 3ZM54 34l8-10 11 3-5 9Z','#989d42')
  ][i]
  return '<svg class="tile" viewBox="0 0 100 76" aria-hidden="true">'+body+'</svg>'
}
export function placeTile(type){
  if(type==='Castle'||type==='Fort')return strongholdTile(type==='Castle')
  const home=(x,y,s,c)=>`<g transform="translate(${x} ${y}) scale(${s})">`+
    path('M-11 -17H11V0H-11Z','#ffe6b4')+path('M3 -17H11V0H3Z','#d69e64')+
    path('M-15 -14L-5 -26H6L16 -14Z',c)+path('M-3 0V-9H2V0Z','#6e4135')+'</g>'
  return '<svg class="tile" viewBox="0 0 100 76" aria-hidden="true">'+
    path('M6 47L50 27L94 47V53L50 72L6 53Z','#81573c')+path('M6 47L50 27L94 47L50 66Z','#9db959')+
    (type==='City'?home(35,38,.93,'#be5232')+home(69,42,1.2,'#ae3725')+path('M38 48V19H61V48Z','#e7dbb8')+path('M33 22L49 1L67 22Z','#5879a3'):
    type==='Town'?home(45,43,1.46,'#758597')+home(73,45,.74,'#dd9354'):'')+
    home(29,51,.91,'#bc5033')+home(60,54,1.03,'#e36d43')+'</svg>'
}

// Miniature isometric farm tools use the map's soil, roof and sail colors.
export function ruralTile(kind){
  const field=kind==='Field',farm=kind==='Farm',mill=kind==='Windmill'
  let body=path('M5 43L50 23L95 43V51L50 72L5 51Z','#965f37')+
    path('M50 64L95 43V51L50 72Z','#774531')+
    path('M5 43L50 22L95 43L50 64Z',field?'#b97b37':'#8bae43')
  if(field||farm)for(let i=0;i<(farm?4:7);i++){
    body+='<path d="M'+(49+i*6)+' '+(26+i*2.8)+'l-35 17" fill="none" stroke="'+(i%2?'#ffc659':'#ffe384')+'" stroke-width="4"/>'
  }
  if(kind==='Orchard'){
    for(let j=0;j<3;j++)for(let i=0;i<3;i++)body+='<g transform="translate('+(50+(i-j)*14)+' '+(29+(i+j)*6.9)+')">'+
      path('M-2 0v-12h4V0Z','#744733')+path('M-9 -12L-6 -19L1 -22L8 -18L9 -9L2 -6L-6 -7Z','#29683c')+
      path('M-9 -12L-6 -19L1 -22L8 -18L2 -11Z','#74b542')+path('M-5 -14h3v3h-3ZM3 -17h3v3H3Z','#ff8150')+'</g>'
  }
  if(farm)body+=path('M36 28L49 15L65 25V46L36 46Z','#fff0d1')+
    path('M65 25L82 20V38L65 46Z','#c26636')+path('M29 29L48 9L68 28H61L48 17L37 29Z','#883224')+
    path('M48 9L67 5L86 22L68 28Z','#da4a31')+path('M43 46V32H56V46Z','#744328')
  if(mill){
    body+=path('M38 48L42 17H59L65 48L52 54Z','#ffe9bd')+path('M55 19H59L65 48L52 54Z','#d1a071')+
      path('M36 20L50 4L65 20L50 24Z','#bc412c')+path('M46 51V41H52V53Z','#694534')
    for(let i=0;i<4;i++)body+='<g transform="translate(48 30) rotate('+(i*90+32)+')">'+path('M-1 0V-25H2V0Z','#6d3828')+path('M2 -24H9V-9H2Z','#fff6da')+'</g>'
    body+='<circle cx="48" cy="30" r="3.5" fill="#6d3828"/>'
  }
  return '<svg class="tile" viewBox="0 0 100 76" aria-hidden="true">'+body+'</svg>'
}
function strongholdTile(castle){
  const light=castle?'#e6deca':'#c49868',shade=castle?'#9d968e':'#78513d'
  function tower(x,y,h){
    return `<g transform="translate(${x} ${y})">`+
      path(`M-8 0V-${h}H8V0Z`,light)+path(`M2 0V-${h}H8V0Z`,shade)+
      path(`M-3 -9V-${h-4}H0V-9Z`,'#483a3b')+
      (castle?path(`M-11 -${h}L0 -${h+16}L11 -${h}Z`,'#425575')+
        path(`M-11 -${h}L0 -${h+16}L3 -${h}Z`,'#708bb1'):
        path(`M-10 -${h-3}v-8h5v4h4v-4h4v4h3v-4h4v8z`,'#e7bd85'))+'</g>'
  }
  return '<svg class="tile" viewBox="0 0 100 76" aria-hidden="true">'+
    path('M4 49L50 26L96 49V54L50 75L4 54Z','#81573c')+path('M4 49L50 26L96 49L50 70Z','#99af55')+
    path('M18 46L34 30H66L82 46V54H18Z',shade)+tower(34,42,18)+tower(66,42,18)+
    (castle?tower(50,43,26):path('M37 43V26H64V43Z','#e4c08e')+path('M33 28L41 17H59L68 28Z','#a24231'))+
    path('M20 39H80V55H20Z',light)+path('M20 39H80V42H20Z',shade)+tower(23,55,19)+tower(77,55,19)+
    path('M39 58V36H61V58Z',shade)+path('M43 58V50A7 7 0 0 1 57 50V58Z','#443836')+
    path('M43 58H57L62 64L50 70L38 64Z','#dcac72')+'</svg>'
}
