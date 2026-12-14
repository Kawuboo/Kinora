// Only answer synthetic requests from the player tab. Never cache media.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event=>{
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin||!url.pathname.endsWith('/kinora-media'))return;
 event.respondWith(serve(event,url));
});
async function serve(event,url){
 const tab=await self.clients.get(event.clientId);
 const key=url.searchParams.get('key'),size=Number(url.searchParams.get('size'));
 if(!tab||!key||!Number.isSafeInteger(size)||size<=0)return new Response(null,{status:404});
 const range=event.request.headers.get('Range'),m=range&&/^bytes=(\d*)-(\d*)$/.exec(range);
 let first=0,last=size-1;
 if(m){
   first=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
   if(m[1]&&m[2])last=Math.min(last,Number(m[2]));
 }
 if((range&&!m)||first>last)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
 const type=url.searchParams.get('type');
 const mime=type==='mkv'?'video/x-matroska':type==='webm'?'video/webm':'video/mp4';
 const headers={'Content-Type':mime,'Content-Length':String(last-first+1),'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 if(m)headers['Content-Range']='bytes '+first+'-'+last+'/'+size;
 let pos=first,stop;
 const stream=new ReadableStream({
   pull(controller){
     const start=pos,end=Math.min(last+1,start+512*1024);
     return new Promise(resolve=>{
       const {port1,port2}=new MessageChannel();
       const timer=setTimeout(()=>{stop();controller.error(Error('timeout'))},35000);
       stop=()=>{clearTimeout(timer);port1.close();resolve()};
       port1.onmessage=({data})=>{
         stop();
         if(!(data instanceof ArrayBuffer)||data.byteLength!==end-start){controller.error(Error('lost connection'));return}
         pos=end; controller.enqueue(new Uint8Array(data));
         if(pos>last)controller.close();
       };
       tab.postMessage({key,start,end},[port2]);
     });
   },
   cancel(){stop?.()}
 });
 return new Response(event.request.method==='HEAD'?null:stream,{status:m?206:200,headers})
}