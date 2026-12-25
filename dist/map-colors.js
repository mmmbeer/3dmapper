import {isColor} from './banners.js'
import {inkColors} from './black-ink.js'

// Group by map feature, keeping UI order independent of preset definitions.
export const groups={
  'Page and lettering':{paper:'Paper',ink:'Line ink',label:'Labels',frame:'Border & scale',accent:'Compass accent',grid:'Hex grid'},
  Water:{sea:'Sea',deep:'Deep water',shallows:'Shallows',coast:'Coastline',wave:'Waves',reef:'Reefs',river:'Rivers',lake:'Lakes'},
  Landscape:{land:'Land',grass:'Grasslands',forest:'Forests',marsh:'Wetlands',sand:'Sand',plateau:'Plateaus',badlands:'Badlands',salt:'Salt flats',hill:'Hills',stone:'Rock & mountains',snow:'Snow & ice',lava:'Lava',flower:'Flowers & fungi'},
  'Places and paths':{road:'Roads',bridge:'Bridges',wall:'Walls',roof:'Roofs',field:'Fields',orchard:'Orchards'}
}
export const roles=Object.assign({},...Object.values(groups))
// Each color style remembers its last scheme. The swatches belong to the
// scheme, so the same customized palette can be used across illustrations.
export const styles={
  watercolor:{name:'Ink & watercolor',scheme:'watercolor'},
  ink:{name:'Tolkien · Black ink',scheme:'ink'},
  woodcut:{name:'Woodcut',scheme:'block'},
  portolan:{name:'Portolan chart',scheme:'sepia'},
  survey:{name:'Topographic survey',scheme:'alpine'},
  hexcrawl:{name:'Classic hexcrawl',scheme:'park'},
  storybook:{name:'Storybook',scheme:'summer'},
  illuminated:{name:'Illuminated manuscript',scheme:'dungeon'},
  moonlight:{name:'Moonlit atlas',scheme:'night'},
  brush:{name:'Ink wash',scheme:'jade'}
}
export const schemes={
  watercolor:{name:'Classic watercolor',colors:{
    paper:'#f4e4bf',ink:'#412f24',label:'#412f24',frame:'#412f24',accent:'#a3462c',grid:'#412f24',
    sea:'#88b8b5',deep:'#396578',shallows:'#f4e4bf',coast:'#412f24',wave:'#396578',reef:'#396578',river:'#357e90',lake:'#357e90',
    land:'#f4e4bf',grass:'#a7a150',forest:'#65804d',marsh:'#357e90',sand:'#ca8737',plateau:'#b79863',badlands:'#b95c36',salt:'#fff9eb',hill:'#65804d',stone:'#412f24',snow:'#fffbed',lava:'#c2512a',flower:'#a3462c',
    road:'#a3462c',bridge:'#412f24',wall:'#f4e4bf',roof:'#a3462c',field:'#a3462c',orchard:'#65804d'
  }},
  dungeon:{name:'D&D',colors:{
    paper:'#f2d49d',ink:'#341c19',label:'#561818',frame:'#641e16',accent:'#ad2619',grid:'#654228',
    sea:'#33768a',deep:'#123b5b',shallows:'#a2cfbf',coast:'#341c19',wave:'#123b5b',reef:'#b55738',river:'#155380',lake:'#23799a',
    land:'#ecc380',grass:'#ac9949',forest:'#355834',marsh:'#447067',sand:'#cf752c',plateau:'#ae8250',badlands:'#a94123',salt:'#fff1cf',hill:'#94511f',stone:'#654244',snow:'#fff1d1',lava:'#df300a',flower:'#98324c',
    road:'#972512',bridge:'#57291a',wall:'#ffeacf',roof:'#ae2115',field:'#c67c26',orchard:'#778235'
  }},
  sepiaPencil:{name:'Sepia & pencil',colors:{
    paper:'#f4e6c9',ink:'#37332f',label:'#37332f',frame:'#473831',accent:'#904d31',grid:'#675c50',
    sea:'#b4aaa0',deep:'#4d5558',shallows:'#ede2cc',coast:'#37332f',wave:'#525150',reef:'#754934',river:'#505960',lake:'#747a7d',
    land:'#ecd8b2',grass:'#a8895f',forest:'#625741',marsh:'#716d5d',sand:'#b97d46',plateau:'#ac976e',badlands:'#985f40',salt:'#fff8ed',hill:'#775839',stone:'#494747',snow:'#fff8e6',lava:'#87432b',flower:'#904d31',
    road:'#84422a',bridge:'#473831',wall:'#f4e6c9',roof:'#824329',field:'#ab794b',orchard:'#625741'
  }},
  sepia:{name:'Sepia',colors:{
    paper:'#f5e0b6',ink:'#482b18',label:'#482b18',frame:'#5f3518',accent:'#9f5026',grid:'#764623',
    sea:'#c7a272',deep:'#71401e',shallows:'#f7e8cc',coast:'#582d14',wave:'#71401e',reef:'#9f5026',river:'#704321',lake:'#855634',
    land:'#f0d3a0',grass:'#c09357',forest:'#73502d',marsh:'#8e6b49',sand:'#b06929',plateau:'#bd985a',badlands:'#945629',salt:'#fff2dc',hill:'#955c2e',stone:'#694227',snow:'#fff2d8',lava:'#a74116',flower:'#9f5026',
    road:'#883e1c',bridge:'#582d14',wall:'#f7e8cc',roof:'#883e1c',field:'#b06929',orchard:'#73502d'
  }},
  pencil:{name:'Pencil',colors:{
    paper:'#fafafa',ink:'#292929',label:'#222222',frame:'#313131',accent:'#505050',grid:'#646464',
    sea:'#c9c9c9',deep:'#595959',shallows:'#f7f7f7',coast:'#262626',wave:'#707070',reef:'#505050',river:'#404040',lake:'#777777',
    land:'#f6f6f6',grass:'#cecece',forest:'#666666',marsh:'#989898',sand:'#a6a6a6',plateau:'#999999',badlands:'#777777',salt:'#fdfdfd',hill:'#707070',stone:'#515151',snow:'#ffffff',lava:'#333333',flower:'#565656',
    road:'#474747',bridge:'#343434',wall:'#fafafa',roof:'#515151',field:'#858585',orchard:'#666666'
  }},
  park:{name:'National Park',colors:{
    paper:'#f9f3de',ink:'#223d32',label:'#153d32',frame:'#184c3a',accent:'#d05121',grid:'#48594c',
    sea:'#6dbbd5',deep:'#14638e',shallows:'#c3e6dc',coast:'#1e5152',wave:'#286885',reef:'#d77739',river:'#116597',lake:'#3199bb',
    land:'#ecedc4',grass:'#a6bf62',forest:'#216647',marsh:'#478779',sand:'#e5a343',plateau:'#ba965d',badlands:'#b05733',salt:'#fffff3',hill:'#69804a',stone:'#83593d',snow:'#fffef7',lava:'#d13c1a',flower:'#c3466c',
    road:'#c74c14',bridge:'#64452b',wall:'#f9f3de',roof:'#a13920',field:'#e6ac3d',orchard:'#639338'
  }},
  autumn:{name:'Autumn',colors:{
    paper:'#f9e7c4',ink:'#46211c',label:'#5b181e',frame:'#58271e',accent:'#ae3322',grid:'#72513f',
    sea:'#809d9a',deep:'#354e61',shallows:'#e5dbaa',coast:'#4b3330',wave:'#354e61',reef:'#ac562c',river:'#245269',lake:'#547e88',
    land:'#f6d59e',grass:'#d49636',forest:'#b04a20',marsh:'#828144',sand:'#d97825',plateau:'#b98651',badlands:'#ad442a',salt:'#fff3d8',hill:'#a15126',stone:'#623d38',snow:'#fff7dc',lava:'#d33612',flower:'#9f1d44',
    road:'#822232',bridge:'#563120',wall:'#f9e7c4',roof:'#912519',field:'#de981e',orchard:'#898331'
  }},
  alpine:{name:'Alpine',colors:{
    paper:'#f2f5f6',ink:'#263346',label:'#243551',frame:'#32465f',accent:'#944138',grid:'#465469',
    sea:'#749ebf',deep:'#193962',shallows:'#dbf6ff',coast:'#293f54',wave:'#2e5374',reef:'#52777c',river:'#1b508c',lake:'#438db9',
    land:'#e1e9e6',grass:'#98b7a6',forest:'#286161',marsh:'#4a9199',sand:'#b69e84',plateau:'#aa916e',badlands:'#a6604f',salt:'#fafefe',hill:'#55716d',stone:'#4b5677',snow:'#ffffff',lava:'#ba462b',flower:'#865182',
    road:'#93433d',bridge:'#374655',wall:'#f2f5f6',roof:'#733541',field:'#c6ac75',orchard:'#508570'
  }},
  block:{name:'Lampblack & ochre',colors:{
    paper:'#f9eaca',ink:'#28221c',label:'#28221c',frame:'#28221c',accent:'#ad4124',grid:'#60412b',
    sea:'#d7c299',deep:'#827960',shallows:'#f9eaca',coast:'#28221c',wave:'#564937',reef:'#ad4124',river:'#43575b',lake:'#788985',
    land:'#f6e3b9',grass:'#c39750',forest:'#484832',marsh:'#788985',sand:'#ce8632',plateau:'#bc8c4a',badlands:'#9a4826',salt:'#fffbee',hill:'#826335',stone:'#514334',snow:'#fff6dc',lava:'#ad4124',flower:'#ad4124',
    road:'#ad4124',bridge:'#28221c',wall:'#f9eaca',roof:'#ad4124',field:'#ce8632',orchard:'#484832'
  }},
  summer:{name:'Summer meadow',colors:{
    paper:'#fff5d9',ink:'#392c41',label:'#48233c',frame:'#255565',accent:'#f0593e',grid:'#425969',
    sea:'#56bfce',deep:'#24639b',shallows:'#b9f5d9',coast:'#255565',wave:'#e2ffff',reef:'#f05966',river:'#1477af',lake:'#369fc5',
    land:'#fcdf96',grass:'#a9d45c',forest:'#18835e',marsh:'#389894',sand:'#f2ab48',plateau:'#c39464',badlands:'#c25642',salt:'#fff9f2',hill:'#64a54e',stone:'#816585',snow:'#fffdfa',lava:'#ed4831',flower:'#ec5282',
    road:'#ac4128',bridge:'#702e39',wall:'#fff5d9',roof:'#ef5042',field:'#eda439',orchard:'#64a54e'
  }},
  night:{name:'Midnight & gold',colors:{
    paper:'#101a34',ink:'#ffdf97',label:'#fff1c8',frame:'#fdd17c',accent:'#ff9259',grid:'#c1ccec',
    sea:'#142446',deep:'#080e26',shallows:'#25738a',coast:'#ffe9b0',wave:'#91ddfb',reef:'#ff968e',river:'#79d8ed',lake:'#4584c5',
    land:'#284361',grass:'#416879',forest:'#224f52',marsh:'#299997',sand:'#976449',plateau:'#95785a',badlands:'#bd6958',salt:'#d2e9f7',hill:'#658997',stone:'#9482aa',snow:'#fff7dc',lava:'#ff6749',flower:'#ffa3bd',
    road:'#ffae65',bridge:'#ffdf97',wall:'#101a34',roof:'#ff9259',field:'#b48259',orchard:'#71b998'
  }},
  jade:{name:'Jade & vermilion',colors:{
    paper:'#faf6e9',ink:'#1c2b2c',label:'#232a2a',frame:'#384646',accent:'#b7422a',grid:'#535249',
    sea:'#bdcfcc',deep:'#729195',shallows:'#faf6e9',coast:'#495857',wave:'#638182',reef:'#ae6545',river:'#38787e',lake:'#679d99',
    land:'#f0ebd5',grass:'#bec58d',forest:'#326558',marsh:'#70a898',sand:'#d4a66b',plateau:'#b7a16b',badlands:'#a85738',salt:'#fffdec',hill:'#768e74',stone:'#35434f',snow:'#fffffa',lava:'#c04028',flower:'#bc6264',
    road:'#9e492c',bridge:'#503628',wall:'#faf6e9',roof:'#b7422a',field:'#cca656',orchard:'#6c8557'
  }},
  ink:{name:'Black ink',colors:inkColors}
}

