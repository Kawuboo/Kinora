'use strict';
// Presentation Graphics (Blu-ray PGS) segments within a Matroska block.
function readDisplay(data,cache){
 const view=new DataView(data.buffer,data.byteOffset,data.length),u16=i=>view.getUint16(i);
 let page=null;
 for(let p=0;p+3<=data.length;){
   const type=data[p],length=u16(p+1);p+=3;
   const end=p+length;
   if(end>data.length)throw Error('Truncated PGS');
   if(type===0x16&&length>=11){
     if(data[p+7]&128){cache.colors.clear();cache.objects.clear()}
     page={w:u16(p),h:u16(p+2),palette:data[p+9],refs:[]};
     let q=p+11;
     for(let n=0;n<Math.min(data[p+10],8)&&q+8<=end;n++){
       const ref={id:u16(q),x:u16(q+4),y:u16(q+6)},crop=data[q+3]&128;
       q+=8;
       if(crop&&q+8<=end){ref.crop=[u16(q),u16(q+2),u16(q+4),u16(q+6)];q+=8}
       page.refs.push(ref)
     }
   }else if(type===0x14&&length>=2){
     const key=data[p],colors=cache.colors.get(key)||new Uint8ClampedArray(1024);
     for(let q=p+2;q+5<=end;q+=5){
       const i=data[q]*4,y=1.1644*(data[q+1]-16),cr=data[q+2]-128,cb=data[q+3]-128;
       colors[i]=y+1.7927*cr;colors[i+1]=y-.2132*cb-.5329*cr;colors[i+2]=y+2.1124*cb;colors[i+3]=data[q+4]
     }
     cache.colors.set(key,colors)
   }else if(type===0x15&&length>=4){
     const key=u16(p),first=data[p+3]&128;
     if(first&&length>=11){
       const w=u16(p+7),h=u16(p+9),size=(data[p+4]<<16|u16(p+5))-4;
       if(!w||!h||w*h>5000000||size<0||size>2097152)throw Error('Invalid bitmap');
       if(cache.objects.size>=12)cache.objects.delete(cache.objects.keys().next().value);
       cache.objects.set(key,{w,h,data:new Uint8Array(size),used:0})
     }
     const object=cache.objects.get(key);
     if(object){
       const part=data.subarray(p+(first?11:4),end);
       if(object.used+part.length<=object.data.length){object.data.set(part,object.used);object.used+=part.length}
     }
   }
   p=end
 }
 return page
}
function colorsToPixels(object,colors){
 const {w,h,data}=object;
 const rgba=new Uint8ClampedArray(w*h*4);
 let x=0,y=0;
 for(let p=0;p<data.length&&y<h;){
   let color=data[p++],count=1;
   if(!color){
     const flags=data[p++];if(!flags){x=0;y++;continue}
     count=flags&63;
     if(flags&64)count=count*256+data[p++];
     if(flags&128)color=data[p++]
   }
   const end=Math.min(w,x+count),c=color*4;
   for(;x<end;x++){
     const px=(y*w+x)*4;
     rgba[px]=colors[c];rgba[px+1]=colors[c+1];rgba[px+2]=colors[c+2];rgba[px+3]=colors[c+3]
   }
 }
 return rgba
}
function drawDisplay(packet,cache,canvas){
 canvas.hidden=true;
 if(!packet)return;
 const set=readDisplay(Uint8Array.from(atob(packet),c=>c.charCodeAt(0)),cache);
 if(!set?.refs.length||!set.w||!set.h||set.w*set.h>9000000)return;
 const colors=cache.colors.get(set.palette);
 if(!colors)return;
 canvas.width=set.w;canvas.height=set.h;
 const ctx=canvas.getContext('2d');
 for(const ref of set.refs){
   const object=cache.objects.get(ref.id);
   if(!object||object.used!==object.data.length)continue;
   const image=new ImageData(colorsToPixels(object,colors),object.w,object.h);
   const [sx,sy,w,h]=ref.crop||[0,0,object.w,object.h];
   ctx.putImageData(image,ref.x-sx,ref.y-sy,sx,sy,w,h);
   canvas.hidden=false
 }
}
const pictureJobs=new Map();
function finishPicture(msg){
 const job=pictureJobs.get(msg.bitmap);if(job)job(msg.picture)
}
function getPicture(id,ms){
 return new Promise(resolve=>{
   if(!mkvWorker||pictureJobs.size>32){resolve({error:true});return}
   const bitmap=uid(),timer=setTimeout(()=>finishPicture({bitmap,picture:{error:true}}),15000);
   pictureJobs.set(bitmap,result=>{clearTimeout(timer);pictureJobs.delete(bitmap);resolve(result)});
   mkvWorker.postMessage({bitmap,id,ms})
 })
}
let overlay=null;
function clearDisplay(){
 if(overlay){clearInterval(overlay.timer);overlay=null}
 $('picture').hidden=true
}
function startDisplay(id){
 clearDisplay();
 const layer=overlay={id,colors:new Map(),objects:new Map(),current:null,waiting:false};
 function advance(){
   if(layer!==overlay)return;
   const now=Math.floor(v.currentTime*1000)||0;
   const canvas=$('picture');
   canvas.style.height=v.clientHeight+'px';
   if(layer.current&&now>=layer.current.from&&now<layer.current.until)return;
   canvas.hidden=true;
   if(layer.waiting)return;
   layer.waiting=true;
   if(host)getPicture(id,now).then(picture=>{if(layer===overlay)applyPicture(picture)});
   else{
     delivery={id,data:'',key:current.key,request:uid(),image:true};
     send(upstream,{op:'caption',id,ms:now,key:current.key,request:delivery.request});
     layer.sent=Date.now()
   }
 }
 layer.timer=setInterval(()=>{
   if(!host&&layer.waiting&&Date.now()-layer.sent>18000)layer.waiting=false;
   advance()
 },90);
 advance()
}
function applyPicture(page){
 if(!overlay)return;
 overlay.waiting=false;
 try{
   if(!page||page.error||!Number.isFinite(page.from)||!Number.isFinite(page.until)||page.until<=page.from)throw Error();
   overlay.current=page;
   drawDisplay(page.packet,overlay,$('picture'))
 }catch{
   clearDisplay();toast(t('Piste image illisible. Essaie un SRT.','Cannot display this image track. Try an SRT.'))
 }
}

