// Node-only structural checks. Samples are byte markers, not decoded video.
const { Reader, mp4, vtt, readADTS, handle, rankVideos } = require('../matroska.js');
const assert = require('node:assert/strict');
const bin = s => Buffer.from(s, 'hex');
function el(id,...parts) {
 const data = Buffer.concat(parts);
 const len = Buffer.alloc(4);
 len.writeUInt32BE(0x10000000+data.length);
 return Buffer.concat([bin(id),len,data]);
}
function track(num,kind,codec,...parts){
 return el('ae',el('d7',Buffer.of(num)),el('83',Buffer.of(kind)),el('86',Buffer.from(codec)),...parts);
}
const video=track(1,1,'V_MPEG4/ISO/AVC',el('63a2',bin('0142c028')),el('e0',el('b0',bin('0780')),el('ba',bin('0438'))));
const audio=num=>track(num,2,'A_AAC',el('63a2',bin('1190')),el('e1',el('b5',bin('473b8000')),el('9f',bin('02'))));
const sub=track(4,17,'S_TEXT/ASS',el('22b59c',Buffer.from('fra')));
const cue=Buffer.from('0,0,Default,,0,0,0,,{\\i1}Bonjour, Kinora!\\NDeuxième ligne');
const block=el('a0',el('a1',bin('84006400'),cue),el('9b',bin('07d0')));
const file=new Blob([el('18538067',el('1654ae6b',video,audio(2),audio(3),sub),
 el('1f43b675',el('e7',bin('00')),el('a3',bin('81000080abcdef')),el('a3',bin('820000800102')),
 el('a3',bin('83000084010a0b0c0d')),block,el('a3',bin('81002880001122'))))]);
(async()=>{
 const [v,a1,a2,s]=await new Reader(file,()=>{}).parse();
 assert.deepEqual([v.width,v.height],[1920,1080]);
 assert.equal(a1.frames.length,1);assert.equal(a2.frames.length,2);
 assert.equal(s.lang,'fra');
 assert.ok(vtt(s,0).includes('00:00:00.100 --> 00:00:02.100\nBonjour, Kinora!\nDeuxième ligne'));
 const out=Buffer.from(await mp4(file,[v,a2],0).arrayBuffer());
 const co=out.indexOf('co64'),next=out.indexOf('co64',co+4);
 assert.ok(co>0&&next>co);
 const pos=Number(out.readBigUInt64BE(co+12)),audioPos=Number(out.readBigUInt64BE(next+12));
 assert.deepEqual(out.subarray(pos,pos+3),bin('abcdef'));
 assert.deepEqual(out.subarray(audioPos,audioPos+4),bin('0a0b0c0d'));
 // Both tracks cover the film, but the low-resolution stream is first and preferred.
 const square=track(1,1,'V_MPEG4/ISO/AVC',el('63a2',bin('0142c028')),el('e0',el('b0',bin('0280')),el('ba',bin('0280'))));
 const hd=track(6,1,'V_MPEG4/ISO/AVC',el('88',bin('00')),el('63a2',bin('0142c028')),el('e0',el('b0',bin('0780')),el('ba',bin('0438'))));
 const multi=new Blob([el('18538067',el('1654ae6b',square,hd,audio(2)),
   el('1f43b675',el('e7',bin('00')),el('a3',bin('81000080abcdef')),el('a3',bin('86000080fedcba')),el('a3',bin('820000800102')),
    el('a3',bin('81002880001122')),el('a3',bin('86002880334455'))))]);
 let reply;
 global.postMessage=msg=>reply=msg;
 try{
   await handle({data:{file:multi}});
   assert.deepEqual(reply.catalog.videos.map(t=>[t.id,t.w,t.h]),[[6,1920,1080],[1,640,640]]);
   for(const [videoId,expected,marker] of [[undefined,6,'fedcba'],[1,1,'abcdef'],[6,6,'fedcba']]){
     await handle({data:{id:2,videoId}});
     assert.equal(reply.videoId,expected);
     const data=Buffer.from(await reply.result.arrayBuffer());
     const pos=Number(data.readBigUInt64BE(data.indexOf('co64')+12));
     assert.deepEqual(data.subarray(pos,pos+3),bin(marker));
     const avc=data.indexOf('avc1');
     assert.equal(data.readUInt16BE(avc+28),expected===6?1920:640);
     assert.equal(data.readUInt16BE(avc+30),expected===6?1080:640)
   }
   await assert.rejects(()=>handle({data:{id:2,videoId:999}}),/video/);
 }finally{delete global.postMessage}
 const movie=(width,pts)=>({kind:1,width,height:width,frames:pts.map(pts=>({pts}))});
 const main=movie(640,[0,1000,90000]);
 assert.equal(rankVideos([movie(3000,[0]),movie(1920,[0,5000]),main])[0],main);
 assert.equal(rankVideos([main])[0],main);
 console.log('PASS 640x640 default vs HD, sample bytes, manual video selection and short extras');
 const stereo=readADTS(bin('fff14c8001bffc211004608c1c'),file.size,0);
 assert.equal(stereo.frames[0].length,6);
 await assert.rejects(()=>new Reader(new Blob([bin('0000')]),()=>{}).parse());
 console.log('PASS language, timed ASS text, audio selection, lacing, MP4 offsets, ADTS and invalid input')
})().catch(e=>{console.error(e);process.exitCode=1});
