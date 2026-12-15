'use strict';
const $=id=>document.getElementById(id);
const icons={
help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2M12 17h.01',
globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6v6h6M10 12l5 3-5 3Z',
shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8.5 11.5l2.5 2.5 5-5',
link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.8M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.8-1.8',
x:'M6 6l12 12M6 18 18 6',play:'M6 4v16l13-8Z',pause:'M8 4v16M16 4v16',plus:'M4 12h16M12 4v16',
exit:'M10 3H4v18h6M10 12h12m-5-5 5 5-5 5',full:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
sound:'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
mute:'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5',
subs:'M2 5h20v14H2ZM6 11h2M12 11h6M6 15h8M17 15h1'
};
function icon(name){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const en={video:'Video',shareSubs:'Share subtitles',audio:'Audio',subtitles:'Subtitles',help:'How it works',create:'Create a screening',choose:'Choose a video',drop:'or drop your files here',join:'Join a screening',invite:'Invite',leave:'Leave',resume:'Enable playback',queue:'Playlist',add:'Add videos',private:'Peer-to-peer connection',beta:'Test version'};
let english=localStorage.getItem('kinora-language')==='en';
const t=(fr,en)=>english?en:fr;
const v=$('video'), modal=$('modal'), input=$('field'), nick=$('nick');
const localFile=location.protocol==='file:';
let host=false,active=false,peer,upstream,token='',roomId='',queue=[],index=0,current,src,locked=false,net='waiting',inviteURL='',desired,subtitle;
const guests=new Map(),pending=new Map();
let serial=0;
const uid=()=>crypto.randomUUID().replaceAll('-','');
const status=s=>$('status').textContent=s;
let toastTimer;
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5000)}
function label(id,s){$(id).title=s;$(id).setAttribute('aria-label',s)}
function promptBox(title,body,action,fn,field,name=false){
 if(modal.open)modal.close();
 $('heading').textContent=title;$('description').textContent=body;
 input.hidden=field===undefined;input.value=field||'';input.readOnly=!!field;
 input.placeholder=t('Lien de la séance','Screening link');input.setAttribute('aria-label',input.placeholder);
 nick.hidden=!name;nick.placeholder=t('Ton pseudo','Nickname');nick.setAttribute('aria-label',nick.placeholder);nick.required=name;
 $('confirm').textContent=action||'OK';
 $('form').onsubmit=e=>{e.preventDefault();if(fn?.()!==false)modal.close()};
 modal.showModal();if(field)input.select();else if(!input.hidden)input.focus();else if(name)nick.focus();
}
$('close').onclick=()=>modal.close();
$('help').onclick=()=>promptBox(t('Comment ça marche ?','How it works'),t(
'1. Choisis un MP4, un MKV ou un WebM. Pour un MKV, chaque navigateur doit savoir lire ses pistes vidéo et audio.\n\n2. Clique sur Inviter et partage le lien en privé sur Discord. Garde cet onglet ouvert.\n\n3. Lance la lecture quand tes amis sont prêts. Seul l’hôte pilote la séance. Volume et sous-titres restent individuels.\n\nEn P2P, tes invités peuvent voir ton adresse IP et conserver la vidéo. Partage uniquement des contenus autorisés avec des personnes de confiance. Certains réseaux bloquent la connexion directe.',
'1. Choose an MP4, MKV or WebM. For MKV, each browser must support the video and audio tracks.\n\n2. Click Invite and share the link privately on Discord. Keep this tab open.\n\n3. Press play when everyone is ready. Only the host controls playback. Volume and subtitles are individual.\n\nPeers can see your IP address and keep the video. Only share authorized content with trusted friends. Some networks block direct connections.'));
$('lang').onclick=()=>{english=!english;localStorage.setItem('kinora-language',english?'en':'fr');translate()};
function translate(){
 document.documentElement.lang=english?'en':'fr';
 document.querySelectorAll('[data-t]').forEach(n=>{n.dataset.fr??=n.textContent;n.textContent=t(n.dataset.fr,en[n.dataset.t])});
 $('lang').lastElementChild.textContent=t('FR','EN');
 label('lang',t('Switch to English','Passer en français'));label('help',t('Comment ça marche ?','How it works'));label('close',t('Fermer','Close'));label('subs',t('Sous-titres','Subtitles'));label('full',t('Plein écran','Fullscreen'));
 $('role').textContent=host?t('Hôte','Host'):t('Spectateur','Viewer');
 if(active&&host){renderQueue();roster();hostStatus()}
 if(active){renderResolution();refreshTracks()}
 controls()
}
function showRoom(isHost){
 host=isHost;active=true;$('home').hidden=true;$('room').hidden=false;document.body.classList.add('watching');
 for(const id of ['hostTools','invite','play'])$(id).hidden=!host;
 $('progress').disabled=!host;
 translate()
}
function goHome(){history.replaceState(null,'',location.pathname);location.reload()}
$('leave').onclick=()=>host?promptBox(t('Fermer la séance ?','End this screening?'),t('Tous les spectateurs seront déconnectés.','All viewers will be disconnected.'),t('Fermer la séance','End screening'),()=>{broadcast({op:'end'});goHome()}):goHome();
window.addEventListener('pagehide',()=>{peer?.destroy();if(src)URL.revokeObjectURL(src)});
$('choose').onclick=$('add').onclick=()=>$('files').click();
$('files').onchange=e=>{addFiles([...e.target.files]);e.target.value=''};
document.ondragover=e=>{e.preventDefault();$('drop').classList.add('over')};
document.ondragleave=()=>$('drop').classList.remove('over');
document.ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');if(!active||host)addFiles([...e.dataTransfer.files])};
function addFiles(files){
 const usable=files.filter(f=>f.size&&/\.(mp4|mkv|webm)$/i.test(f.name));
 if(usable.length!==files.length)toast(t('Sélectionne des fichiers MP4, MKV ou WebM non vides.','Select non-empty MP4, MKV or WebM files.'));
 if(!usable.length)return;
 queue.push(...usable);
 if(!active){
   roomId='kinora-'+uid();token=uid();inviteURL=location.href.split(/[?#]/)[0]+'#'+roomId+'.'+token;
   showRoom(true);loadFile(0,false);if(!localFile)connect()
 }else renderQueue()
}
function row(title,action,fn,selected=false){
 const div=document.createElement('div'),b=document.createElement('button'),s=document.createElement('span');
 div.className='row'+(selected?' active':'');s.textContent=title;b.onclick=fn;
 if(action){div.append(s,b);b.textContent=action}else{b.innerHTML=icon(selected?'sound':'play');b.append(s);div.append(b)}
 return div
}
function renderQueue(){$('list').replaceChildren(...queue.map((f,i)=>row(f.name,null,()=>loadFile(i,true),i===index)))}
function loadFile(i,autostart){
 index=i;const file=queue[i];current={key:uid(),sourceId:uid(),name:file.name,size:file.size,type:file.name.split('.').pop().toLowerCase()};
 if(src)URL.revokeObjectURL(src);
 // Some operating systems expose MKV files as application/octet-stream.
 // A typed Blob view keeps the original bytes and avoids loading the entire file.
 const source=current.type==='mkv'?file.slice(0,file.size,'video/x-matroska'):file;
 src=URL.createObjectURL(source);analyzeFile(file);
 renderQueue();setVideo(src);hostStatus();broadcast(state(true));if(autostart)start()
}
function setVideo(url){
 measured=null;desired=null;lastReport='';renderResolution();
 if(host)roster();
 if(selectedSub!=='file'){clearSubs();if(selectedSub)selectSubtitle(selectedSub)}
 $('title').textContent=current.name;$('unlock').hidden=true;
 v.src=url;v.load()
}
function controls(){
 $('play').innerHTML=icon(v.paused?'play':'pause');label('play',v.paused?t('Lecture','Play'):t('Pause','Pause'));
 $('sound').innerHTML=icon(v.muted||!v.volume?'mute':'sound');label('sound',v.muted?t('Réactiver le son','Unmute'):t('Couper le son','Mute'))
}
const clock=s=>new Date((Number.isFinite(s)?s:0)*1000).toISOString().slice(s>=3600?11:14,19);
v.ontimeupdate=()=>{$('time').textContent=clock(v.currentTime);$('progress').value=v.currentTime};
v.ondurationchange=()=>{$('duration').textContent=clock(v.duration);$('progress').max=Number.isFinite(v.duration)?v.duration:1};
// Compare the two media elements, never the CSS size of the player.
let measured=null,lastReport='';
function reportPlayer(result){
 if(host||!active||!current||!upstream?.open)return;
 const tag=current.key+result+dimensions(measured);
 if(tag===lastReport)return;
 lastReport=tag;send(upstream,{op:'player',key:current.key,result,resolution:measured})
}
function playerSummary(c){
 const report=c.kinoraReport;
 if(!report||report.key!==current?.key)return t('En attente de l’image','Waiting for video');
 const size=validSize(report.resolution)?' · '+dimensions(report.resolution):'';
 switch(report.result){
   case 'ready':return t('Image chargée','Video frame loaded')+size;
   case 'playing':return t('Lecture en cours','Playing')+size;
   case 'paused':return t('En pause','Paused')+size;
   case 'blocked':return t('Lecture à activer','Waiting for playback permission');
   case 'unsupported':return t('Format non lu','Cannot decode video');
   case 'noimage':return t('Aucune image détectée','No video detected');
   default:return t('Erreur de lecture','Playback error')
 }
}
function reportFrame(){
 if(v.readyState>=2&&!v.error)reportPlayer(measured?'ready':'noimage')
}
function validSize(size){
 return !!size && [size.w,size.h].every(n=>Number.isSafeInteger(n)&&n>0&&n<=65535);
}
function hostSize(){
 if(host)return measured;
 if(desired?.key===current?.key&&validSize(desired?.resolution))return desired.resolution;
 return null
}
function dimensions(size){return size?size.w+' × '+size.h:'…'}
function fileVideos(){
 return current?.mkv&&Array.isArray(current.videos)?current.videos.slice(0,64).filter(validSize):[]
}
function renderResolution(){
 const button=$('quality'),source=hostSize();
 const mismatch=!!(source&&measured&&(source.w!==measured.w||source.h!==measured.h));
 const caption=t('Hôte ','Host ')+dimensions(source)+(host?'':'  ·  '+t('Toi ','You ')+dimensions(measured));
 button.hidden=!measured&&!source&&!fileVideos().length;
 if(button.textContent!==caption)button.textContent=caption;
 button.dataset.mismatch=String(mismatch);
 label('quality',caption+' — '+t('Détails de la vidéo','Video details'))
}
function measureVideo(){
 if(!current||!v.readyState)return;
 const size={w:v.videoWidth,h:v.videoHeight};
 if(!validSize(size)||(size.w===measured?.w&&size.h===measured?.h))return;
 measured=size;renderResolution();
 if(host)broadcast(state());else reportFrame()
}
v.onloadedmetadata=()=>{measureVideo();onMediaReady();if(!host)sync(true)};
v.addEventListener('loadeddata',()=>{measureVideo();reportFrame()});
v.addEventListener('playing',()=>reportPlayer(measured?'playing':'noimage'));
v.addEventListener('pause',()=>{if(measured&&!v.error)reportPlayer('paused')});
v.addEventListener('resize',measureVideo);
$('quality').onclick=()=>{
 const source=hostSize();
 const lines=[t('Lecteur de l’hôte  ','Host player  ')+dimensions(source)];
 if(!host)lines.push(t('Ton lecteur  ','Your player  ')+dimensions(measured));
 const videos=fileVideos(),selected=videos.find(tr=>tr.id===current?.videoId);
 if(videos.length){
   lines.push(t('Pistes du MKV','MKV video tracks'));
   for(const tr of videos)lines.push((tr===selected?'✓ ':'')+videoTitle(tr));
   if(current.type==='mkv')lines.push(t('Lecture directe · piste choisie par le navigateur','Direct playback · browser-selected track'))
 }
 if(current?.size)lines.push(t('Fichier  ','File  ')+(current.size/1000000).toLocaleString(english?'en':'fr',{maximumFractionDigits:1})+t(' Mo',' MB'));
 let note=t('Kinora transmet la vidéo sans la réencoder. Le plein écran change la taille d’affichage, pas la résolution de la vidéo.','Kinora sends the video without re-encoding it. Fullscreen changes the display size, not the video resolution.');
 if(!source&&!host)note=t('Si la résolution de l’hôte ne s’affiche pas, demande-lui de recharger Kinora et de recréer la séance.','If the host resolution stays unknown, ask the host to reload Kinora and start a new screening.');
 else if($('quality').dataset.mismatch==='true')note=t('Les lecteurs indiquent deux résolutions différentes. Rejoins à nouveau la séance dans un navigateur à jour et compare ces valeurs.','The players report different resolutions. Rejoin in an up-to-date browser and compare again.');
 else if(videos.length>1&&source&&videos.some(tr=>tr.fullLength&&tr.w*tr.h>source.w*source.h)){
   note=t('Le MKV contient une piste de plus grande résolution. L’hôte peut vérifier les pistes disponibles dans le menu Vidéo.','The MKV contains a higher-resolution track. The host can check available tracks in the Video menu.')
 }
 else if(videos.length===1&&source&&source.w===videos[0].w&&source.h===videos[0].h&&source.h<720){
   note=t('La seule piste vidéo détectée dans ce MKV a cette résolution. Pour obtenir plus de détails, il faut une source de meilleure qualité.','This is the resolution of the only video track detected in this MKV. More detail requires a higher-quality source.')
 }
 else if(videos.length&&source&&!videos.some(tr=>tr.w===source.w&&tr.h===source.h)){
   note=t('Les dimensions indiquées par le MKV et le lecteur diffèrent. Vérifiez la piste dans VLC et comparez le mode MP4 et la lecture directe.','The MKV and player dimensions differ. Check the track in VLC and compare MP4 mode with direct playback.')
 }
 else if(current?.mkv&&!current.scanned){
   note=t('Les dimensions des pistes du MKV ne sont pas encore disponibles. Vérifiez le résultat de l’analyse sous le lecteur.','MKV track dimensions are not yet available. Check the analysis below the player.')
 }
 else if(source&&source.h<720)note=t('Le lecteur de l’hôte indique moins de 720 pixels de hauteur. Pour une séance en Full HD, vérifiez les dimensions du fichier chez l’hôte et choisissez la version 1920 × 1080.','The host player reports fewer than 720 pixels in height. For Full HD, check the host file dimensions and select the 1920 × 1080 copy.');
 promptBox(t('Résolution vidéo','Video resolution'),lines.join('\n')+'\n\n'+note)
};
function playbackError(){
 reportPlayer([3,4].includes(v.error?.code)?'unsupported':'error');
 if(host&&current?.mkv&&current.type==='mkv'){
   tryCompatibility();
   if(scanning||processing){status(t('Préparation du mode compatible…','Preparing compatibility mode…'));return}
 }
 if(current?.type==='mkv'&&[3,4].includes(v.error?.code)){
   status(t('Ce MKV ne se lit pas ici. Essaie Chrome ou Edge à jour, ou une version MP4 (H.264 et AAC).','Cannot play this MKV here. Try an updated Chrome or Edge, or an MP4 version (H.264 and AAC).'));
 }else status(t('Lecture impossible. Essaie un MP4 H.264/AAC ou vérifie la connexion.','Playback failed. Try MP4 H.264/AAC or check your connection.'));
}
v.onerror=playbackError;
async function start(){
 try{await v.play();$('unlock').hidden=true}catch(e){if(e.name==='NotAllowedError'){$('unlock').hidden=false;reportPlayer('blocked')}}
}
$('unlock').onclick=()=>{if(!host&&desired?.paused)return;start()};
$('play').onclick=v.onclick=()=>{if(host)v.paused?start():v.pause()};
$('progress').oninput=e=>{if(host&&v.readyState)v.currentTime=Number(e.target.value)};
$('volume').oninput=e=>{v.muted=false;v.volume=Number(e.target.value)};
$('sound').onclick=()=>{v.muted=!v.muted;if(!v.muted&&!v.volume){v.volume=1;$('volume').value=1}};
v.onvolumechange=controls;
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('player').requestFullscreen()}catch{toast(t('Plein écran indisponible.','Fullscreen unavailable.'))}};
v.onended=()=>{if(host&&index+1<queue.length)loadFile(index+1,true)};
function clearSubs(){clearDisplay();if(subtitle){URL.revokeObjectURL(subtitle.src);subtitle.remove();subtitle=null}}
$('subs').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});$('subChoice').focus();try{$('subChoice').showPicker?.()}catch{}};
 
