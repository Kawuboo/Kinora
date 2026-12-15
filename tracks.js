'use strict';
// Matroska analysis runs on the host only. The audience receives the selected
// audio inside the same MP4, and requests individual text tracks on demand.
let mkvWorker=null,catalog=null,sourceFile=null,processing=false,attempted=false,scanning=false;
let selectedSub='',delivery=null,resumeAt=null;
function stopAnalysis(){
 for(const done of pictureJobs.values())done({error:true});
 mkvWorker?.terminate();mkvWorker=null;processing=false;scanning=false;
}
function trackTitle(item,i){
 const codes={fra:'FR',fre:'FR',eng:'EN',jpn:'JA',deu:'DE',ger:'DE',ita:'IT',spa:'ES',ara:'AR',kor:'KO',zho:'ZH',chi:'ZH',und:''};
 const lang=codes[item.lang]??String(item.lang||'').toUpperCase();
 return [lang,item.name||t('Piste ','Track ')+(i+1),item.picture?'PGS':String(item.codec||'').replace(/^A_|^S_TEXT\//,'')].filter(Boolean).join(' · ')
}
function option(select,value,name,disabled=false){
 const item=document.createElement('option');item.value=value;item.textContent=name;item.disabled=disabled;select.append(item)
}
function videoTitle(track){
 const codecs={'V_MPEG4/ISO/AVC':'H.264','V_MPEGH/ISO/HEVC':'HEVC','V_VP9':'VP9','V_AV1':'AV1'};
 return [t('Piste ','Track ')+track.id,validSize(track)?dimensions(track):'…',codecs[track.codec]||track.codec,track.name].filter(Boolean).join(' · ')
}
function refreshTracks(){
 const enabled=!!current;
 $('tracks').hidden=!enabled;
 if(!enabled)return;
 const audio=$('audioChoice'),captions=$('subChoice');
 const video=$('videoChoice'),videos=host?catalog?.videos||[]:[];
 $('videoLabel').hidden=videos.length<2;
 video.replaceChildren();
 if(videos.length>1){
   option(video,'',t('MKV · Choix du navigateur','MKV · Browser selection'));
   for(const track of videos)option(video,String(track.id),videoTitle(track)+(track.compatible?'':t(' · Mode MP4 indisponible',' · MP4 unavailable')),!track.compatible);
   video.value=String(current.videoId??'');
   video.disabled=processing||!videos.some(tr=>tr.compatible)
 }
 $('audioLabel').hidden=!host||!current.mkv;
 $('shareSubs').hidden=!host;
 $('convert').hidden=!host||(!catalog?.canPack&&current.type!=='mp4');
 $('convert').disabled=processing;
 $('convert').textContent=current.type==='mp4'?t('Revenir au MKV','Restore MKV'):t('Mode MP4','MP4 mode');
 audio.replaceChildren();captions.replaceChildren();
 option(captions,'',t('Désactivés','Off'));
 const subs=current.subs||[];
 const hint=$('captionHint');
 hint.hidden=!current.mkv||subs.some(s=>!s.unsupported)||!current.scanned;
 hint.textContent=subs.length?t('Pistes détectées mais non lisibles. Un fichier SRT ou VTT peut les remplacer.','These tracks cannot be read. Try a separate SRT or VTT file.'):t('Aucune piste intégrée détectée. L’hôte peut partager un fichier SRT, VTT, ASS ou SSA.','No embedded subtitles found. The host can share an SRT, VTT, ASS or SSA file.');
 subs.forEach((s,i)=>option(captions,String(s.id),trackTitle(s,i)+(s.unsupported?t(' · Non pris en charge',' · Unsupported'):''),!!s.unsupported));
 option(captions,'file',t('Importer pour moi…','Load for me…'));
 captions.value=selectedSub;
 if(!host)return;
 option(audio,'',t('Son d’origine','Original audio'));
 const choices=catalog?.audio||[];
 choices.forEach((a,i)=>{
   option(audio,String(a.id),trackTitle(a,i),!a.compatible);
   option(audio,'aac-'+a.id,trackTitle(a,i)+t(' → AAC stéréo',' → Stereo AAC'))
 });
 audio.disabled=processing||(!catalog?.canPack&&!current.videoId)||!choices.length;
 audio.value=current.audio||''
}
function trackNote(msg){$('trackNote').textContent=msg}
function analyzeFile(file){
 stopAnalysis();catalog=null;attempted=false;resumeAt=null;selectedSub='';delivery=null;
 extras=[];nextExtra=-1;sourceFile=file;current.subs=[];trackNote('');
 if(current.type!=='mkv'){refreshTracks();return}
 current.mkv=true;current.subs=[];refreshTracks();
 if(typeof Worker==='undefined')return;
 scanning=true;
 const error=()=>{stopAnalysis();trackNote(t('Analyse MKV indisponible. Essaie un MP4 H.264/AAC.','MKV scan unavailable. Try MP4 H.264/AAC.'));refreshTracks()};
 try{
   const worker=mkvWorker=new Worker('./matroska.js?v=3');
   worker.onerror=()=>{if(mkvWorker===worker)error()};
   worker.onmessage=({data:m})=>{
     if(worker!==mkvWorker)return;
     if(m.bitmap){finishPicture(m);return}
     if(m.percent!==undefined){trackNote(t('Analyse des pistes… ','Reading tracks… ')+m.percent+' %');return}
     if(m.converting!==undefined){trackNote(t('Préparation du son AAC… ','Preparing AAC audio… ')+m.converting+' %');return}
     if(m.error){
       if(!catalog){error();return}
       processing=false;refreshTracks();
       if(v.error)status(t('Lecture indisponible avec cette piste.','Cannot play this track.'));
       trackNote(m.error==='aac'?t('Conversion audio impossible. Essaie une autre piste ou un MP4 avec du son AAC.','Audio conversion failed. Try another track or an MP4 with AAC audio.'):t('Cette piste ne peut pas être préparée. Essaie le son AAC stéréo.','Cannot prepare this track. Try stereo AAC.'));return
     }
     if(m.catalog){
       scanning=false;catalog=m.catalog;current.scanned=true;
       current.videos=catalog.videos;renderResolution();
       listSubs();
       const notes=[];
       if(!catalog.canPack)notes.push(t('Mode MP4 indisponible pour cette vidéo.','MP4 mode unavailable for this video.'));
       if(catalog.unsupportedSubs)notes.push(t('Une piste est illisible ici. Tu peux partager un fichier séparé.','Some tracks are unsupported. You can share a separate file.'));
       if(catalog.audioTotal&&!catalog.audio.some(a=>a.compatible))notes.push(t('Choisis une piste AAC stéréo dans le menu Son.','Select a stereo AAC option under Audio.'));
       if(!notes.length)notes.push(t('Le son choisi par l’hôte s’applique à la séance.','Audio selection applies to the whole room.'));
       trackNote(notes.join(' '));
       const multiple=catalog.videos.length>1&&catalog.canPack;
       const auto=catalog.video==='V_MPEG4/ISO/AVC'&&v.paused&&!v.currentTime&&
         (!catalog.audioTotal||catalog.audio.some(a=>a.compatible&&a.codec==='A_AAC'));
       if(multiple||auto||v.error||v.readyState>=1&&!v.videoWidth||(!v.readyState&&!v.canPlayType('video/x-matroska')))tryCompatibility();
       return
     }
     if(m.result){
       processing=false;
       const chosen=catalog.audio.find(a=>a.id===m.id);
       swapMedia(m.result,chosen?(m.stereo?'aac-':'')+chosen.id:'',true,m.videoId);
       const packed=catalog.videos.find(tr=>tr.id===m.videoId);
       trackNote(t('Mode MP4 · Vidéo sans réencodage','MP4 mode · Original video')+(packed?' · '+dimensions(packed):'')+(chosen?' · '+trackTitle(chosen,catalog.audio.indexOf(chosen))+(m.stereo?' → AAC':''):''))
     }
   };
   worker.postMessage({file})
 }catch{error()}
}
function tryCompatibility(){
 if(!host||!current?.mkv||current.type!=='mkv'||processing||attempted||!catalog?.canPack)return;
 attempted=true;
 const track=catalog.audio.find(a=>a.compatible&&a.codec==='A_AAC')||catalog.audio.find(a=>a.compatible);
 if(catalog.audioTotal&&!track){
   if(v.error)status(t('Choisis une piste audio ci-dessous.','Choose an audio track below.'));
   trackNote(t('Pour démarrer, sélectionne une piste AAC stéréo dans Son.','To start, select a stereo AAC track in Audio.'));return
 }
 packAudio(track?.id??null,false)
}
function packAudio(id,stereo,videoId=current.videoId){
 if(!mkvWorker||processing)return;
 attempted=true;processing=true;refreshTracks();
 trackNote(stereo?t('Préparation du son en local…','Preparing audio locally…'):t('Préparation du MP4 sans réencodage…','Preparing MP4 without re-encoding…'));
 mkvWorker.postMessage({id,stereo,videoId})
}
function swapMedia(blob,choice,packed,videoId=null){
 const pos=v.currentTime||0,play=!v.paused&&!v.error;
 sourceFile=blob;current={...current,key:uid(),type:packed?'mp4':'mkv',size:blob.size,audio:choice,videoId};
 const url=URL.createObjectURL(packed?blob:blob.slice(0,blob.size,'video/x-matroska'));
 if(src)URL.revokeObjectURL(src);
 src=url;resumeAt={pos,play};setVideo(src);hostStatus();refreshTracks();broadcast(state(true))
}
function restoreSource(){
 attempted=true;swapMedia(queue[index],'',false);
 trackNote(t('Lecture du fichier MKV original.','Playing the original MKV.'))
}
function onMediaReady(){
 if(!host)return;
 if(resumeAt){const {pos,play}=resumeAt;resumeAt=null;if(pos&&Number.isFinite(v.duration))v.currentTime=Math.min(pos,v.duration);if(play)start()}
 if(!v.videoWidth&&current?.mkv)tryCompatibility()
}
function showVtt(data){
 clearSubs();
 for(const item of Array.from(v.textTracks||[]))item.mode='disabled';
 subtitle=document.createElement('track');
 subtitle.kind='subtitles';subtitle.src=URL.createObjectURL(new Blob([data],{type:'text/vtt'}));subtitle.default=true;
 subtitle.onerror=()=>toast(t('Sous-titres illisibles.','Cannot read these subtitles.'));
 v.append(subtitle);subtitle.track.mode='showing'
}
function selectSubtitle(value){
 delivery=null;selectedSub=value;clearSubs();
 if(!value){for(const item of Array.from(v.textTracks||[]))item.mode='disabled';return}
 if(value==='file'){$('captions').click();return}
 if(!current.subs?.some(a=>String(a.id)===value)){selectedSub='';return}
 const id=Number(value);
 if(current.subs.find(s=>s.id===id)?.picture){startDisplay(id);return}
 if(host){const track=extras.find(s=>s.id===id)||catalog?.subs.find(s=>s.id===id);if(track?.vtt)showVtt(track.vtt)}
 else{
   delivery={id,data:'',key:current.key,request:uid()};
   send(upstream,{op:'caption',id,key:current.key,request:delivery.request})
 }
}
async function sendCaption(c,m){
 if(m.key!==current?.key||typeof m.request!=='string'||m.request.length!==32)return;
 const track=extras.find(t=>t.id===m.id)||catalog?.subs.find(t=>t.id===m.id);
 if(!track)return;
 if(track.picture&&(!Number.isSafeInteger(m.ms)||m.ms<0||m.ms>86400000||c.fetchingBitmap))return;
 c.captionRequest=m.request;
 let body=track.vtt;
 if(track.picture){
   c.fetchingBitmap=true;
   try{body=JSON.stringify(await getPicture(m.id,m.ms))}finally{c.fetchingBitmap=false}
 }
 if(typeof body!=='string')return;
 for(let i=0;i<body.length;i+=3000){
   while(c.open&&guests.has(c)&&c.captionRequest===m.request&&c.dataChannel?.bufferedAmount>524288)await new Promise(r=>setTimeout(r,20));
   if(!c.open||!guests.has(c)||c.captionRequest!==m.request||m.key!==current?.key)return;
   send(c,{op:'caption',key:m.key,request:m.request,i,part:body.slice(i,i+3000),last:i+3000>=body.length})
 }
}
function receiveCaption(m){
 if(!delivery||delivery.key!==current?.key||m.key!==delivery.key||delivery.request!==m.request||m.i!==delivery.data.length||typeof m.part!=='string'||m.i+m.part.length>3000000)return;
 delivery.data+=m.part;
 if(m.last){
   const result=delivery;delivery=null;
   if(result.image){try{applyPicture(JSON.parse(result.data))}catch{applyPicture(null)}}
   else showVtt(result.data)
 }
}
function bindTrackMenus(){
 bindImports();
 $('convert').onclick=()=>{if(current.type==='mp4')restoreSource();else{attempted=false;tryCompatibility()}};
 $('videoChoice').onchange=e=>{
   if(!host||!catalog||processing)return;
   const value=e.target.value;
   if(!value){if(current.type==='mp4')restoreSource();return}
   const selected=catalog.videos.find(track=>track.compatible&&String(track.id)===value);
   if(!selected){refreshTracks();return}
   const previous=current.audio||'';
   const audio=previous?catalog.audio.find(a=>a.id===Number(previous.replace('aac-',''))):
     catalog.audio.find(a=>a.compatible&&a.codec==='A_AAC')||catalog.audio.find(a=>a.compatible);
   if(catalog.audioTotal&&!audio){
     refreshTracks();
     if(!catalog.audio.length){
       trackNote(t('Aucune piste audio exploitable.','No usable audio track.'));return
     }
     const key=current.key,first=catalog.audio[0];
     promptBox(t('Préparer le son en AAC','Prepare stereo AAC'),t('Cette vidéo nécessite une conversion audio. Kinora chargera FFmpeg (environ 31 Mo) et convertira la première piste en stéréo sur ton appareil.','This video requires audio conversion. Kinora will load FFmpeg (about 31 MB) and convert the first audio track to stereo on your device.'),t('Préparer','Prepare'),()=>{if(current?.key===key)packAudio(first.id,true,selected.id)});
     return
   }
   packAudio(audio?.id??null,previous.startsWith('aac-'),selected.id)
 };
 $('audioChoice').onchange=e=>{
   const option=e.target.value;
   if(!option){if(current.type==='mp4')restoreSource();return}
   const stereo=option.startsWith('aac-'),id=Number(option.replace('aac-',''));
   if(stereo){
     refreshTracks();
     const key=current.key;
     promptBox(t('Préparer le son en AAC','Prepare stereo AAC'),t('Kinora charge FFmpeg (environ 31 Mo) puis convertit uniquement la piste audio sur ton appareil. Cela peut prendre plusieurs minutes et nécessiter de la mémoire. Le son change pour toute la séance.','Kinora loads FFmpeg (about 31 MB) and converts only this audio track on your device. It may take several minutes and use extra memory. Audio changes for everyone.'),t('Préparer','Prepare'),()=>{if(current.key===key)packAudio(id,true)})
   }else packAudio(id,false)
 };
 $('subChoice').onchange=e=>selectSubtitle(e.target.value);
 $('captions').oncancel=()=>{selectedSub='';refreshTracks()};
}
