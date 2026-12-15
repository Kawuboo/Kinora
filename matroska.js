'use strict';
// Build an MP4 index for Matroska without re-encoding samples. The File is
// referenced as a single mdat payload; co64 points past the original headers.
const bytes=n=>new Uint8Array(n);
const text=s=>new TextEncoder().encode(s);
function join(...chunks){
 const out=bytes(chunks.reduce((n,c)=>n+c.length,0));
 let p=0;for(const c of chunks){out.set(c,p);p+=c.length}return out
}
function requireValid(ok,code='invalid'){if(!ok)throw Error(code)}
function vint(a,at,keepMarker=false){
 let mask=128,n=1;
 requireValid(a[at]);
 while(!(a[at]&mask)){mask>>=1;n++}
 requireValid(at+n<=a.length&&n<=8);
 let value=keepMarker?a[at]:a[at]&(mask-1);
 for(let j=1;j<n;j++)value=value*256+a[at+j];
 return [value,n]
}
async function unpack(raw,compression){
 if(!compression)return raw;
 if(compression.algo===3)return join(compression.header||bytes(0),raw);
 requireValid(compression.algo===0);
 const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'));
 const reader=stream.getReader(),chunks=[];let total=0;
 while(true){
   const {done,value}=await reader.read();if(done)break;
   total+=value.length;
   if(total>2097152){await reader.cancel();throw Error('subtitle size')}
   chunks.push(value)
 }
 return join(...chunks)
}
// Only read the display set near the requested time. Avoid storing decoded
// bitmaps for an entire film. Coalesce segments with matching timestamps.
async function pictureAt({file,images,origin},id,ms){
 const t=images.get(id),a=t.frames;
 let lo=0,hi=a.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(a[mid].pts<=ms+origin)lo=mid+1;else hi=mid}
 let i=lo-1;
 const next=lo<a.length?a[lo].pts-origin:86400000;
 if(i<0)return {from:-1,until:next};
 while(i>0&&a[i-1].pts===a[i].pts)i--;
 const from=a[i].pts-origin,until=a[i].duration?Math.min(next,from+a[i].duration):next;
 if(ms>=until)return {from:until,until:next};
 const parts=[];let total=0;
 for(let k=i;k<lo;k++){
   const {offset,length}=a[k];
   const raw=new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());
   const part=await unpack(raw,t.compression);
   total+=part.length;requireValid(total<2100000);parts.push(part)
 }
 const packet=join(...parts);let binary='';
 for(let k=0;k<packet.length;k+=8192)binary+=String.fromCharCode(...packet.subarray(k,k+8192));
 return {from,until,packet:btoa(binary)}
}
class Reader{
 constructor(file,progress){this.file=file;this.progress=progress;this.base=0;this.data=bytes(0)}
 async get(p,n){
   requireValid(p>=0&&n>=0&&p+n<=this.file.size&&n<=1048576);
   if(p<this.base||p+n>this.base+this.data.length){
     this.base=p;
     this.data=new Uint8Array(await this.file.slice(p,p+4194304).arrayBuffer());
     this.progress(Math.floor(100*p/this.file.size))
   }
   return this.data.subarray(p-this.base,p-this.base+n)
 }
 async *items(pos,limit){
   while(pos<limit){
     const header=await this.get(pos,Math.min(12,limit-pos));
     const [id,head]=vint(header,0,true),[len,n]=vint(header,head);
     const p=pos+head+n;
     const end=len===2**(7*n)-1?limit:p+len;
     requireValid(head<=4&&p<=end&&end<=limit&&end>pos);
     yield {id,p,end};pos=end
   }
 }
 async raw(e){return (await this.get(e.p,e.end-e.p)).slice()}
 async num(e){
   requireValid(e.end-e.p<=8);
   let num=0;for(const b of await this.raw(e))num=num*256+b;
   requireValid(Number.isSafeInteger(num));return num
 }
 async encoding(entry){
   // A single content compression applied to individual blocks, never encryption.
   let result=null;
   for await(const e of this.items(entry.p,entry.end)){
     if(e.id!==0x6240)continue;
     if(result)return null;
     for await(const k of this.items(e.p,e.end)){
       if(k.id===0x5035||(k.id===0x5032&&await this.num(k)!==1))return null;
       if(k.id!==0x5034)continue;
       result={algo:0};
       for await(const item of this.items(k.p,k.end)){
         if(item.id===0x4254)result.algo=await this.num(item);
         if(item.id===0x4255)result.header=await this.raw(item)
       }
     }
   }
   return result
 }
 async track(entry){
   const tr={channels:1,enabled:true,preferred:true,frames:[],private:bytes(0)};
   for await(const e of this.items(entry.p,entry.end)){
     switch(e.id){
       case 0xd7:tr.id=await this.num(e);break;
       case 0x83:tr.kind=await this.num(e);break;
       case 0x536e:tr.name=new TextDecoder().decode(await this.raw(e)).slice(0,96);break;
       case 0x22b59c:case 0x22b59d:tr.lang=new TextDecoder().decode(await this.raw(e)).slice(0,30);break;
       case 0x86:tr.codec=new TextDecoder().decode(await this.raw(e)).replace(/\0+$/,'');break;
       case 0x63a2:tr.private=await this.raw(e);break;
       case 0x23e383:tr.interval=(await this.num(e))/1e6;break;
       case 0xb9:tr.enabled=!!(await this.num(e));break;
       case 0x88:tr.preferred=!!(await this.num(e));break;
       case 0x6d80:tr.encoded=true;tr.compression=await this.encoding(e);break;
       case 0xe0:case 0xe1:
         for await(const meta of this.items(e.p,e.end)){
           if(meta.id===0xb0)tr.width=await this.num(meta);
           if(meta.id===0xba)tr.height=await this.num(meta);
           if(meta.id===0x9f)tr.channels=await this.num(meta);
           if(meta.id===0xb5){
             const a=await this.raw(meta),d=new DataView(a.buffer);
             tr.rate=Math.round(a.length===4?d.getFloat32(0):d.getFloat64(0))
           }
         }
     }
   }
   return tr
 }
 async block(e,time,groupKey,duration){
   const a=await this.get(e.p,Math.min(8192,e.end-e.p));
   const [id,n]=vint(a,0),t=this.tracks.find(t=>t.id===id);
   if(!t)return;
   requireValid(n+3<=a.length);
   const delta=new DataView(a.buffer,a.byteOffset+n,2).getInt16(0);
   const pts=(time+delta)*this.scale,flags=a[n+2],lace=(flags>>1)&3;
   const key=groupKey??!!(flags&128);
   let pos=n+3;
   const count=lace?a[pos++]+1:1,lens=[];
   requireValid(count>=1&&count<=256);
   if(lace===1){
     for(let j=1;j<count;j++){
       let len=0,b;
       do{requireValid(pos<a.length);b=a[pos++];len+=b}while(b===255);
       lens.push(len)
     }
   }else if(lace===2){
     const len=(e.end-e.p-pos)/count;requireValid(Number.isInteger(len));
     for(let j=1;j<count;j++)lens.push(len)
   }else if(lace===3){
     for(let j=1;j<count;j++){
       const [x,width]=vint(a,pos);pos+=width;
       lens.push(j===1?x:lens.at(-1)+x-(2**(width*7-1)-1))
     }
   }
   const step=t.interval||(t.kind===2?(t.codec==='A_MPEG/L3'?1152:1024)*1000/t.rate:0);
   requireValid(count===1||step>0);
   let offset=e.p+pos;
   for(let j=0;j<count;j++){
     const length=lens[j]??(e.end-offset);
     requireValid(length>0&&offset+length<=e.end&&t.frames.length<2000000);
     const sample={offset,length,key,pts:Math.round(pts+(j?j*step:0))};
     if(t.kind===17){
       if(t.failed)return;
       sample.duration=duration;
       try{
         requireValid(length<=2097152&&t.frames.length<60000);
         if(t.codec!=='S_HDMV/PGS'){
           const decoded=await unpack(await this.get(offset,length),t.compression);
           t.textBytes=(t.textBytes||0)+decoded.length;
           requireValid(t.textBytes<=6000000);
           sample.content=new TextDecoder().decode(decoded)
         }
       }catch{t.failed=true;t.frames.length=0;return}
     }
     t.frames.push(sample);
     offset+=length
   }
 }
 async cluster(el){
   let time=0;
   for await(const e of this.items(el.p,el.end)){
     if(e.id===0xe7)time=await this.num(e);
     if(e.id===0xa3)await this.block(e,time);
     if(e.id===0xa0){
       let block,key=true,duration;
       for await(const child of this.items(e.p,e.end)){
         if(child.id===0xa1)block=child;
         if(child.id===0xfb)key=false;
         if(child.id===0x9b)duration=(await this.num(child))*this.scale
       }
       if(block)await this.block(block,time,key,duration)
     }
   }
 }
 async parse(){
   this.scale=1;
   let segment;
   for await(const el of this.items(0,this.file.size))if(el.id===0x18538067){segment=el;break}
   requireValid(segment);
   for await(const e of this.items(segment.p,segment.end)){
     if(e.id===0x1549a966){
       for await(const child of this.items(e.p,e.end))if(child.id===0x2ad7b1)this.scale=(await this.num(child))/1e6;
       requireValid(this.scale>0)
     }
     if(e.id===0x1654ae6b){
       const tracks=[];let ordinal=0;
       for await(const entry of this.items(e.p,e.end))if(entry.id===0xae){
         const t=await this.track(entry);if(t.kind===2)t.ordinal=ordinal++;if(t.enabled)tracks.push(t)
       }
       tracks.sort((a,b)=>Number(b.preferred)-Number(a.preferred));
       this.entries=tracks;
       const formats=['S_TEXT/UTF8','S_TEXT/ASS','S_TEXT/SSA','S_TEXT/WEBVTT','S_HDMV/PGS','S_SSA','S_ASS','S_TEXT/ASCII'];
       this.tracks=tracks.filter(t=>t.kind===17
         ?formats.includes(t.codec)&&(!t.encoded||[0,3].includes(t.compression?.algo))
         :t.kind===1||t.kind===2);
       requireValid(this.tracks.length<=64)
     }
     if(e.id===0x1f43b675){requireValid(this.tracks);await this.cluster(e)}
   }
   requireValid(this.tracks?.length);
   return this.tracks
 }
}