// The host is the sole source of playback state. Guests can request ranges of the current file only.
function send(c,m){if(c?.open)try{c.send(m)}catch{c.close()}}
function broadcast(m){for(const c of guests.keys())send(c,m)}
function state(fresh=false){return {op:'state',file:fresh?current:null,resolution:measured,key:current.key,at:v.currentTime||0,paused:v.paused||v.ended}}
for(const event of ['play','pause','seeked','playing'])v.addEventListener(event,()=>{
 controls();if(host&&current)broadcast(state())
});
setInterval(()=>{if(host&&current&&guests.size)broadcast(state())},1500);
function sync(force=false){
 if(!desired||!v.readyState||desired.key!==current?.key)return;
 const at=desired.at+(desired.paused?0:Math.min(2,(performance.now()-desired.received)/1000));
 const drift=at-v.currentTime;
 if((force||Math.abs(drift)>(desired.paused ? .12 : .8))&&Number.isFinite(v.duration))v.currentTime=Math.min(v.duration,at);
 v.playbackRate=desired.paused||Math.abs(drift)<.12||Math.abs(drift)>.8?1:drift>0?1.04:.96;
 if(desired.paused){v.pause();$('unlock').hidden=true}else if(v.paused)start()
}
function hostStatus(){
 if(!host)return;
 if(localFile)$('invite').hidden=true;
 if(v.error){$('invite').disabled=net==='waiting';playbackError();return}
 if(localFile){$('invite').hidden=true;status(t('Aperçu local · Les invitations nécessitent le site en ligne.','Local preview · Invitations require the hosted site.'));return}
 status(net==='ready'?t('Séance prête · Partage le lien avec tes amis.','Ready · Share the link with friends.'):net==='waiting'?t('Préparation du lien…','Preparing your link…'):t('Lecture locale · Service de connexion indisponible.','Local playback · Connection service unavailable.'));
 $('invite').disabled=net==='waiting';
 if(net==='error')$('invite').lastElementChild.textContent=t('Réessayer','Retry')
}
function roster(){
 $('count').textContent=t('Spectateurs','Viewers')+' · '+guests.size;
 $('lock').textContent=locked?t('Déverrouiller','Unlock'):t('Verrouiller','Lock');
 $('people').replaceChildren(...[...guests].map(([c,name])=>row(name+'\n'+playerSummary(c),t('Exclure','Remove'),()=>{c.removed=true;guests.delete(c);send(c,{op:'end'});setTimeout(()=>c.close(),250);roster()})))
}
$('lock').onclick=()=>{locked=!locked;roster()};
$('invite').onclick=()=>{
 if(net==='error'){peer?.destroy();net='waiting';$('invite').lastElementChild.textContent=t('Inviter','Invite');hostStatus();connect();return}
 promptBox(t('Inviter des amis','Invite friends'),t('Partage ce lien en privé. Toute personne qui le possède peut rejoindre la séance tant qu’elle est déverrouillée et accéder à la vidéo.','Share privately. Anyone with the link can join an unlocked room and access the video.'),t('Copier le lien','Copy link'),()=>{
 navigator.clipboard.writeText(inviteURL).then(()=>toast(t('Lien copié','Link copied'))).catch(()=>toast(inviteURL))
 },inviteURL);
};
function joinBox(link){
 if(localFile)return promptBox(t('Aperçu local','Local preview'),t('Ouvre Kinora en HTTPS pour rejoindre une séance. Tu peux déjà essayer le lecteur avec tes fichiers.','Open Kinora over HTTPS to join a screening. You can test the player with your own files here.'));
 promptBox(t('Rejoindre une séance','Join a screening'),t('Utilise un lien reçu d’un ami de confiance. En P2P, l’hôte peut voir ton adresse IP.','Only join trusted friends. In P2P the host may see your IP address.'),t('Rejoindre','Join'),()=>{
 const hash=input.value.trim().split('#').pop();
 const match=/^(kinora-[0-9a-f]{32})\.([0-9a-f]{32})$/.exec(hash);
 if(!match||!nick.value.trim()){$('description').textContent=t('Vérifie le lien et ton pseudo.','Check the link and your name.');return false}
 roomId=match[1];token=match[2];history.replaceState(null,'','#'+hash);showRoom(false);
 status(t('Connexion à l’hôte…','Connecting to host…'));
 prepareViewer().then(connect).catch(()=>fail(t('Ouvre ce lien en HTTPS dans Chrome, Edge ou Firefox.','Open this link over HTTPS in Chrome, Edge or Firefox.')))
 },link,true)
}
$('join').onclick=()=>joinBox('');
function fail(msg){
 if(host){net='error';hostStatus();return}
 if(!active)return;active=false;v.pause();status(msg);if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
 promptBox(t('Séance indisponible','Screening unavailable'),msg,t('Retour à l’accueil','Go home'),goHome);
 modal.addEventListener('close',goHome,{once:true})
}
const unavailable=()=>t('Hôte hors ligne ou connexion directe impossible. Vérifie le lien et le réseau.','Host offline or direct connection unavailable. Check your link and network.');
async function connect(){
 try{
 if(!window.Peer)await new Promise((resolve,reject)=>{
   const timeout=setTimeout(reject,15000);
   const script=document.createElement('script');
   script.src='https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
   script.onload=()=>{clearTimeout(timeout);resolve()};script.onerror=()=>{clearTimeout(timeout);reject()};document.head.append(script)
 });
 const config={secure:true,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}]}};
 const p=peer=host?new Peer(roomId,config):new Peer(config);
 const timer=setTimeout(()=>{if(p===peer&&net==='waiting')fail(unavailable())},24000);
 p.on('error',err=>{if(peer!==p)return;if(!host&&upstream?.open)return;if(host&&net==='ready'&&['webrtc','peer-unavailable'].includes(err.type))return;clearTimeout(timer);fail(unavailable())});
 p.on('connection',c=>{if(host)accept(c);else c.close()});
 p.on('disconnected',()=>{if(p===peer&&host&&!p.destroyed){net='waiting';hostStatus();setTimeout(()=>{if(!p.destroyed&&p.disconnected)p.reconnect()},1500)}});
 p.on('open',()=>{
   if(host){net='ready';clearTimeout(timer);hostStatus();return}
   const c=upstream=p.connect(roomId,{reliable:true});
   c.on('open',()=>send(c,{op:'hello',token,name:nick.value.trim()}));
   c.on('data',m=>{clearTimeout(timer);receive(m)});
   c.on('error',()=>fail(unavailable()));c.on('close',()=>fail(t('Connexion avec l’hôte terminée.','Host disconnected.')))
 })
 }catch{fail(unavailable())}
}
function accept(c){
 const timeout=setTimeout(()=>{if(!guests.has(c))c.close()},10000);
 function drop(){clearTimeout(timeout);guests.delete(c);roster()}
 c.on('error',drop);c.on('close',drop);
 let busy=0;
 c.on('data',async m=>{
   if(!guests.has(c)){
     if(c.removed||m?.op!=='hello'||m.token!==token||locked){send(c,{op:'end'});setTimeout(()=>c.close(),200);return}
     clearTimeout(timeout);guests.set(c,String(m.name||'Ami').replace(/\s+/g,' ').slice(0,24));roster();send(c,state(true));return
   }
   if(m?.op==='caption'){await sendCaption(c,m);return}
   // A viewer report is display-only and must refer to this file.
   if(m?.op==='player'){
     if(m.key!==current.key||!['ready','playing','paused','blocked','unsupported','noimage','error'].includes(m.result))return;
     c.kinoraReport={key:m.key,result:m.result,resolution:validSize(m.resolution)?{w:m.resolution.w,h:m.resolution.h}:null};
     roster();return
   }
   if(m?.op!=='read'||m.key!==current.key||busy>=8)return;
   const {id,start,end}=m;
   if(![id,start,end].every(Number.isSafeInteger)||id<1||start<0||end>current.size||end<=start||end-start>524288)return;
   busy++;
   try{
     const file=sourceFile;
     for(let off=start;off<end;off+=15360){
       while(c.open&&(c.dataChannel?.bufferedAmount>524288||c.bufferSize>64))await new Promise(r=>setTimeout(r,15));
       if(!c.open||!guests.has(c)||current.key!==m.key)return;
       const bytes=await file.slice(off,Math.min(end,off+15360)).arrayBuffer();
       send(c,{op:'chunk',id,off:off-start,bytes})
     }
   }catch{send(c,{op:'lost',id})}finally{busy--}
 })
}
async function prepareViewer(){
 if(!navigator.serviceWorker)throw Error();
 const workerURL=new URL('./sw.js?v=2',location.href).href;
 const sw=navigator.serviceWorker;
 await sw.register(workerURL,{scope:'./',updateViaCache:'none'});
 // An older controller may still be active on the first visit after an update.
 if(sw.controller?.scriptURL!==workerURL)await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>finish(false),12000);
   function changed(){if(sw.controller?.scriptURL===workerURL)finish(true)}
   function finish(ok){
     clearTimeout(timeout);sw.removeEventListener('controllerchange',changed);
     if(ok)resolve();else reject(Error('Service worker unavailable'))
   }
   sw.addEventListener('controllerchange',changed);
   changed()
 });
 navigator.serviceWorker.addEventListener('message',event=>{
   const {key,start,end}=event.data,port=event.ports[0];
   if(!port)return;
   if(!upstream?.open||key!==current?.key||end-start>524288||end<=start||pending.size>16){port.postMessage(null);return}
   const id=++serial,bytes=new Uint8Array(end-start);
   const job={bytes,offset:0,finish(ok){clearTimeout(job.timer);pending.delete(id);port.postMessage(ok?bytes.buffer:null,ok?[bytes.buffer]:[]);port.close()}};
   job.timer=setTimeout(()=>job.finish(false),30000);
   pending.set(id,job);send(upstream,{op:'read',id,key,start,end})
 })
}
function receive(m){
 if(!active||!m)return;
 if(m.op==='end'){fail(t('Salon fermé, verrouillé ou accès interrompu.','Room closed, locked or access ended.'));return}
 if(m.op==='tracks'&&m.key===current?.key&&Array.isArray(m.subs)){current.subs=m.subs;current.scanned=!!m.scanned;if(Array.isArray(m.videos))current.videos=m.videos;refreshTracks();renderResolution();return}
 if(m.op==='caption'){receiveCaption(m);return}
 if(m.op==='state'){
   net='ready';
   if(m.file&&/^[a-f0-9]{32}$/.test(m.file.key)&&Number.isSafeInteger(m.file.size)&&m.file.size>0){
     for(const p of pending.values())p.finish(false);
     if(current?.sourceId!==m.file.sourceId){selectedSub='';delivery=null;clearSubs();trackNote('')}
     current=m.file;refreshTracks();
     setVideo('./kinora-media?'+new URLSearchParams({key:current.key,size:current.size,type:current.type}));
   }
   if(m.key!==current?.key||!Number.isFinite(m.at))return;
   desired={...m,received:performance.now()};renderResolution();sync();
   if(!v.error)status(m.paused?t('En pause · Commandes réservées à l’hôte','Paused · Host controls playback'):t('Lecture synchronisée','Synced playback'));
 }else{
   const p=pending.get(m.id);if(!p)return;
   if(m.op==='lost'){p.finish(false);return}
   if(m.op!=='chunk')return;
   const bytes=new Uint8Array(m.bytes);
   if(m.off!==p.offset||p.offset+bytes.length>p.bytes.length){p.finish(false);return}
   p.bytes.set(bytes,p.offset);p.offset+=bytes.length;
   if(p.offset===p.bytes.length)p.finish(true)
 }
}
bindTrackMenus();translate();
if(location.hash)joinBox(location.href);