// Convert local caption files to WebVTT. Sharing is a separate host action.
let extras=[],nextExtra=-1;
function externalVtt(name,raw){
 let data=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(/\.(ass|ssa)$/i.test(name)){
   let columns=['Layer','Start','End','Style','Name','MarginL','MarginR','MarginV','Effect','Text'],inEvents=false;
   const cues=[];
   function timestamp(s){
     const m=/^(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})$/.exec(s.trim());
     if(!m)throw Error();
     return m[1].padStart(2,'0')+':'+m[2]+':'+m[3]+'.'+m[4].padEnd(3,'0')
   }
   for(let line of data.split('\n')){
     line=line.trim();
     if(line.startsWith('[')){inEvents=/^\[Events\]/i.test(line);continue}
     if(!inEvents)continue;
     if(/^Format:/i.test(line)){columns=line.slice(7).split(',').map(k=>k.trim());continue}
     if(!/^Dialogue:/i.test(line))continue;
     const fields=line.slice(9).split(',');
     const content=fields.slice(columns.length-1).join(',').replace(/\{[^}]*\}/g,'').replace(/\\[Nn]/g,'\n').replace(/\\h/g,' ').replace(/-->/g,'→').trim();
     if(!content)continue;
     const col=n=>fields[columns.findIndex(k=>k.toLowerCase()===n)];
     cues.push(timestamp(col('start'))+' --> '+timestamp(col('end'))+'\n'+content)
   }
   data='WEBVTT\n\n'+cues.join('\n\n')
 }else if(!/^WEBVTT\b/.test(data)){
   data='WEBVTT\n\n'+data.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2')
 }
 if(data.length>3000000||!/\d{2}:\d{2}\.\d{3}\s+-->\s+/.test(data))throw Error();
 return data+'\n'
}
function listSubs(){
 const all=[...(catalog?.subs||[]),...extras,...(catalog?.unreadable||[])];
 current.subs=all.map(({id,lang,name,codec,picture,unsupported})=>({id,lang,name,codec,picture:!!picture,unsupported:!!unsupported}));
 refreshTracks();broadcast({op:'tracks',key:current.key,subs:current.subs,scanned:current.scanned,videos:current.videos})
}
async function importSub(file,share){
 const source=current?.sourceId;
 if(!file||!source)return;
 try{
   if(file.size>5000000)throw Error();
   const raw=await file.text();
   const data=externalVtt(file.name,raw);
   if(current?.sourceId!==source)return;
   if(share&&host){
     if(extras.length>=8){toast(t('Limite de 8 pistes ajoutées.','Eight shared tracks maximum.'));return}
     const item={id:nextExtra--,lang:'und',name:file.name.slice(0,90),codec:t('Partagé','Shared'),vtt:data};
     extras.push(item);
     selectedSub=String(item.id);listSubs();selectSubtitle(selectedSub);
     trackNote(t('Piste partagée. Chacun peut la choisir dans le menu Sous-titres.','Shared. Each viewer can select this track under Subtitles.'));
   }else{
     selectedSub='file';delivery=null;showVtt(data);refreshTracks()
   }
 }catch{toast(t('Vérifie le fichier de sous-titres, son encodage UTF-8 et sa taille.','Check the caption file, UTF-8 encoding and size.'))}
}
function bindImports(){
 $('captions').onchange=e=>{const file=e.target.files[0];e.target.value='';importSub(file,false)};
 $('shareSubs').onclick=()=>{if(host)$('sharedFile').click()};
 $('sharedFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(host)importSub(file,true)}
}
if(typeof module!=='undefined')module.exports={externalVtt,readDisplay,colorsToPixels};