const b=(...v)=>new Uint8Array(v);
const u16=n=>b(n>>>8,n);
const u32=n=>b(n>>>24,n>>>16,n>>>8,n);
const u64=n=>join(u32(Math.floor(n/4294967296)),u32(n));
function box(type,...parts){
 const body=join(...parts);
 return join(u32(body.length+8),text(type),body)
}
const full=(name,...parts)=>box(name,bytes(4),...parts);
const matrix=join(u32(65536),bytes(12),u32(65536),bytes(12),u32(1073741824));
function audioEntry(t){
 const isOpus=t.codec==='A_OPUS',isMP3=t.codec==='A_MPEG/L3';
 const head=join(bytes(6),u16(1),bytes(8),u16(t.channels),u16(16),bytes(4),u16(t.rate),bytes(2));
 if(isOpus){
   const a=t.private;
   requireValid(a.length>=19,'audio');
   return box('Opus',head,box('dOps',b(0,a[9],a[11],a[10],a[15],a[14],a[13],a[12],a[17],a[16]),a.slice(18)))
 }
 const desc=(type,...fields)=>{const data=join(...fields);requireValid(data.length<128,'audio');return join(b(type,data.length),data)};
 const decoder=desc(4,b(isMP3?0x6b:0x40,0x15),bytes(11),isMP3?bytes(0):desc(5,t.private));
 return box('mp4a',head,full('esds',desc(3,b(0,2,0),decoder,b(6,1,2))))
}
function videoEntry(t){
 const hevc=t.codec==='V_MPEGH/ISO/HEVC';
 return box(hevc?'hvc1':'avc1',bytes(6),u16(1),bytes(16),u16(t.width),u16(t.height),u32(72*65536),u32(72*65536),bytes(4),u16(1),bytes(32),b(0,24,255,255),box(hevc?'hvcC':'avcC',t.private))
}
function runs(name,a){
 const data=bytes(a.length*8),view=new DataView(data.buffer);
 let i=0,k=0;
 while(i<a.length){
   let j=i+1;while(j<a.length&&a[j]===a[i])j++;
   view.setUint32(k,j-i);view.setUint32(k+4,a[i]);k+=8;i=j
 }
 return full(name,u32(k/8),data.subarray(0,k))
}
function table(track,id,origin,base){
 const video=track.kind===1,f=track.frames,n=f.length;
 requireValid(n>0);
 const times=Float64Array.from(f,s=>s.pts).sort();
 const lengths=bytes(n*4),ls=new DataView(lengths.buffer),offsets=bytes(n*8),os=new DataView(offsets.buffer);
 const deltas=new Uint32Array(n),composition=new Int32Array(n),keys=bytes(n*4),ks=new DataView(keys.buffer);
 let keyCount=0,lead=0,dur=0;
 for(let i=0;i<n;i++){
   const item=f[i],address=base+item.offset;
   ls.setUint32(i*4,item.length);os.setUint32(i*8,Math.floor(address/4294967296));os.setUint32(i*8+4,address);
   if(video&&item.key)ks.setUint32(4*keyCount++,i+1);
   const delta=i<n-1?times[i+1]-times[i]:Math.round(track.interval||(i?deltas[i-1]:video?40:21));
   requireValid(Number.isFinite(delta)&&delta>=0&&delta<4294967296);
   deltas[i]=Math.max(1,delta);
   composition[i]=item.pts-times[0]-dur;lead=Math.max(lead,-composition[i]);dur+=deltas[i]
 }
 requireValid(dur<4294967296&&(!video||keyCount>0));
 let reordered=false;
 for(let i=0;i<n;i++){composition[i]+=lead;if(composition[i])reordered=true}
 const delay=times[0]-origin;
 const stbl=box('stbl',full('stsd',u32(1),video?videoEntry(track):audioEntry(track)),runs('stts',deltas),
   reordered?runs('ctts',composition):bytes(0),video?full('stss',u32(keyCount),keys.subarray(0,keyCount*4)):bytes(0),
   full('stsc',u32(1),u32(1),u32(1),u32(1)),full('stsz',u32(0),u32(n),lengths),full('co64',u32(n),offsets));
 const dims=video?join(u32(track.width*65536),u32(track.height*65536)):bytes(8);
 const header=box('tkhd',u32(7),bytes(8),u32(id),bytes(4),u32(dur+delay),bytes(12),u16(video?0:256),bytes(2),matrix,dims);
 const edit=box('edts',full('elst',u32(delay?2:1),delay?join(u32(delay),u32(0xffffffff),u32(65536)):bytes(0),u32(dur),u32(lead),u32(65536)));
 const mdhd=full('mdhd',bytes(8),u32(1000),u32(dur),u16(0x55c4),bytes(2));
 const hdlr=full('hdlr',bytes(4),text(video?'vide':'soun'),bytes(13));
 const dinf=box('dinf',full('dref',u32(1),box('url ',u32(1))));
 const minf=box('minf',video?box('vmhd',u32(1),bytes(8)):full('smhd',bytes(4)),dinf,stbl);
 return {duration:dur+delay,data:box('trak',header,edit,box('mdia',mdhd,hdlr,minf))}
}
function mp4(file,tracks,origin,extra){
 const ftyp=box('ftyp',text('isom'),u32(512),text('isomiso2mp41'));
 const mdat=join(u32(1),text('mdat'),u64(16+file.size+(extra?.size||0)));
 function movie(base){
   const tables=tracks.map((t,i)=>table(t,i+1,origin,base));
   const mvhd=full('mvhd',bytes(8),u32(1000),u32(Math.max(...tables.map(t=>t.duration))),u32(65536),u16(256),bytes(10),matrix,bytes(24),u32(3));
   return box('moov',mvhd,...tables.map(t=>t.data))
 }
 const size=movie(0).length;
 const moov=movie(ftyp.length+size+mdat.length);
 return new Blob([ftyp,moov,mdat,file,...(extra?[extra]:[])],{type:'video/mp4'})
}
function vtt(t,origin){
 const clock=ms=>new Date(Math.max(0,Math.round(ms))).toISOString().slice(11,23);
 let result='WEBVTT\n\n';
 const f=t.frames;
 for(let i=0;i<f.length;i++){
   const item=f[i],start=item.pts-origin,end=start+(item.duration||Math.min(5000,(f[i+1]?.pts-item.pts)||4000));
   let cue=item.content.replace(/\r/g,'');
   if(['S_TEXT/ASS','S_TEXT/SSA','S_ASS','S_SSA'].includes(t.codec)){
     cue=cue.split(',').slice(8).join(',').replace(/\{[^}]*\}/g,'').replace(/\\[Nn]/g,'\n').replace(/\\h/g,' ')
   }
   cue=cue.replace(/<[^>]*>/g,'').replace(/\n+/g,'\n').replace(/-->/g,'→').trim();
   if(cue&&end>Math.max(0,start))result+=clock(start)+' --> '+clock(end)+'\n'+cue+'\n\n';
   requireValid(result.length<=3000000,'subtitles')
 }
 return result
}
function audioOK(t){
 return !t.encoded&&t.frames.length>0&&t.rate>0&&t.rate<65536&&t.channels>0&&t.channels<=16&&
   ((t.codec==='A_AAC'&&t.private.length>=2&&t.private.length<100)||t.codec==='A_MPEG/L3'||(t.codec==='A_OPUS'&&t.private.length>=19))
}
function videoOK(t){
 return t&&!t.encoded&&t.frames.some(f=>f.key)&&t.width>0&&t.height>0&&t.width<=65535&&t.height<=65535&&t.private[0]===1&&['V_MPEG4/ISO/AVC','V_MPEGH/ISO/HEVC'].includes(t.codec)
}

