// The horizon and eclipse follow the available space above the room controls.
(()=>{
const canvas=document.querySelector('#night'), ctx=canvas.getContext('2d'), pi=Math.PI;
function draw(){
 if(document.body.classList.contains('watching'))return;
 const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio,2250/w);
 canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.scale(d,d);
 let seed=822;
 const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
 const gradient=(g,stops)=>{stops.forEach(([x,c])=>g.addColorStop(x,c));return g};
 const sky=gradient(ctx.createLinearGradient(0,0,0,h),[[0,'#070710'],[.26,'#111126'],[.5,'#292342'],[.68,'#756796'],[.728,'#b29bc8'],[.733,'#4f456e'],[.92,'#10101d'],[1,'#09090e']]);
 ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
 const cx=w/2,top=document.querySelector('h1').getBoundingClientRect().top+scrollY;
 const r=Math.max(38,Math.min(h*.081,w*.135,(top-95)/2.8)),cy=top-r-42;
 function glow(x,y,a,b,ramp){
 ctx.save();ctx.translate(x,y);ctx.scale(a,b);ctx.fillStyle=gradient(ctx.createRadialGradient(0,0,0,0,0,1),ramp);ctx.fillRect(-1,-1,2,2);ctx.restore()}
 glow(cx,cy,6*r,5*r,[[0,'#9b68fd77'],[.55,'#9865ed19'],[1,'#6041f000']]);
 for(let i=0;i<w*h/540;i++){
 const x=rnd()*w,y=rnd()*h*.69,s=.2+Math.pow(rnd(),5)*1.1;
 ctx.fillStyle='rgba(235,227,255,'+(.16+rnd()*.68)+')';ctx.beginPath();ctx.arc(x,y,s,0,2*pi);ctx.fill();
 if(s>1.21)glow(x,y,6,6,[[0,'#ccacff99'],[1,'#ac8bff00']]);
 }
 for(let i=0;i<95;i++){let x=rnd()*w,y=h*(.39+rnd()*.32);glow(x,y,60+rnd()*325,2+rnd()*20,[[0,'#e3d6ff0e'],[1,'#b199ff00']])}
 glow(cx,cy,r*2.5,r*2.5,[[0,'#d6caff'],[.39,'#dac5ff'],[.43,'#ae76ffbb'],[.55,'#955aff45'],[1,'#9965ff00']]);
 ctx.beginPath();ctx.arc(cx,cy,r,0,pi*2);
 ctx.fillStyle=gradient(ctx.createRadialGradient(cx+r*.19,cy-r*.28,0,cx,cy,r),[[0,'#0b0b18'],[.8,'#121024'],[.95,'#191330'],[1,'#352654']]);ctx.fill();
 ctx.strokeStyle=gradient(ctx.createLinearGradient(cx-r,cy+r,cx+r,cy-r),[[0,'#fff'],[.27,'#eedfff'],[.62,'#c2a1ff'],[1,'#a174ff33']]);ctx.lineWidth=1.8;ctx.stroke();
 const fx=cx-r*.64,fy=cy+r*.765;
 for(const [a,b] of [[r*.54,r*.48],[r*.78,2],[3,r*.43]])glow(fx,fy,a,b,[[0,'#fff'],[.1,'#fff6ffbf'],[1,'#eecfff00']]);
 const line=h*.73;
 for(let i=0;i<2700;i++){
 let x=rnd()*w,y=rnd()*(h-line);ctx.fillStyle='rgba(205,183,255,'+rnd()*.12+')';ctx.fillRect(x,line+y,rnd()*(11+y*.34),.3+rnd()*.7)
 }
 for(let layer=0;layer<6;layer++){
 const colors=['#62567e','#4b4168','#302b4d','#1c1b32','#101023','#090911'];
 const n=Math.ceil(w/2),k=layer,heights=new Float32Array(n+1);
 for(let f=1;f<190;f*=2){
 let a=rnd(),b=rnd();for(let i=0;i<=n;i++){
 if(i&&Math.floor(i/n*f)!==Math.floor((i-1)/n*f)){a=b;b=rnd()}
 const u=(i/n*f)%1;heights[i]+=(a*(1-u)+b*u-.5)/Math.pow(f,.8)
 }}
 ctx.beginPath();const floor=line+k*k*h*.0064;
 ctx.moveTo(0,floor);
 for(let i=0;i<=n;i++){
 const x=i/n,edge=Math.pow(Math.abs(x-.5)*2,1.25),v=heights[i],mount=(.36-.033*k+v*.34+.037*Math.cos(24*x+k))*edge;
 const y=Math.min(floor,floor-h*mount-h*(.092-k*.035)+rnd()*1.5);
 ctx.lineTo(x*w,y);
 if(k>=3&&rnd()<.65&&y<floor-4){
 let a=(1+rnd()**2*edge*5)*(k-2)**1.75;
 ctx.lineTo(x*w-1,y-a*.4);ctx.lineTo(x*w,y-a);ctx.lineTo(x*w+1.5,y-a*.3);ctx.lineTo(x*w+1,y);
 }}
 ctx.lineTo(w,floor);ctx.closePath();ctx.fillStyle=colors[k];ctx.fill();
 if(k<4)glow(cx,floor,w*.76,h*.096,[[0,'#d6baff47'],[1,'#9a87ff00']]);
 }
 ctx.fillStyle=gradient(ctx.createLinearGradient(0,h*.72,0,h),[[0,'#09090e00'],[.7,'#09090eac'],[1,'#09090e']]);ctx.fillRect(0,h*.72,w,h*.28);
}
let timer;new ResizeObserver(()=>{clearTimeout(timer);timer=setTimeout(draw,60)}).observe(document.body);draw()
})();