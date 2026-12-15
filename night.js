'use strict';
// Minuit — dessin fixe de la vague au chargement et au redimensionnement.
(() => {
function drawArt(){
 const canvas=$('scene'), W=canvas.parentElement.clientWidth,H=document.querySelector('.back').offsetHeight;
 const mobile=W<=720,ratio=Math.min(2,devicePixelRatio || 1,2400/W,2300/H)
 if(document.body.classList.contains('watching'))return
 canvas.width=W*ratio;canvas.height=H*ratio;
 const g=canvas.getContext('2d',{willReadFrequently:true});if(!g)return;g.scale(ratio,ratio)
 let seed=19208
 const rnd=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
 function paper(amount){
 const im=g.getImageData(0,0,canvas.width,canvas.height),p=im.data
 for(let i=0;i<p.length;i+=4){
  let n=(rnd()+rnd()-1)*amount;
  n*=Math.min(1,.24+p[i]*.01)
  p[i]+=n;p[i+1]+=n;p[i+2]+=n
 }
 g.putImageData(im,0,0)
 }
 g.fillStyle='#0c0b12';g.fillRect(0,0,W,H)
 g.save();if(mobile){let base=document.querySelector(".format").getBoundingClientRect().bottom+scrollY+9;g.translate(0,base-(H-base)*.57);g.scale(W/1440,(H-base)*1.5/900)}else g.scale(W/1440,H/900)
 function wave(t){
 g.beginPath();g.moveTo(-50,308+350*t)
 g.bezierCurveTo(262,294+540*t,308+236*t,936-67*t,756,770-121*t)
 g.bezierCurveTo(1112,624-184*t,1170+84*t,346+645*t,1490,286+364*t)
 }
 g.globalCompositeOperation='lighter'
 for(let i=0;i<8;i++){wave(i/8);g.strokeStyle='rgba(56,40,122,.16)';g.lineWidth=64;g.filter='blur(46px)';g.stroke()}
 g.filter='none'
 for(let i=0;i<330;i++){
 const t=i/329;wave(t)
 g.strokeStyle='rgba('+(139+90*t)+','+(116+70*t)+',255,'+(.018+.13*rnd()+.65*Math.pow(Math.sin(6.28*t),22))+')'
 g.lineWidth=.49+rnd()*.52;g.stroke()
 }
 g.restore();paper(20)
}

let later;window.addEventListener('resize',()=>{clearTimeout(later);later=setTimeout(drawArt,100)})
 // Keep native focus, keyboard activation and the existing host permissions.
 $('brand').onclick=()=>active?$('leave').click():window.scrollTo(0,0);
 $('choose').querySelector('i').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M2 7V5.5a2 2 0 0 1 2-2h4.2l3.2 3H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Z"/><path d="M10 10.4v6.2l5-3.1z"/></svg>';
 function refresh(){
   const note=document.querySelector('.format [data-en]');
   note.textContent=t('ou dépose un fichier ici',note.dataset.en);
   label('leave',t('Quitter','Leave'));
   label('progress',t('Position','Position'));
   label('volume','Volume');
   label('brand',t('Kinora · Accueil','Kinora · Home'));
   if (!active) drawArt();
 }
 $('lang').addEventListener('click',refresh);
 new MutationObserver(()=>{
   if(active){
     $('scene').width=1;
     scrollTo(0,0);
   }
 }).observe($('room'),{attributes:true,attributeFilter:['hidden']});
 if(localFile)document.body.classList.add('local');
 refresh();
})();
