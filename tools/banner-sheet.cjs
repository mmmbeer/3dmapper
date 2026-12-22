// Rebuild with node tools/banner-sheet.cjs (requires sharp for authoring only).
// Simplified planes traced from the six silhouettes credited in dist/banner-art.txt.
// Each half uses 108 x 74 units. Positive values catch light, negatives face away.
// The neutral face has level 0 so it retains the exact color chosen in the editor.
const sharp=require('sharp')
const path=require('node:path')
const shapes=[]
let half=''
function plane(level,points){
  const l=128+level
  half+='<polygon fill="rgb('+l+','+l+','+l+')" points="'+points+'"/>'
}
function finish(){
  shapes.push(half)
  half=''
}
function leaf(x,y,tipX,tipY,cornerX,cornerY,backX,backY){
  plane(-18,[x,y,cornerX,cornerY,tipX,tipY,backX,backY])
  plane(35,[x,y,cornerX,cornerY,tipX,tipY])
}
// Crown. The notched ends sit behind a folded return.
plane(-31,'1,32 42,29 44,60 2,66 13,48')
plane(-9,'1,32 34,32 13,48')
plane(-48,'13,48 44,60 2,66')
plane(-74,'22,49 42,36 44,60')
plane(0,'17,18 65,13 109,13 109,46 66,46 22,51')
plane(31,'17,18 65,13 109,13 109,16 64,16 23,20')
plane(15,'17,18 23,20 22,51')
plane(-27,'22,51 26,47 66,43 109,43 109,46 66,46')
plane(-13,'23,20 39,18 26,47 22,51')
finish()
// Atlas. Vertical rolled ends with a visible hollow at the top.
plane(0,'14,14 109,14 109,48 14,48')
plane(26,'14,14 109,14 109,17 14,17')
plane(-31,'14,45 109,45 109,48 14,48')
plane(-32,'23,14 32,17 27,48 19,48')
plane(-22,'2,8 26,8 26,46 21,51 8,51 2,47')
plane(8,'2,8 8,10 8,51 2,47')
plane(37,'8,10 15,11 15,51 8,51')
plane(-48,'21,10 26,8 26,46 21,51')
plane(43,'2,8 8,4 21,4 26,8 20,12 8,12')
plane(-70,'7,8 11,6 19,6 21,8 17,10 10,10')
finish()
// Imperial. Upswept, folded ends and a raised center panel.
plane(-28,'1,4 13,14 32,15 42,34 35,49 13,48 5,39')
plane(19,'1,4 13,14 32,15 28,21 8,19')
plane(-7,'1,4 8,19 19,38 5,39')
plane(-51,'5,39 19,38 35,49 13,48')
plane(-72,'20,23 34,14 47,19 41,45 19,38')
plane(0,'29,20 69,14 104,14 109,9 109,51 104,47 69,47 32,51')
plane(34,'29,20 69,14 104,14 109,9 109,15 105,17 70,17 35,22')
plane(-29,'32,51 36,47 70,44 105,44 109,47 109,51 104,47 69,47')
plane(11,'29,20 35,22 36,47 32,51')
plane(-24,'37,32 45,24 52,32 45,40')
plane(46,'37,32 45,24 45,35')
plane(18,'45,24 52,32 45,35')
finish()
// Grove. Two-tone leaves wrap around the outer folds.
plane(-38,'14,47 46,37 63,46 48,57 28,55')
leaf(40,47,13,5,14,24,32,18)
leaf(34,52,1,29,9,47,20,32)
leaf(34,51,6,62,16,51,24,65)
leaf(43,50,33,70,26,58,44,64)
plane(-53,'35,18 56,25 63,46 48,57 36,48')
plane(0,'35,18 55,13 89,16 109,14 109,46 90,48 57,45 36,49')
plane(30,'35,18 55,13 89,16 109,14 109,17 89,19 55,16 40,20')
plane(-27,'36,49 41,45 57,42 90,45 109,43 109,46 90,48 57,45')
plane(12,'35,18 40,20 41,45 36,49')
leaf(40,48,29,30,27,42,38,34)
finish()
// Baroque. The ends turn back under the writing surface in two broad curls.
plane(-41,'3,36 66,34 67,54 60,62 37,62 31,56 14,53 3,47')
plane(-68,'11,45 61,40 66,53 22,53')
plane(2,'10,52 51,47 63,52 30,57')
plane(-21,'30,57 63,52 67,54 60,62 37,62')
plane(-55,'30,57 44,56 50,62 37,62')
plane(0,'3,28 10,19 30,15 72,12 109,12 109,45 73,45 18,49 3,47')
plane(31,'3,28 10,19 30,15 72,12 109,12 109,15 73,15 30,18 14,23')
plane(-30,'3,28 10,19 14,23 14,44 3,47')
plane(14,'14,23 30,18 21,44 14,44')
plane(-25,'3,47 14,44 73,42 109,42 109,45 73,45 18,49')
finish()
// Harvest. Squared field with a tied end, leaves and pendant.
plane(-28,'6,9 31,12 29,53 19,65 6,55')
leaf(21,23,2,3,3,16,15,8)
leaf(21,22,24,3,16,10,30,13)
plane(0,'1,20 9,14 109,14 109,47 10,47 1,42')
plane(31,'1,20 9,14 109,14 109,17 10,17')
plane(-27,'1,42 9,44 109,44 109,47 10,47')
plane(-18,'7,16 16,14 17,47 7,49')
plane(28,'7,16 11,15 11,48 7,49')
plane(-5,'3,50 12,44 22,49 19,57 10,60 3,56')
plane(32,'3,50 12,44 10,53')
plane(-48,'3,56 10,53 22,49 19,57 10,60')
finish()

async function render(){
  const width=648,height=222*shapes.length
  const rows=shapes.map((s,i)=>'<g transform="translate(0 '+i*74+')">'+s+'<g transform="translate(216 0) scale(-1 1)">'+s+'</g></g>')
  const svg='<svg width="'+width+'" height="'+height+'" viewBox="0 0 216 '+74*shapes.length+'" xmlns="http://www.w3.org/2000/svg">'+rows.join('')+'</svg>'
  const data=await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer()
  const sheet=Buffer.alloc(data.length*2)
  for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue
    const level=data[i]-128
    sheet.fill(level>0?255:0,i,i+3)
    sheet[i+3]=Math.round(Math.abs(level)*255/128)
    sheet.fill(255,data.length+i,data.length+i+3)
    sheet[data.length+i+3]=data[i+3]
  }
  await sharp(sheet,{raw:{width,height:height*2,channels:4}}).png({compressionLevel:9})
    .toFile(path.join(__dirname,'../dist/banner-art.png'))
}
render()
