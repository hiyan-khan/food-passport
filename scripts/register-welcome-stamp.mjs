// Deterministic white-matte removal from the owner's approved RED ink PNG.
// No generative editing, resizing, drawing, erosion, or new decoration.
import fs from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const source=process.argv[2] || 'C:/Users/Administrator/Downloads/Food-Passport-Journey-Begins-Final-v1.0.png';
const raw=fs.readFileSync(source),width=raw.readUInt32BE(16),height=raw.readUInt32BE(20);
if(raw[24]!==8 || raw[25]!==2 || raw[28]!==0)throw Error('Expected approved non-interlaced 8-bit RGB PNG');
const chunks=[];
for(let p=8;p<raw.length;){const n=raw.readUInt32BE(p),type=raw.toString('ascii',p+4,p+8);if(type==='IDAT')chunks.push(raw.subarray(p+8,p+8+n));p+=n+12;}
const scan=inflateSync(Buffer.concat(chunks)),stride=width*3;
let previous=Buffer.alloc(stride),offset=0,inkPixels=0,transparentPixels=0;
const rgba=Buffer.alloc((width*4+1)*height);
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
for(let y=0;y<height;y++){
 const filter=scan[offset++],row=Buffer.from(scan.subarray(offset,offset+stride));offset+=stride;
 for(let x=0;x<stride;x++){
  const a=x>=3?row[x-3]:0,b=previous[x],c=x>=3?previous[x-3]:0;
  if(filter===1)row[x]=(row[x]+a)&255;
  else if(filter===2)row[x]=(row[x]+b)&255;
  else if(filter===3)row[x]=(row[x]+Math.floor((a+b)/2))&255;
  else if(filter===4)row[x]=(row[x]+paeth(a,b,c))&255;
  else if(filter!==0)throw Error('Unknown PNG filter');
 }
 for(let x=0;x<width;x++){
  const r=row[x*3],g=row[x*3+1],b=row[x*3+2],p=y*(width*4+1)+1+x*4;
  // Neutral near-white paper is not red ink. Remove only chroma <= 3/255.
  // Treat the least inked channel as the white matte component. Unmatting
  // retains original red shading and antialiased coverage instead of a threshold silhouette.
  const white=Math.max(g,b),a=r-white>3?255-white:0;
  if(a){rgba[p]=Math.max(0,Math.min(255,Math.round((r-white)*255/a)));rgba[p+1]=Math.max(0,Math.round((g-white)*255/a));rgba[p+2]=Math.max(0,Math.round((b-white)*255/a));rgba[p+3]=a;inkPixels++;}
  else transparentPixels++;
 }
 previous=row;
}
function crc(bytes){let c=0xffffffff;for(const byte of bytes){c^=byte;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function chunk(type,body){const b=Buffer.alloc(body.length+12);b.writeUInt32BE(body.length);b.write(type,4);body.copy(b,8);b.writeUInt32BE(crc(b.subarray(4,8+body.length)),8+body.length);return b;}
const header=Buffer.from(raw.subarray(16,29));header[9]=6;
const png=Buffer.concat([raw.subarray(0,8),chunk('IHDR',header),chunk('IDAT',deflateSync(rgba,{level:9})),chunk('IEND',Buffer.alloc(0))]);
const base='assets/passports/stamps';fs.mkdirSync(base,{recursive:true});
fs.writeFileSync(`${base}/journey-begins.png`,png);
fs.mkdirSync('docs/geography-35/originals',{recursive:true});
fs.writeFileSync('docs/geography-35/originals/Food-Passport-Journey-Begins-Final-v1.0.png',raw);
const hash=b=>createHash('sha256').update(b).digest('hex');
fs.writeFileSync(`${base}/journey-begins-manifest.json`,JSON.stringify({awardId:'journey:begins',title:'Food Passport｜旅程开始印章 V1.0',names:{'zh-CN':'旅程开始','ja-JP':'旅のはじまり','en-US':'JOURNEY BEGINS'},reviewStatus:'owner-approved-2026-12-10',originalSource:source,originalArchive:'docs/geography-35/originals/Food-Passport-Journey-Begins-Final-v1.0.png',originalSha256:hash(raw),displayResource:`${base}/journey-begins.png`,sha256:hash(png),width,height,sourceColorType:'RGB, opaque white background',displayColorType:'RGBA',processing:'Deterministic white-matte unmixing of red ink; unchanged dimensions, no geometry or texture generation',inkPixels,transparentPixels},null,2)+'\n');
console.log({width,height,inkPixels,transparentPixels,sha256:hash(png)});