// A preferred Matroska track can be a still or a low-resolution preview.
// Only compare pixel counts between streams spanning most of the programme.
function rankVideos(tracks){
 const videos=tracks.filter(t=>t.kind===1&&t.frames.length);
 let longest=0;
 for(const t of videos){
   let first=Infinity,last=-Infinity;
   for(const frame of t.frames){first=Math.min(first,frame.pts);last=Math.max(last,frame.pts)}
   t.span=last-first;
   longest=Math.max(longest,t.span)
 }
 for(const t of videos)t.fullLength=t.frames.length>1&&t.span>=longest*.9;
 const area=t=>(t.width||0)*(t.height||0);
 // Stable ties retain the Matroska default flag and original order.
 return videos.sort((a,b)=>Number(b.fullLength)-Number(a.fullLength)||
   (a.fullLength?area(b)-area(a):b.span-a.span))
}
function videoInfo(t){
 return {id:t.id,w:t.width,h:t.height,codec:String(t.codec||'').slice(0,60),name:t.name||'',compatible:!!videoOK(t),fullLength:t.fullLength}
}

// Re-encode only when the host explicitly selects stereo AAC.
function readADTS(data,base,pts){
 const frames=[];
 for(let i=0;i<data.length;){
   requireValid(i+7<=data.length&&data[i]===255&&(data[i+1]&246)===240,'audio');
   const size=(data[i+3]&3)*2048+(data[i+4]<<3)+(data[i+5]>>5),head=(data[i+1]&1)?7:9;
   requireValid(size>head&&i+size<=data.length,'audio');
   frames.push({offset:base+i+head,length:size-head,pts:Math.round(pts+frames.length*1024*1000/48000),key:true});
   i+=size
 }
 requireValid(frames.length,'audio');
 return {kind:2,codec:'A_AAC',rate:48000,channels:2,private:b(17,144),frames,interval:1024/48}
}
async function convertSound(file,track){
 const base='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core';
 if(!self.createFFmpegCore)importScripts(base+'.js');
 const core=await self.createFFmpegCore({mainScriptUrlOrBlob:base+'.js#'+btoa(JSON.stringify({wasmURL:base+'.wasm'}))});
 const fs=core.FS;
 fs.mkdir('/kinora');
 fs.mount(fs.filesystems.WORKERFS,{blobs:[{name:'movie.mkv',data:file}]},'/kinora');
 core.setProgress(({progress})=>{if(Number.isFinite(progress))postMessage({converting:Math.max(0,Math.min(99,Math.floor(progress*100)))})});
 core.exec('-nostdin','-i','/kinora/movie.mkv','-map','0:a:'+track.ordinal,'-vn','-sn','-ac','2','-ar','48000','-c:a','aac','-b:a','160k','-f','adts','sound.aac');
 requireValid(core.ret===0,'audio');
 const data=fs.readFile('sound.aac');
 fs.unlink('sound.aac');fs.unmount('/kinora');
 return {sound:readADTS(data,file.size,track.frames[0]?.pts||0),extra:new Blob([data])}
}
function describe(t){
 return {id:t.id,codec:t.codec,lang:t.lang||'und',name:t.name||'',preferred:t.preferred,compatible:!!audioOK(t)}
}
let session;
async function handle({data}){
 if(data.file){
   const reader=new Reader(data.file,percent=>postMessage({percent}));
   const tracks=await reader.parse();
   const videos=rankVideos(tracks),video=videos[0];
   requireValid(video,'video');
   const audio=tracks.filter(t=>t.kind===2&&t.frames.length);
   let origin=video.frames[0].pts;
   for(const t of [...videos,...audio])for(const s of t.frames)origin=Math.min(origin,s.pts);
   const subs=[],images=new Map(),unreadable=[];
   for(const tr of reader.entries.filter(t=>t.kind===17)){
     try{
       requireValid(!tr.failed&&tr.frames.length);
       tr.frames.sort((a,b)=>a.pts-b.pts);
       if(tr.codec==='S_HDMV/PGS'){
         images.set(tr.id,tr);subs.push({...describe(tr),picture:true});
       }else{
         const data=vtt(tr,origin);requireValid(data.includes('-->'));
         subs.push({...describe(tr),vtt:data});
         tr.frames.length=0
       }
     }catch{unreadable.push({...describe(tr),unsupported:true})}
   }
   const unsupportedSubs=unreadable.length;
   reader.data=bytes(0);
   session={file:data.file,videos,audio,origin,images};
   postMessage({catalog:{audio:audio.map(describe),subs,unsupportedSubs,unreadable,video:video.codec,videos:videos.map(videoInfo),canPack:!!videoOK(video),audioTotal:reader.entries.filter(t=>t.kind===2).length}});
   return
 }
 if(data.bitmap){
   let picture;
   try{picture=await pictureAt(session,data.id,data.ms)}catch{picture={error:true}}
   postMessage({bitmap:data.bitmap,picture});return
 }
 const {file,videos,audio,origin}=session;
 const video=data.videoId==null?videos[0]:videos.find(t=>t.id===data.videoId);
 const chosen=audio.find(t=>t.id===data.id);
 requireValid(videoOK(video),'video');
 requireValid(!audio.length||chosen,'audio');
 let sound=chosen,extra;
 if(!data.stereo)session.converted=null;
 if(chosen&&data.stereo){
   try{
     if(session.converted?.id!==chosen.id)session.converted={id:chosen.id,...await convertSound(file,chosen)};
     ({sound,extra}=session.converted)
   }catch{throw Error('aac')}
 }
 requireValid(!sound||audioOK(sound),'audio');
 const result=mp4(file,sound?[video,sound]:[video],origin,extra);
 postMessage({result,id:data.id,videoId:video.id,stereo:!!data.stereo})
}
if(typeof module!=='undefined')module.exports={rankVideos,Reader,mp4,vtt,readADTS,handle,unpack,pictureAt};
else self.onmessage=e=>handle(e).catch(err=>postMessage({error:err.message||'invalid'}));
