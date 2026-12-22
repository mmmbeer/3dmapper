// Rebuild with node tools/banner-sheet.cjs (requires sharp for authoring only).
// Simplified planes based on the six silhouettes credited in dist/banner-art.txt.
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
// Draw in final screen units. The writing surface is level where each end
// meets the stretchable center of the banner.
// Crown. A single return between the ribbon and each swallowtail.
plane(-29,'1,26 30,26 30,56 1,56 10,41')
plane(4,'1,26 30,26 30,29 3,29')
plane(-42,'3,53 30,53 30,56 1,56')
plane(-69,'17,48 30,44 30,56')
plane(0,'17,16 33,13 109,13 109,46 33,46 17,49')
plane(30,'17,16 33,13 109,13 109,16 33,16 20,18')
plane(-25,'17,49 20,45 33,43 109,43 109,46 33,46')
plane(-10,'17,16 20,18 20,45 17,49')
finish()
// Atlas. Keep each full roll outside the type area.
plane(0,'10,14 109,14 109,47 10,47')
plane(26,'10,14 109,14 109,17 10,17')
plane(-27,'10,44 109,44 109,47 10,47')
plane(-25,'12,14 17,17 17,44 12,47')
plane(-7,'1,12 14,12 14,48 11,51 4,51 1,48')
plane(32,'3,13 7,14 7,51 4,51 3,50')
plane(-39,'10,14 14,12 14,48 11,51 10,51')
plane(43,'1,12 4,9 11,9 14,12 11,15 4,15')
plane(-66,'4,12 6,11 10,11 11,12 9,13 6,13')
finish()
// Imperial. A shield point with one small inset diamond.
plane(0,'1,30 16,14 34,12 109,12 109,48 34,48 16,46')
plane(33,'1,30 16,14 34,12 109,12 109,15 34,15 18,17')
plane(-31,'1,30 18,43 34,45 109,45 109,48 34,48 16,46')
plane(-12,'1,30 18,17 28,30 18,43')
plane(-44,'10,30 18,20 26,30 18,40')
plane(48,'11,30 18,21 18,30')
plane(22,'18,21 25,30 18,30')
plane(4,'11,30 18,30 18,38')
plane(-19,'18,30 25,30 18,38')
finish()
// Grove. A small sprig on each side, with the stems tucked under the band.
plane(-38,'7,35 24,20 33,30 22,46')
leaf(25,33,8,10,9,23,21,14)
leaf(24,38,1,28,8,38,14,27)
leaf(25,39,7,51,13,41,20,49)
plane(0,'21,17 33,13 109,13 109,46 33,46 21,42')
plane(33,'21,17 33,13 109,13 109,16 33,16 24,19')
plane(-28,'21,42 24,40 33,43 109,43 109,46 33,46')
plane(-14,'21,17 24,19 24,40 21,42')
finish()
// Baroque. Wide curled returns under a shallow arch.
plane(-26,'1,32 29,36 29,52 25,56 12,56 4,51 1,45')
plane(-65,'6,44 29,39 29,51 12,51')
plane(16,'5,47 23,44 29,48 12,51')
plane(-39,'22,49 29,48 29,52 25,56 22,56')
plane(0,'1,27 5,19 16,15 34,13 109,13 109,45 34,45 16,47 5,50 1,45')
plane(29,'1,27 5,19 16,15 34,13 109,13 109,16 34,16 17,18 8,22')
plane(-22,'1,27 5,19 8,22 8,46 5,50 1,45')
plane(13,'8,22 17,18 13,44 8,46')
plane(-27,'5,50 8,46 16,44 34,42 109,42 109,45 34,45 16,47')
finish()
// Harvest. A folded cuff with clipped corners, flush with the cloth.
plane(0,'2,20 8,14 109,14 109,47 8,47 2,41')
plane(27,'2,20 8,14 109,14 109,17 10,17')
plane(-26,'2,41 10,44 109,44 109,47 8,47')
plane(-16,'2,20 8,14 8,47 2,41')
plane(-28,'9,14 16,14 16,47 9,47')
plane(23,'9,14 13,14 13,47 9,47')
plane(-8,'13,14 15,14 15,47 13,47')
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
