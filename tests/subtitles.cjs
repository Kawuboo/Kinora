const assert=require('node:assert/strict');
const {deflateSync}=require('node:zlib');
const {pictureAt,unpack}=require('../matroska.js');
const {colorsToPixels,readDisplay,externalVtt}=require('../subtitles.js');
const bin=s=>Buffer.from(s,'hex');
function segment(code,data){return Buffer.concat([Buffer.from([code,0,data.length]),data])}
async function run(){
 const packed=Buffer.concat([
   segment(22,bin('078004381000018000000100010000032003c0')),
   segment(20,bin('000001eb8080ff')),
   segment(21,bin('000100c000000a00030001000101010000')),
   segment(128,Buffer.alloc(0))
 ]);
 const compressed=deflateSync(packed);
 const images=new Map([[7,{compression:{algo:0},frames:[{pts:600,offset:0,length:compressed.length,duration:700}]}]]);
 const ctx={file:new Blob([compressed]),images,origin:100};
 assert.equal((await pictureAt(ctx,7,200)).until,500);
 const active=await pictureAt(ctx,7,505);
 assert.equal(active.until,1200);
 assert.equal((await pictureAt(ctx,7,1200)).packet,undefined);
 const cache={colors:new Map(),objects:new Map()};
 const set=readDisplay(Buffer.from(active.packet,'base64'),cache);
 assert.deepEqual([set.w,set.h,set.refs[0].x,set.refs[0].y],[1920,1080,800,960]);
 const pixels=colorsToPixels(cache.objects.get(1),cache.colors.get(set.palette));
 assert.equal(pixels[3],0);
 assert.deepEqual([...pixels.subarray(4)],[255,255,255,255,255,255,255,255]);
 const line=Buffer.from('Test sous-titres');
 assert.equal(Buffer.from(await unpack(deflateSync(line),{algo:0})).toString(),line.toString());
 assert.equal(Buffer.from(await unpack(line,{algo:3,header:Buffer.from('FR ')})).toString(),'FR Test sous-titres');
 const script='[Events]\nDialogue: 0,0:00:01.00,0:00:03.22,Default,,0,0,0,,{\\i1}Bonjour, ici\\NKINORA';
 const result=externalVtt('test.ass',script);
 assert.match(result,/00:00:01.000 --> 00:00:03.220/);
 assert.ok(result.includes('Bonjour, ici\nKINORA'));
 assert.throws(()=>externalVtt('bad.srt','bad data'));
 console.log('PASS compressed text, ASS, PGS palette, RLE transparency, seeks and duration')
}
run().catch(e=>{console.error(e);process.exitCode=1})
