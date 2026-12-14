'use strict';
// Matroska analysis runs on the host only. The audience receives the selected
// audio inside the same MP4, and requests individual text tracks on demand.
let mkvWorker=null,catalog=null,sourceFile=null,processing=false,attempted=false,scanning=false;
let selectedSub='',delivery=null,resumeAt=null;
function stopAnalysis(){
 mkvWorker?.terminate();mkvWorker=null;processing=false;scanning=false;
}
function trackTitle(item,i){
 const codes={fra:'FR',fre:'FR',eng:'EN',jpn:'JA',deu:'DE',ger:'DE',ita:'IT',spa:'ES',ara:'AR',kor:'KO',zho:'ZH',chi:'ZH',und:''};
 const lang=codes[item.lang]??String(item.lang||'').toUpperCase();
 return [lang,item.name||t('Piste ','Track ')+(i+1),String(item.codec||'').replace(/^A_|^S_TEXT\//,'')].filter(Boolean).join(' · ')
}
function option(select,value,name,disabled=false){
 const item=document.createElement('option');item.value=value;item.textContent=name;item.disabled=disabled;select.append(item)
}
function refreshTracks(){
 const enabled=!!current?.mkv;
 $('tracks').hidden=!enabled;
 if(!enabled)return;
 const audio=$('audioChoice'),captions=$('subChoice');
 $('audioLabel').hidden=!host;
 $('convert').hidden=!host||!catalog?.canPack;
 $('convert').disabled=processing;
 $('convert').textContent=current.type==='mp4'?t('Revenir au MKV','Restore MKV'):t('Mode MP4','MP4 mode');
 audio.replaceChildren();captions.replaceChildren();
 option(captions,'',t('Désactivés','Off'));
 const subs=current.subs||[];
 subs.forEach((s,i)=>option(captions,String(s.id),trackTitle(s,i)));
 option(captions,'file',t('Importer un SRT ou VTT…','Load SRT or VTT…'));
 captions.value=selectedSub;
 if(!host)return;
 option(audio,'',t('Son d’origine','Original audio'));
 const choices=catalog?.audio||[];
 choices.forEach((a,i)=>{
   option(audio,String(a.id),trackTitle(a,i),!a.compatible);
   option(audio,'aac-'+a.id,trackTitle(a,i)+t(' → AAC stéréo',' → Stereo AAC'))
 });
 audio.disabled=processing||!catalog?.canPack||!choices.length;
 audio.value=current.audio||''
}
function trackNote(msg){$('trackNote').textContent=msg}
function analyzeFile(file){
 stopAnalysis();catalog=null;attempted=false;resumeAt=null;selectedSub='';delivery=null;
 sourceFile=file;trackNote('');
 if(current.type!=='mkv'){refreshTracks();return}
 current.mkv=true;current.subs=[];refreshTracks();
 if(typeof Worker==='undefined')return;
 scanning=true;
 const error=()=>{stopAnalysis();trackNote(t('Analyse MKV indisponible. Essaie un MP4 H.264/AAC.','MKV scan unavailable. Try MP4 H.264/AAC.'));refreshTracks()};
 try{
   const worker=mkvWorker=new Worker('./matroska.js?v=1');
   worker.onerror=()=>{if(mkvWorker===worker)error()};
   worker.onmessage=({data:m})=>{
     if(worker!==mkvWorker)return;
     if(m.percent!==undefined){trackNote(t('Analyse des pistes… ','Reading tracks… ')+m.percent+' %');return}
     if(m.converting!==undefined){trackNote(t('Préparation du son AAC… ','Preparing AAC audio… ')+m.converting+' %');return}
     if(m.error){
       if(!catalog){error();return}
       processing=false;refreshTracks();
       if(v.error)status(t('Lecture indisponible avec cette piste.','Cannot play this track.'));
       trackNote(m.error==='aac'?t('Conversion audio impossible. Essaie une autre piste ou un MP4 avec du son AAC.','Audio conversion failed. Try another track or an MP4 with AAC audio.'):t('Cette piste ne peut pas être préparée. Essaie le son AAC stéréo.','Cannot prepare this track. Try stereo AAC.'));return
     }
     if(m.catalog){
       scanning=false;catalog=m.catalog;
       current.subs=catalog.subs.map(({id,lang,name,codec})=>({id,lang,name,codec}));
       refreshTracks();broadcast({op:'tracks',key:current.key,subs:current.subs});
       const notes=[];
       if(!catalog.canPack)notes.push(t('Mode MP4 indisponible pour cette vidéo.','MP4 mode unavailable for this video.'));
       if(catalog.unsupportedSubs)notes.push(t('Certaines pistes ne sont pas en texte. Importe un SRT ou VTT pour les remplacer.','Some captions are not text. Load an SRT or VTT instead.'));
       if(catalog.audioTotal&&!catalog.audio.some(a=>a.compatible))notes.push(t('Choisis une piste AAC stéréo dans le menu Son.','Select a stereo AAC option under Audio.'));
       if(!notes.length)notes.push(t('Le son choisi par l’hôte s’applique à la séance.','Audio selection applies to the whole room.'));
       trackNote(notes.join(' '));
       if(v.error||v.readyState>=1&&!v.videoWidth||(!v.readyState&&!v.canPlayType('video/x-matroska')))tryCompatibility();
       return
     }
     if(m.result){
       processing=false;
       const chosen=catalog.audio.find(a=>a.id===m.id);
       swapMedia(m.result,chosen?(m.stereo?'aac-':'')+chosen.id:'',true);
       trackNote(t('Mode MP4 · Image d’origine.','MP4 mode · Original video.')+(chosen?' '+trackTitle(chosen,catalog.audio.indexOf(chosen))+(m.stereo?' → AAC':''):''))
     }
   };
   worker.postMessage({file})
 }catch{error()}
}
function tryCompatibility(){
 if(!host||!current?.mkv||current.type!=='mkv'||processing||attempted||!catalog?.canPack)return;
 attempted=true;
 const track=catalog.audio.find(a=>a.compatible);
 if(catalog.audioTotal&&!track){
   if(v.error)status(t('Choisis une piste audio ci-dessous.','Choose an audio track below.'));
   trackNote(t('Pour démarrer, sélectionne une piste AAC stéréo dans Son.','To start, select a stereo AAC track in Audio.'));return
 }
 packAudio(track?.id??null,false)
}
function packAudio(id,stereo){
 if(!mkvWorker||processing)return;
 attempted=true;processing=true;refreshTracks();
 trackNote(stereo?t('Préparation du son en local…','Preparing audio locally…'):t('Préparation du MP4 sans réencodage…','Preparing MP4 without re-encoding…'));
 mkvWorker.postMessage({id,stereo})
}
function swapMedia(blob,choice,packed){
 const pos=v.currentTime||0,play=!v.paused&&!v.error;
 sourceFile=blob;current={...current,key:uid(),type:packed?'mp4':'mkv',size:blob.size,audio:choice};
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
 if(host){const track=catalog?.subs.find(s=>s.id===id);if(track)showVtt(track.vtt)}
 else{
   delivery={id,data:'',key:current.key,request:uid()};
   send(upstream,{op:'caption',id,key:current.key,request:delivery.request})
 }
}
async function sendCaption(c,m){
 if(m.key!==current?.key||typeof m.request!=='string'||m.request.length!==32)return;
 const track=catalog?.subs.find(t=>t.id===m.id);
 if(!track)return;
 c.captionRequest=m.request;
 for(let i=0;i<track.vtt.length;i+=3000){
   while(c.open&&guests.has(c)&&c.captionRequest===m.request&&c.dataChannel?.bufferedAmount>524288)await new Promise(r=>setTimeout(r,20));
   if(!c.open||!guests.has(c)||c.captionRequest!==m.request||m.key!==current?.key)return;
   send(c,{op:'caption',key:m.key,request:m.request,i,part:track.vtt.slice(i,i+3000),last:i+3000>=track.vtt.length})
 }
}
function receiveCaption(m){
 if(!delivery||delivery.key!==current?.key||m.key!==delivery.key||delivery.request!==m.request||m.i!==delivery.data.length||typeof m.part!=='string'||m.i+m.part.length>3000000)return;
 delivery.data+=m.part;
 if(m.last){showVtt(delivery.data);delivery=null}
}
function bindTrackMenus(){
 $('convert').onclick=()=>{if(current.type==='mp4')restoreSource();else{attempted=false;tryCompatibility()}};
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