const prefix='hexgrove.regional.'
const storageKey=id=>prefix+(id==='watercolor'?'colors':id==='ink'?'ink':'scheme.'+id)
export function colorState(store){
  const read=key=>{try{return store?.getItem(key)}catch{return null}}
  const write=(key,value)=>{try{store?.setItem(key,value)}catch{}}
  const saved=read(prefix+'style')
  let style=Object.hasOwn(styles,saved)?saved:'watercolor'
  const schemeKey=()=>prefix+'scheme'+(style==='watercolor'?'':'.'+style)
  const choices=new Map()
  function selected(){
    const value=choices.get(style)??read(schemeKey())
    return Object.hasOwn(schemes,value)&&value!=='ink'?value:styles[style].scheme
  }
  let scheme=selected()
  const edits=new Map()
  const id=()=>style==='ink'?'ink':scheme
  function current(){
    const name=id()
    if(!edits.has(name)){
      const colors={...schemes[name].colors}
      try{
        const obj=JSON.parse(read(storageKey(name)))
        for(const key of Object.keys(colors))if(isColor(obj?.[key]))colors[key]=obj[key].toLowerCase()
        // Existing maps used six settings. Preserve custom accents that
        // followed another pigment before they had their own controls.
        if(name==='watercolor'){
          for(const [source,targets] of Object.entries({ink:['label','frame','grid','stone','bridge','coast'],
            paper:['land','wall','shallows'],road:['roof','accent','field','flower'],river:['lake','marsh'],forest:['hill','orchard']})){
            if(isColor(obj?.[source]))for(const k of targets)if(!isColor(obj[k]))colors[k]=colors[source]
          }
        }
      }catch{}
      edits.set(name,colors)
    }
    return edits.get(name)
  }
  return {
    get scheme(){return scheme},
    get style(){return style},
    get colors(){return current()},
    get defaults(){return schemes[id()].colors},
    get swatches(){
      // Keep original chips when the last feature using one is changed.
      return [...new Set([...Object.values(this.defaults),...Object.values(current())])]
    },
    setStyle(value){
      if(!Object.hasOwn(styles,value))return
      style=value;scheme=selected();write(prefix+'style',style)
    },
    setScheme(value){
      if(style==='ink'||!Object.hasOwn(schemes,value)||value==='ink')return
      scheme=value;choices.set(style,value);write(schemeKey(),scheme)
    },
    change(key,hex){
      if(!Object.hasOwn(current(),key)||!isColor(hex))return
      current()[key]=hex.toLowerCase()
      write(storageKey(id()),JSON.stringify(current()))
    },
    reset(){
      edits.set(id(),{...this.defaults})
      write(storageKey(id()),JSON.stringify(current()))
    }
  }
}
