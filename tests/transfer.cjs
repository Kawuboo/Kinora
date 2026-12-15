// Integration test with two isolated app instances, a simulated PeerJS channel,
// real binary Blob slices, service-worker range logic and Web Streams.
const {readFileSync}=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=readFileSync('subtitles.js','utf8')+'\n'+readFileSync('tracks.js','utf8')+'\n'+readFileSync('app.js','utf8'),swCode=readFileSync('sw.js','utf8');
const make=()=>({track:{},textTracks:[],remove(){},dataset:{},hidden:false,lastElementChild:{},classList:{add(){}},style:{},children:[],paused:true,volume:1,
 duration:180,readyState:1,currentTime:0,load(){this.currentTime=0;this.paused=true},pause(){this.paused=true},play(){this.paused=false;return Promise.resolve()},
 replaceChildren(...a){this.children=a},append(){},setAttribute(){},addEventListener(name,fn){const prev=this['emit_'+name];this['emit_'+name]=()=>{prev?.();fn()}},showModal(){},close(){}});
function page(){
 const elements={},sw={controller:{},async register(url){this.controller.scriptURL=url},addEventListener(type,f){this.message=f}};
 const context=vm.createContext({URL,URLSearchParams,File,Blob,console,crypto,performance,Uint8Array,ArrayBuffer,window:{addEventListener(){}},location:{hash:'',href:'https://example.org/Kinora/'},
   setTimeout,clearTimeout,setInterval(){},navigator:{serviceWorker:sw},localStorage:{getItem(){}},
   document:{documentElement:{},body:make(),querySelectorAll:()=>[],createElement:make,getElementById:id=>elements[id]??=make()}});
 vm.runInContext(code,context);
 return {run:s=>vm.runInContext(s,context),elements,sw,context}
}
async function run(){
 const h=page(),g=page();
 const data=Buffer.alloc(5579123);for(let i=0;i<data.length;i++)data[i]=(i*31+i%113)%256;
 h.context.file=new File([data],'a.mp4');
 h.run('showRoom(true);queue=[file,new File([file],"b.webm")];loadFile(0,false);token="secret";v.currentTime=17');
 g.run('showRoom(false)');await g.run('prepareViewer()');
 function channel(){
   let events={};
   const fromHost={open:true,on:(key,fn)=>events[key]=fn,send:m=>queueMicrotask(()=>{g.context.msg=structuredClone(m);g.run('receive(msg)')}),close(){this.open=false;events.close?.()}};
   const fromGuest={open:true,send:m=>queueMicrotask(()=>events.data(structuredClone(m)))};
   h.context.channel=fromHost;h.run('accept(channel)');g.context.channel=fromGuest;g.run('upstream=channel');
   return events;
 }
 h.run('v.videoWidth=1920;v.videoHeight=1080;v.onloadedmetadata()');
 const ev=channel();await ev.data({op:'hello',name:'Guest',token:'secret'});
 assert.equal(h.run('guests.size'),1);assert.equal(g.run('current.name'),'a.mp4');assert.equal(g.elements.play.hidden,true);assert.equal(g.elements.progress.disabled,true);
 g.run('v.videoWidth=854;v.videoHeight=480;v.onloadedmetadata()');
 assert.equal(g.elements.quality.dataset.mismatch,'true');
 assert.equal(g.elements.quality.textContent,'Hôte 1920 × 1080  ·  Toi 854 × 480');
 g.run('v.videoWidth=1920;v.videoHeight=1080;v.emit_resize()');
 assert.equal(g.elements.quality.dataset.mismatch,'false');
 assert.equal(g.elements.quality.textContent,'Hôte 1920 × 1080  ·  Toi 1920 × 1080');
 h.run('v.videoWidth=848;v.videoHeight=480;v.emit_resize()');
 await new Promise(r=>setImmediate(r));
 assert.equal(g.elements.quality.dataset.mismatch,'true');
 g.run('v.videoWidth=848;v.videoHeight=480;v.emit_loadeddata()');
 assert.equal(g.elements.quality.textContent,'Hôte 848 × 480  ·  Toi 848 × 480');
 g.run('v.readyState=2;v.emit_loadeddata()');await new Promise(r=>setImmediate(r));
 assert.equal(h.run('playerSummary(channel)'),'Image chargée · 848 × 480');
 g.run('v.emit_playing()');await new Promise(r=>setImmediate(r));
 assert.equal(h.run('playerSummary(channel)'),'Lecture en cours · 848 × 480');
 await ev.data({op:'player',key:'expired',result:'error'});
 assert.equal(h.run('playerSummary(channel)'),'Lecture en cours · 848 × 480');
 g.run('v.error={code:4};v.onerror();v.error=null');await new Promise(r=>setImmediate(r));
 assert.equal(h.run('playerSummary(channel)'),'Format non lu');
 console.log('PASS per-viewer frame, playing and unsupported format reports');
 console.log('PASS late join, host resize, guest resize and resolution mismatch');
 assert.equal(g.run('v.currentTime'),17);assert.equal(g.run('v.paused'),true);
 await ev.data({op:'state',paused:false,at:70});assert.equal(h.run('v.paused'),true);assert.equal(h.run('v.currentTime'),17);
 h.run('v.play();v.currentTime=44;broadcast(state())');await new Promise(r=>setImmediate(r));
 assert.equal(g.run('v.paused'),false);assert.ok(Math.abs(g.run('v.currentTime')-44)<.2);
 console.log('PASS guest controls disabled, forged seek ignored, host play and seek applied');
 const sandbox=vm.createContext({self:{addEventListener(){},clients:{get:async()=>({postMessage:(data,ports)=>g.sw.message({data,ports})})}},ReadableStream,Response,MessageChannel,setTimeout,clearTimeout,ArrayBuffer,Uint8Array});
 vm.runInContext(swCode,sandbox);
 async function request(range,method='GET'){
   sandbox.url=new URL(g.run('v.src'),'https://example.org/Kinora/');
   sandbox.event={clientId:'tab',request:new Request(sandbox.url,{method,headers:range?{Range:range}:{}})};
   return vm.runInContext('serve(event,url)',sandbox)
 }
 for(const [range,start,end] of [['bytes=0-1',0,2],['bytes=32880-1789193',32880,1789194],['bytes=-777',data.length-777,data.length],['bytes=5000000-',5000000,data.length],['',0,data.length]]){
    const result=await request(range);assert.equal(result.status,range?206:200);
    const got=Buffer.from(await result.arrayBuffer());
    assert.equal(got.equals(data.subarray(start,end)),true);
    console.log('PASS '+(range||'whole file')+' '+got.length+' bytes identical')
 }
 assert.equal((await request('bytes=999999999-')).status,416);
 assert.equal((await request('','HEAD')).headers.get('content-length'),String(data.length));
 assert.equal((await request('','HEAD')).headers.get('content-type'),'video/mp4');
 h.run('addFiles([new File([file],"film.MKV",{type:"application/octet-stream"}),new File([],"empty.mkv"),new File([file],"wrong.mkv.txt")])');
 assert.equal(h.run('queue.length'),3);
 h.run('v.onended()');await new Promise(r=>setImmediate(r));assert.equal(g.run('current.name'),'b.webm');
 assert.equal(g.elements.quality.hidden,true);
 assert.equal(h.elements.quality.hidden,true);
 assert.equal(h.run('playerSummary(channel)'),'En attente de l’image');
 assert.equal((await request('','HEAD')).headers.get('content-type'),'video/webm');
 h.run('v.onended()');await new Promise(r=>setImmediate(r));
 assert.equal(g.run('current.type'),'mkv');
 const local=await fetch(h.run('v.src'));
 assert.equal(local.headers.get('content-type'),'video/x-matroska');
 assert.ok(Buffer.from(await local.arrayBuffer()).equals(data));
 const mkv=await request('bytes=100-2100175');
 assert.equal(mkv.status,206);
 assert.equal(mkv.headers.get('content-type'),'video/x-matroska');
 assert.equal(mkv.headers.get('content-range'),'bytes 100-2100175/'+data.length);
 assert.ok(Buffer.from(await mkv.arrayBuffer()).equals(data.subarray(100,2100176)));
 assert.equal(g.run('pending.size'),0);
 console.log('PASS MP4, WebM and MKV MIME, mixed playlist, MKV range and original bytes');
 const videos=[{id:6,w:1920,h:1080,codec:'V_MPEG4/ISO/AVC',compatible:true,fullLength:true},{id:1,w:640,h:640,codec:'V_MPEG4/ISO/AVC',compatible:true,fullLength:true}];
 h.context.videoList=videos;
 h.run("current.videos=videoList;current.mkv=true;current.scanned=true;catalog={videos:videoList,subs:[],audio:[],canPack:true};listSubs()");

 await new Promise(r=>setImmediate(r));
 assert.equal(g.run('fileVideos().length'),2);
 assert.equal(h.elements.videoLabel.hidden,false);
 assert.equal(g.elements.videoLabel.hidden,true);
 h.run("v.videoWidth=v.videoHeight=640;v.emit_loadeddata();$('quality').onclick()");
 assert.ok(h.elements.description.textContent.includes('1920 × 1080'));
 assert.ok(h.elements.description.textContent.includes('640 × 640'));
 h.run("swapMedia(new Blob(['HD bytes']),'',true,6);v.videoWidth=1920;v.videoHeight=1080;v.emit_loadeddata()");
 await new Promise(r=>setImmediate(r));
 assert.equal(g.run('current.videoId'),6);
 assert.equal(g.elements.videoLabel.hidden,true);
 assert.equal(await (await request('')).text(),'HD bytes');
 g.run("v.videoWidth=1920;v.videoHeight=1080;v.emit_loadeddata();$('quality').onclick()");
 assert.ok(g.elements.description.textContent.includes('✓ Piste 6 · 1920 × 1080'));
 assert.equal(g.elements.quality.dataset.mismatch,'false');
 console.log('PASS MKV video selection is host-only, selected dimensions and bytes reach viewer');
 const lines='WEBVTT\\n\\n00:00:00.200 --> 00:00:02.000\\nBonjour!\\n'.repeat(130);
 h.context.vttText=lines;
 h.run("catalog={subs:[{id:8,vtt:vttText}],audio:[]};current.subs=[{id:8,codec:'S_TEXT/UTF8',lang:'fra'}];broadcast({op:'tracks',key:current.key,subs:current.subs})");
 await new Promise(r=>setImmediate(r));
 g.run("selectSubtitle('8')");
 await new Promise(r=>setImmediate(r));
 assert.equal(await (await fetch(g.run('subtitle.src'))).text(),lines);
 assert.equal(h.run('selectedSub'),'');
 h.run("swapMedia(new Blob(['compatible MP4'],{type:'video/mp4'}),'2',true)");
 await new Promise(r=>setImmediate(r));
 assert.equal(g.run('current.type'),'mp4');
 assert.equal(await (await request('')).text(),'compatible MP4');
 assert.equal(await (await fetch(g.run('subtitle.src'))).text(),lines);
 assert.equal(g.run('v.paused'),true);
 const separate = new File(['1\\n00:00:00,050 --> 00:00:02,700\\nLe salon'], 'fr.srt');
 h.context.separate=separate;
 await h.run('importSub(separate,false)');
 await new Promise(r=>setImmediate(r));
 assert.equal(g.run('current.subs.length'),1,'private import must not be broadcast');
 await h.run('importSub(separate,true)');
 await new Promise(r=>setImmediate(r));
 assert.equal(g.run('current.subs.length'),2);
 assert.equal(g.run('selectedSub'),'8');
 g.run("selectSubtitle('-1')");
 await new Promise(r=>setImmediate(r));
 const shared=await (await fetch(g.run('subtitle.src'))).text();
 assert.ok(shared.includes('00:00:00.050 --> 00:00:02.700'));
 assert.ok(shared.includes('Le salon'));
 g.run("selectSubtitle('')");
 assert.equal(g.run('subtitle'),null);
 assert.equal(h.run('selectedSub'),'-1');
 console.log('PASS private versus shared captions and independent selection');
 console.log('PASS independent subtitle request, language preserved and switched media bytes');
 h.run('locked=true');
 let rejected=false;
 h.context.blocked={on(k,f){this[k]=f},open:true,send(m){rejected=m.op==='end'},close(){this.close?.()}};
 h.run('accept(blocked);blocked.data({op:"hello",token:"secret"})');
 assert.ok(rejected);assert.equal(h.run('guests.size'),1);
 console.log('PASS invalid range, HEAD, playlist transition, room lock, cleanup')
}
run().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})