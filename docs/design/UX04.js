// Standalone display study. Coordinates are in millimetres on a virtual page.
// Two measures per line simulates a future reading mode with known bar bounds.
'use strict';
const select=s=>document.querySelector(s);
const sheet=select('#paper'), dialog=select('dialog');
let angle=innerWidth>innerHeight?90:0, mode=0, page=0, half=0;
const box=()=>[[0,0,210,297],[15,9,180,279],[0,0,104,238]][mode];
const counter=()=> (page+1)+' / 3'+(mode===2?(half?' 後半':' 前半'):'');
function layout(){
 const [,,w,h]=box();
 const {clientWidth:x,clientHeight:y}=select('#stage');
 const size=Math.min((angle?y:x)/w,(angle?x:y)/h);
 sheet.style.width=w*size+'px';
 sheet.style.height=h*size+'px';
 sheet.style.transform='rotate('+angle+'deg)';
 select('#info').textContent=counter()+'　'+x+' × '+y+' px　五線高の目安 '+Math.round(size*7)+' px';
}
function render(){
 const split=mode===2,columns=split?2:4;
 const width=columns*42, left=split?10:21;
 const first=40*page+(split?half*20:0);
 const title=['風の小径','水面の光','夕映え'][page];
 const label=(x,y,s,t,anchor='start')=>'<text x="'+x+'" y="'+y+'" font-size="'+s+'" text-anchor="'+anchor+'">'+t+'</text>';
 let svg='<g font-family="serif" fill="#151815">';
 svg+=label(left,18,5.3,title)+label(left+width,18,3.6,'奏　｜　'+counter(),'end');
 const path=d=>'<path fill="none" stroke="#141815" stroke-width=".24" d="'+d+'"/>';
 for(let line=0;line<10;line++){
   const y=32+line*(split?21:25.5);
   const bar=first+line*columns;
   svg+=label(left,y-3,3,bar+1);
   for(let k=0;k<5;k++)svg+=path('M'+left+' '+(y+k*1.75)+'h'+width);
   for(let m=0;m<=columns;m++)svg+=path('M'+(left+m*42)+' '+y+'v7');
   // Bass clef and four quarter notes per measure.
   svg+='<g transform="translate('+left+' '+y+')"><path d="M1 7 C7 3 4 -2 1.9 1 Q1 3 .8 1.8 C1 -1 5 -.9 5 1.9 Q5 5 1 7"/><circle cx="1.7" cy="1.9" r=".91"/><circle cx="6.3" cy=".9" r=".38"/><circle cx="6.3" cy="2.7" r=".38"/></g>';
   for(let m=0;m<columns;m++){
     const tones=[0,2,4,5,3,1,2,4,6,3,1,0,1,3,4,2];
     for(let beat=0;beat<4;beat++){
       const n=tones[((bar+m)*4+beat+Math.floor((bar+m)/4)+page)%tones.length]+1;
       const x=left+m*42+(m===0?12+beat*8.6:6+beat*10);
       const cy=y+7-n*.875;
       svg+='<ellipse rx="1.23" ry=".83" transform="translate('+x+' '+cy+') rotate(-22)"/>';
       svg+=path('M'+(x+(n>=4?-1.1:1.1))+' '+cy+'v'+(n>=4?5.6:-5.6));
     }
   }
   if(line%3===0)svg+=label(left+10,y+12,3.9,['mf','p','f','mp'][line/3]);
 }
 const base=split?231:282,center=left+width/2;
 svg+=path('M'+(center-25)+' '+base+'h50m0 -1.5v3m-50 0v-3');
 svg+=label(center,base-2,2.9,'原寸 50 mm','middle')+'</g>';
 sheet.setAttribute('viewBox',box().join(' '));
 sheet.innerHTML=svg;
 sheet.setAttribute('aria-label',title+' '+counter()+'、第 '+(first+1)+' 小節から');
 layout();
}
function controls(){
 for(const [id,values,active] of [['#angle',[-90,0,90],angle],['#view',[0,1,2],mode]]){
   select(id).querySelectorAll('button').forEach((b,i)=>{
     b.setAttribute('aria-pressed',String(values[i]===active));
     b.onclick=()=>{
       if(id==='#angle')angle=values[i];
       else if(mode!==values[i]){mode=values[i];half=0}
       controls();render();
     };
   });
 }
}
function step(delta){
 const count=mode===2?2:1;
 const next=Math.max(0,Math.min(3*count-1,page*count+half+delta));
 page=Math.floor(next/count);half=next%count;render();
}
const zones=select('#zones').children;
zones[0].onclick=()=>step(-1);
zones[1].onclick=()=>dialog.showModal();
zones[2].onclick=()=>step(1);
select('#start').onclick=()=>{dialog.close();select('#start').textContent='試し読みに戻る'};
window.addEventListener('keydown',e=>{
 if(dialog.open||e.repeat)return;
 if(e.key==='ArrowRight'||e.key==='ArrowLeft')step(e.key==='ArrowRight'?1:-1);
 if(e.key==='Escape')dialog.showModal();
});
window.addEventListener('resize',layout);
controls();render();dialog.showModal();
