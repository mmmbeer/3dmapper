import {isColor} from './banners.js'
import {inkColors} from './black-ink.js'

// Group by map feature, keeping UI order independent of preset definitions.
export const groups={
  'Page and lettering':{paper:'Paper',ink:'Line ink',label:'Labels',frame:'Border & scale',accent:'Compass accent',grid:'Hex grid'},
  Water:{sea:'Sea',deep:'Deep water',shallows:'Shallows',coast:'Coastline',wave:'Waves',reef:'Reefs',river:'Rivers',lake:'Lakes'},
  Landscape:{land:'Land',grass:'Grasslands',forest:'Forests',marsh:'Wetlands',sand:'Sand',hill:'Hills',stone:'Rock & mountains',snow:'Snow & ice',lava:'Lava',flower:'Flowers & fungi'},
  'Places and paths':{road:'Roads',bridge:'Bridges',wall:'Walls',roof:'Roofs',field:'Fields',orchard:'Orchards'}
}
export const roles=Object.assign({},...Object.values(groups))
export const schemes={
  watercolor:{name:'Classic watercolor',colors:{
    paper:'#f4e4bf',ink:'#412f24',label:'#412f24',frame:'#412f24',accent:'#a3462c',grid:'#412f24',
    sea:'#88b8b5',deep:'#396578',shallows:'#f4e4bf',coast:'#412f24',wave:'#396578',reef:'#396578',river:'#357e90',lake:'#357e90',
    land:'#f4e4bf',grass:'#a7a150',forest:'#65804d',marsh:'#357e90',sand:'#ca8737',hill:'#65804d',stone:'#412f24',snow:'#fffbed',lava:'#c2512a',flower:'#a3462c',
    road:'#a3462c',bridge:'#412f24',wall:'#f4e4bf',roof:'#a3462c',field:'#a3462c',orchard:'#65804d'
  }},
  dungeon:{name:'D&D',colors:{
    paper:'#f2d49d',ink:'#341c19',label:'#561818',frame:'#641e16',accent:'#ad2619',grid:'#654228',
    sea:'#33768a',deep:'#123b5b',shallows:'#a2cfbf',coast:'#341c19',wave:'#123b5b',reef:'#b55738',river:'#155380',lake:'#23799a',
    land:'#ecc380',grass:'#ac9949',forest:'#355834',marsh:'#447067',sand:'#cf752c',hill:'#94511f',stone:'#654244',snow:'#fff1d1',lava:'#df300a',flower:'#98324c',
    road:'#972512',bridge:'#57291a',wall:'#ffeacf',roof:'#ae2115',field:'#c67c26',orchard:'#778235'
  }},
  sepiaPencil:{name:'Sepia & pencil',colors:{
    paper:'#f4e6c9',ink:'#37332f',label:'#37332f',frame:'#473831',accent:'#904d31',grid:'#675c50',
    sea:'#b4aaa0',deep:'#4d5558',shallows:'#ede2cc',coast:'#37332f',wave:'#525150',reef:'#754934',river:'#505960',lake:'#747a7d',
    land:'#ecd8b2',grass:'#a8895f',forest:'#625741',marsh:'#716d5d',sand:'#b97d46',hill:'#775839',stone:'#494747',snow:'#fff8e6',lava:'#87432b',flower:'#904d31',
    road:'#84422a',bridge:'#473831',wall:'#f4e6c9',roof:'#824329',field:'#ab794b',orchard:'#625741'
  }},
  sepia:{name:'Sepia',colors:{
    paper:'#f5e0b6',ink:'#482b18',label:'#482b18',frame:'#5f3518',accent:'#9f5026',grid:'#764623',
    sea:'#c7a272',deep:'#71401e',shallows:'#f7e8cc',coast:'#582d14',wave:'#71401e',reef:'#9f5026',river:'#704321',lake:'#855634',
    land:'#f0d3a0',grass:'#c09357',forest:'#73502d',marsh:'#8e6b49',sand:'#b06929',hill:'#955c2e',stone:'#694227',snow:'#fff2d8',lava:'#a74116',flower:'#9f5026',
    road:'#883e1c',bridge:'#582d14',wall:'#f7e8cc',roof:'#883e1c',field:'#b06929',orchard:'#73502d'
  }},
  pencil:{name:'Pencil',colors:{
    paper:'#fafafa',ink:'#292929',label:'#222222',frame:'#313131',accent:'#505050',grid:'#646464',
    sea:'#c9c9c9',deep:'#595959',shallows:'#f7f7f7',coast:'#262626',wave:'#707070',reef:'#505050',river:'#404040',lake:'#777777',
    land:'#f6f6f6',grass:'#cecece',forest:'#666666',marsh:'#989898',sand:'#a6a6a6',hill:'#707070',stone:'#515151',snow:'#ffffff',lava:'#333333',flower:'#565656',
    road:'#474747',bridge:'#343434',wall:'#fafafa',roof:'#515151',field:'#858585',orchard:'#666666'
  }},
  park:{name:'National Park',colors:{
    paper:'#f9f3de',ink:'#223d32',label:'#153d32',frame:'#184c3a',accent:'#d05121',grid:'#48594c',
    sea:'#6dbbd5',deep:'#14638e',shallows:'#c3e6dc',coast:'#1e5152',wave:'#286885',reef:'#d77739',river:'#116597',lake:'#3199bb',
    land:'#ecedc4',grass:'#a6bf62',forest:'#216647',marsh:'#478779',sand:'#e5a343',hill:'#69804a',stone:'#83593d',snow:'#fffef7',lava:'#d13c1a',flower:'#c3466c',
    road:'#c74c14',bridge:'#64452b',wall:'#f9f3de',roof:'#a13920',field:'#e6ac3d',orchard:'#639338'
  }},
  autumn:{name:'Autumn',colors:{
    paper:'#f9e7c4',ink:'#46211c',label:'#5b181e',frame:'#58271e',accent:'#ae3322',grid:'#72513f',
    sea:'#809d9a',deep:'#354e61',shallows:'#e5dbaa',coast:'#4b3330',wave:'#354e61',reef:'#ac562c',river:'#245269',lake:'#547e88',
    land:'#f6d59e',grass:'#d49636',forest:'#b04a20',marsh:'#828144',sand:'#d97825',hill:'#a15126',stone:'#623d38',snow:'#fff7dc',lava:'#d33612',flower:'#9f1d44',
    road:'#822232',bridge:'#563120',wall:'#f9e7c4',roof:'#912519',field:'#de981e',orchard:'#898331'
  }},
  alpine:{name:'Alpine',colors:{
    paper:'#f2f5f6',ink:'#263346',label:'#243551',frame:'#32465f',accent:'#944138',grid:'#465469',
    sea:'#749ebf',deep:'#193962',shallows:'#dbf6ff',coast:'#293f54',wave:'#2e5374',reef:'#52777c',river:'#1b508c',lake:'#438db9',
    land:'#e1e9e6',grass:'#98b7a6',forest:'#286161',marsh:'#4a9199',sand:'#b69e84',hill:'#55716d',stone:'#4b5677',snow:'#ffffff',lava:'#ba462b',flower:'#865182',
    road:'#93433d',bridge:'#374655',wall:'#f2f5f6',roof:'#733541',field:'#c6ac75',orchard:'#508570'
  }},
  ink:{name:'Black ink',colors:inkColors}
}

const prefix='hexgrove.regional.'
const storageKey=id=>prefix+(id==='watercolor'?'colors':id==='ink'?'ink':'scheme.'+id)
export function colorState(store){
  const read=key=>{try{return store?.getItem(key)}catch{return null}}
  const write=(key,value)=>{try{store?.setItem(key,value)}catch{}}
  const saved=read(prefix+'scheme')
  let scheme=Object.hasOwn(schemes,saved)&&saved!=='ink'?saved:'watercolor'
  let style=read(prefix+'style')==='ink'?'ink':'watercolor'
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
      if(!['ink','watercolor'].includes(value))return
      style=value;write(prefix+'style',style)
    },
    setScheme(value){
      if(!Object.hasOwn(schemes,value)||value==='ink')return
      scheme=value;write(prefix+'scheme',scheme)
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
