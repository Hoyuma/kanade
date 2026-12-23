'use strict';
// 画面案13　作曲モードの操作見本。編集はこの画面の中だけで、保存も送信もしない。
const $=id=>document.getElementById(id),P=PIECE,esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
const color={'弦':'--strings','木管':'--wood','金管':'--brass','撥弦・鍵盤':'--keys','打楽器':'--perc','自作の音':'--made'},hex=f=>getComputedStyle(document.documentElement).getPropertyValue(color[f]).trim();
const arts={sus:['ふつう','弓・息のまま'],leg:['レガート','音をつなぐ'],spic:['スピッカート','弾ませる刻み'],stac:['スタッカート','短く切る'],pizz:['ピチカート','指ではじく'],trem:['トレモロ','細かく震わせる'],mute:['弱音器','くぐもった音'],roll:['ロール','打楽器の連打'],vib:['ビブラート','歌うように揺らす']};
const usable={'弦':['sus','leg','spic','pizz','trem'],'木管':['sus','leg','stac'],'金管':['sus','leg','stac','mute'],'打楽器':['sus','roll'],'撥弦・鍵盤':['sus'],'自作の音':['sus']};
const strokes=['大太鼓','大太鼓ロール','合わせシンバル','シンバル cresc.','吊りシンバル','銅鑼','小太鼓','トム','トム（棒）','アンビル','トライアングル','ウィンドチャイム'];
const names=['ド','ド♯','レ','ミ♭','ミ','ファ','ファ♯','ソ','ソ♯','ラ','シ♭','シ'],pname=m=>names[m%12]+(Math.floor(m/12)-1),lv=v=>v>=95?'fff':v>=83?'ff':v>=68?'f':v>=53?'mf':v>=39?'mp':v>=25?'p':v>=13?'pp':'ppp';
const views=[['form','構成'],['score','スコア'],['roll','打ち込み'],['mix','ミキサー']];
const S={view:'form',part:P.parts[1].id,sel:null,bar:0,span:4,tool:'draw',step:.5,mute:new Set(),solo:new Set(),lock:new Set(['vnsolo']),beat:0,loop:false,sound:'new',lane:'dyn',score:'main',ver:6,undo:[],side:'ai',low:innerWidth<=860,sound3:true};
for(const p of P.parts){p.pan=p.seat[0];p.depth=p.seat[1];p.notes=p.notes.map(([at,dur,midi,art,mark])=>({at,dur,midi,art,mark}))}
const part=()=>P.parts.find(p=>p.id===S.part),beats=P.bars*4,timeAt=b=>{const i=Math.min(P.bars-1,Math.max(0,b/4|0));return P.times[i]+(P.times[i+1]-P.times[i])*(b/4-i)},beatAt=t=>{let i=P.times.findLastIndex(x=>x<=t);i=Math.min(P.bars-1,Math.max(0,i));return Math.min(beats,4*(i+(t-P.times[i])/(P.times[i+1]-P.times[i])))};
const heard=p=>S.solo.size?S.solo.has(p.id):!S.mute.has(p.id);
const versions=[['下書き','4小節の動機と全体の構成','Claude'],['オーケストレーション','24 パートに割り振り','Claude'],['独奏ヴァイオリンを手直し','第33〜38小節。ここは固定した','あなた'],['演奏の表情','強弱の曲線、レガートのつながり、息継ぎ','Claude'],['ホールとミックス','座席、残響、頂点の金管','Claude'],['聴き取りの直し','頂点の金管とティンパニを前へ','Claude'],['いま','','']];
const short=p=>({vnsolo:'独',vln1:'Vn1',vln2:'Vn2',vla:'Va',vc:'Vc',cb:'Cb',fl:'Fl',ob:'Ob',cl:'Cl',bn:'Fg',hn:'Hr',tp:'Tp',tb:'Tb',tu:'Tu',harp:'Hp',piano:'Pf',timp:'Tim',perc:'打',choir:'合唱',pad:'Pad',pulse:'低音',boom:'Sub',braam:'Brm',riser:'Ris'})[p.id];
let note;const toast=t=>{clearTimeout(note);$('toast').textContent=t;$('toast').classList.add('show');note=setTimeout(()=>$('toast').classList.remove('show'),2600)};
const canvas=(w,h,draw,cls='')=>{const c=document.createElement('canvas'),r=devicePixelRatio||1;c.width=w*r;c.height=h*r;c.style.width=w+'px';c.style.height=h+'px';c.className=cls;const g=c.getContext('2d');g.scale(r,r);draw(g,w,h);return c};
// ---- 音
const audio=new Audio();audio.preload='auto';let failed=false;
function source(k){const at=audio.currentTime,was=!audio.paused;S.sound=k;failed=false;audio.src=window.UX13_AUDIO?.[k]??'UX13-audio/'+{old:'dawn-old',new:'dawn',light:'dawn-light'}[k]+'.m4a';audio.onloadedmetadata=()=>{audio.currentTime=at;if(was)audio.play()};document.querySelectorAll('#ab button').forEach(b=>b.classList.toggle('on',b.dataset.a===k))}
audio.onerror=()=>{failed=true};let silent=null;
const playing=()=>silent!=null||!audio.paused;
function toggle(){
 if(playing()){audio.pause();silent=null}else if(failed){silent=performance.now()-timeAt(S.beat)*1000;toast('音のファイルがないので、画面だけ動かします')}
 else{audio.currentTime=timeAt(S.beat);audio.play().catch(()=>{failed=true;toggle()})}
 paint();
}
function seek(b){S.beat=Math.max(0,Math.min(beats-.01,b));if(!failed)audio.currentTime=timeAt(S.beat);if(silent!=null)silent=performance.now()-timeAt(S.beat)*1000;follow(true);clockText()}
const section=()=>P.sections.find(s=>S.beat/4+1<s.to+1&&S.beat/4+1>=s.from)??P.sections[0];
function clockText(){const t=timeAt(S.beat);$('time').textContent=(S.beat/4|0)+1+' 小節　'+(t/60|0)+':'+String(t%60|0).padStart(2,'0');$('seek').value=S.beat;$('go').textContent=playing()?'■':'▶';$('go').setAttribute('aria-label',playing()?'停止':'再生')}
function tick(){
 if(playing()){
   const t=silent!=null?(performance.now()-silent)/1000:audio.currentTime;let b=beatAt(t);
   if(S.loop&&S.range){const [a,z]=S.range;if(b>=z*4||b<a*4-.1){seek(a*4);b=a*4}}
   if(t>=P.times.at(-1)+3.9){audio.pause();silent=null;b=0}
   S.beat=b;clockText();follow();
 }
 requestAnimationFrame(tick);
}
function follow(force){
 if(S.view==='score'||S.view==='roll'){const at=Math.floor(S.beat/4/S.span)*S.span;if(at!==S.bar&&(playing()||force)){S.bar=at;draw();return}}
 const c=$('cur');if(!c)return;
 const x=S.view==='form'?form.x(S.beat):S.view==='score'?score.x(S.beat):roll.x(S.beat);c.style.left=x+'px';
}
// ---- 左の一覧
function partList(){
 let last='';$('parts').innerHTML=P.parts.map(p=>(p.fam!==last?'<div class="fam" style="--c:var('+color[last=p.fam]+')">'+p.fam+'</div>':'')+'<div class="part '+(p.id===S.part?'sel ':'')+(heard(p)?'':'off')+'" style="--c:var('+color[p.fam]+')"><button class="nm" data-p="'+p.id+'">'+p.name+'</button><button class="m '+(S.mute.has(p.id)?'act':'')+'" data-m="'+p.id+'" title="消音" aria-label="'+p.name+'を消音">消</button><button class="'+(S.solo.has(p.id)?'act':'')+'" data-s="'+p.id+'" title="このパートだけ聴く" aria-label="'+p.name+'だけ聴く">独</button><button class="l '+(S.lock.has(p.id)?'act':'')+'" data-l="'+p.id+'" title="固定。Claude は変えない" aria-label="'+p.name+'を固定">'+'固'+'</button></div>').join('')+'<div style="padding:10px 5px"><button data-add style="width:100%">＋ 楽器を足す</button></div>';
}
$('parts').onclick=e=>{const d=e.target.closest('button')?.dataset;if(!d)return;const flip=(s,k)=>s.has(k)?s.delete(k):s.add(k);
 if(d.p){S.part=d.p;S.sel=null;S.side=S.view==='mix'?'fx':S.view==='roll'?'note':S.side}else if(d.m)flip(S.mute,d.m);else if(d.s)flip(S.solo,d.s);else if(d.l){flip(S.lock,d.l);toast(S.lock.has(d.l)?'固定しました。Claude はこのパートを変えません':'固定を外しました')}else return fresh('add');draw()};
// ---- 構成
const form={x:b=>b};
function drawForm(v){
 const w=Math.max(330,v.clientWidth-28),lw=innerWidth<861?0:104,W=w-lw-2,bx=b=>lw+b/beats*W;form.x=b=>bx(b)+14;
 const wrap=document.createElement('div');wrap.className='form';
 const head=canvas(w,150,(g,w,h)=>{
   g.font='600 13px "Yu Gothic UI"';
   P.sections.forEach((s,i)=>{const a=bx((s.from-1)*4),z=bx(s.to*4);g.fillStyle=['#e4e8f3','#e3efe6','#f8ecd4','#f7dcd2','#e9e3f3'][i%5];g.beginPath();g.roundRect(a+1,2,z-a-2,40,7);g.fill();g.fillStyle='#1f1d1a';g.save();g.beginPath();g.rect(a,0,z-a-4,44);g.clip();g.fillText(s.name,a+8,19);g.fillStyle='#6c665c';g.font='11.5px "Yu Gothic UI"';g.fillText(s.from+'–'+s.to,a+8,35);g.font='600 13px "Yu Gothic UI"';g.restore()});
   const e=Array(P.bars).fill(0);for(const p of P.parts)if(heard(p))for(const n of p.notes)e[Math.min(P.bars-1,n.at/4|0)]+=n.dur*(p.dyn[n.at|0]/100)**1.6;const m=Math.max(...e);
   const pt=i=>[bx(i*4+2),h-12-(e[i]/m)*82];g.beginPath();g.moveTo(bx(0),h-10);for(let i=0;i<P.bars;i++){const [x,y]=pt(i);g.lineTo(x,y)}g.lineTo(bx(beats),h-10);g.closePath();g.fillStyle='#4a3cc022';g.fill();g.beginPath();for(let i=0;i<P.bars;i++){const [x,y]=pt(i);i?g.lineTo(x,y):g.moveTo(x,y)}g.strokeStyle='#4a3cc0';g.lineWidth=2;g.stroke();
   if(lw){g.fillStyle='#6c665c';g.font='12px "Yu Gothic UI"';g.fillText('盛り上がり',4,h-46)}
 });
 const rh=innerWidth<861?17:19,rows=canvas(w,P.parts.length*rh+18,(g,w,h)=>{
   P.parts.forEach((p,r)=>{const y=r*rh,c=hex(p.fam);g.globalAlpha=1;if(p.id===S.part){g.fillStyle='#ebe8fb';g.fillRect(0,y,w,rh)}
     if(lw){g.fillStyle=p.id===S.part?'#4a3cc0':'#1f1d1a';g.font='12px "Yu Gothic UI"';g.fillText(p.name.length>8?p.name.slice(0,8)+'…':p.name,4,y+14)}
     g.fillStyle=c;const lo=Math.min(...p.notes.map(n=>n.midi)),hi=Math.max(...p.notes.map(n=>n.midi),lo+1);
     for(const n of p.notes){g.globalAlpha=(heard(p)?1:.15)*(.25+.75*(p.dyn[n.at|0]??60)/100);const yy=y+rh-4-(n.midi-lo)/(hi-lo)*(rh-7);g.fillRect(bx(n.at),yy,Math.max(1.4,bx(n.dur)-bx(0)-.5),2.4)}
     g.globalAlpha=1;g.strokeStyle='#ece7dc';g.beginPath();g.moveTo(0,y+rh);g.lineTo(w,y+rh);g.stroke()});
   g.fillStyle='#6c665c';g.font='11px "Yu Gothic UI"';for(let b=0;b<P.bars;b+=4)g.fillText(b+1,bx(b*4)+2,h-5);
 });
 const map=document.createElement('div');map.className='map';map.append(head,rows);wrap.append(map);v.append(wrap);
 const cur=document.createElement('div');cur.id='cur';cur.style.cssText='position:absolute;top:12px;height:'+(150+P.parts.length*rh+18)+'px;width:2px;background:#c43d2b;pointer-events:none';v.append(cur);
 const tip=document.createElement('p');tip.className='dim';tip.style.margin='9px 2px';tip.textContent='区間の名前を押すとその区間を選びます。Claude に「ここだけ」と頼む範囲にもなります。2度押すとスコアが開きます。';wrap.append(tip);
 map.onclick=e=>{const r=map.getBoundingClientRect(),b=(e.clientX-r.left-lw)/W*beats,y=e.clientY-r.top;if(b<0)return;seek(b);if(y<44){const s=section();S.range=[s.from-1,s.to];toast(s.name+'（第'+s.from+'〜'+s.to+'小節）を選びました');sideDraw();tools()}else if(y>150){S.part=P.parts[Math.min(P.parts.length-1,(y-150)/rh|0)].id;draw()}};
 map.ondblclick=()=>go('score');
}
// ---- スコア。拍に合わせて音符を置く
const score={x:b=>b},flatKey=['b',10],letter=[0,0,1,2,2,3,3,4,4,5,6,6],acc={1:'#',6:'n#',8:'#'};
const G={g:'\uE050',f:'\uE062',c:'\uE05C',w:'\uE0A2',h:'\uE0A3',q:'\uE0A4','#':'\uE262',b:'\uE260',n:'\uE261',r4:'\uE4E3',r2:'\uE4E4',r1:'\uE4E5',r05:'\uE4E6',r025:'\uE4E7',r0125:'\uE4E8',f8u:'\uE240',f16u:'\uE242',f8d:'\uE241',f16d:'\uE243',perc:'\uE069',x:'\uE0A9'};
const clefOf=p=>p.id==='perc'?'perc':['cb','vc','bn','tb','tu','timp','pulse','boom','braam'].includes(p.id)?'f':p.id==='vla'?'c':'g';
const bottom={g:30,f:18,c:24,perc:30}; // 第1線の音（全音階の段数）
function groupsShown(){return S.score==='one'?[part()]:S.score==='main'?P.parts.filter(p=>['vln1','vln2','vla','vc','cb','hn','tp','tb'].includes(p.id)||p.id===S.part):P.parts.filter(p=>p.notes.some(n=>n.at<(S.bar+S.span)*4&&n.at+n.dur>S.bar*4))}
function drawScore(v){
 const list=groupsShown(),lw=innerWidth<861?44:104,w=Math.max(330,v.clientWidth-2),sp=S.score==='one'?11:innerWidth<861?6.6:7.4,rowH=sp*(S.score==='one'?17:11.5),W=w-lw-sp*(innerWidth<861?6:8.5)-14,x0=w-W-12,bx=b=>{const q=b-S.bar*4,k=Math.min(S.span-1,Math.max(0,q/4+1e-6|0)),bw=W/S.span;return x0+k*bw+sp*1.6+(q/4-k)*(bw-sp*1.9)};score.x=b=>bx(b)-2;
 const hits=[];score.hits=hits;
 const c=canvas(w,list.length*rowH+60,(g,w,h)=>{
   g.fillStyle='#fffefb';g.fillRect(0,0,w,h);const bar=b=>x0+(b-S.bar)/S.span*W;
   for(let b=0;b<S.span;b++){g.fillStyle='#8a8378';g.font='12px "Yu Gothic UI"';g.fillText(S.bar+b+1,bar(S.bar+b)+3,15);const s=P.sections.find(s=>s.from===S.bar+b+1);if(s){g.fillStyle='#4a3cc0';g.font='600 13px "Yu Gothic UI"';g.fillText(s.name,bar(S.bar+b)+26,15)}}
   list.forEach((p,r)=>{
     const top=40+r*rowH+rowH/2-sp*2,clef=clefOf(p),base=bottom[clef],Y=d=>top+sp*4-(d-base)*sp/2,sel=p.id===S.part;
     if(sel){g.fillStyle='#ebe8fb70';g.fillRect(0,40+r*rowH,w,rowH)}
     g.globalAlpha=heard(p)?1:.3;g.strokeStyle='#8b857b';g.lineWidth=.8;for(let i=0;i<5;i++){g.beginPath();g.moveTo(lw,top+i*sp);g.lineTo(w-12,top+i*sp);g.stroke()}
     for(let b=0;b<=S.span;b++){g.beginPath();g.moveTo(bar(S.bar+b),top);g.lineTo(bar(S.bar+b),top+sp*4);g.stroke()}
     g.fillStyle=sel?'#4a3cc0':'#1f1d1a';g.font=(sel?'700 ':'')+'12px "Yu Gothic UI"';g.fillText(innerWidth<861?short(p):p.name.slice(0,8),5,top+sp*2+4);
     const col=sel?'#30268a':'#242329';g.fillStyle=col;g.strokeStyle=col;g.font=sp*4+'px Bravura';const put=(ch,x,y)=>g.fillText(ch,x,y);
     put(G[clef],lw+4,clef==='g'?top+sp*3:clef==='f'?top+sp:top+sp*2);if(clef!=='perc')put(G.b,lw+4+sp*3.1,Y({g:34,f:20,c:27}[clef]));
     for(let b=S.bar;b<S.bar+S.span&&b<P.bars;b++){
       const here=p.notes.filter(n=>n.at>=b*4-1e-6&&n.at<b*4+4-1e-6),held=p.notes.some(n=>n.at<b*4&&n.at+n.dur>b*4+.01),at=[...new Set(here.map(n=>n.at))].sort((a,b)=>a-b);
       if(!here.length){if(!held)put(G.r1,bx(b*4+1.75),top+sp);else for(const n of p.notes.filter(n=>n.at<b*4&&n.at+n.dur>b*4+.01)){const d=dia(n.midi,p);put(G.w,bx(b*4),Y(d));tie(bx(b*4)-sp*2.4,bx(b*4)-2,Y(d)+sp*.7)}continue}
       const stems=[];let cursor=b*4;
       const rests=(from,to)=>{while(to-from>.12){const k=[4,2,1,.5,.25,.125].find(k=>k<=to-from+1e-3&&(Math.abs(from/k-Math.round(from/k))<1e-3))??.125;put(k===4?G.r1:k===2?G.r2:k===1?G.r4:k===.5?G.r05:k===.25?G.r025:G.r0125,bx(from+(k===4?1.75:0)),k===4?top+sp:top+sp*2);from+=k}};
       for(const a of at){
         if(a-cursor>.12&&!p.notes.some(n=>n.at<a-.1&&n.at+n.dur>=a-.05&&n.at+n.dur>cursor+.1))rests(cursor,a);
         const ns=here.filter(n=>n.at===a).sort((x,y)=>x.midi-y.midi),d=Math.min(ns[0].dur,b*4+4-a),x=bx(a),pos=ns.map(n=>dia(n.midi,p)),up=(pos[0]+pos.at(-1))/2<base+4,kind=d>=3.9?'w':d>=1.95?'h':'q',nw=sp*1.18;
         ns.forEach((n,i)=>{const y=Y(pos[i]),on=S.sel===n;if(on){g.fillStyle='#ffb52a66';g.beginPath();g.arc(x+nw/2,y,sp*1.3,0,7);g.fill()}g.fillStyle=on?'#c43d2b':col;
           for(let l=base-2;l>=pos[i];l-=2)ledger(x,Y(l));for(let l=base+10;l<=pos[i];l+=2)ledger(x,Y(l));
           put(p.id==='perc'&&[2,3,4,5].includes(n.midi-36)?G.x:G[kind],x,y);const k=acc[n.midi%12];if(k&&p.id!=='perc'){g.font=sp*3.6+'px Bravura';put(G[k.at(-1)],x-sp*1.15,y);g.font=sp*4+'px Bravura'}else if(n.midi%12===3&&p.id!=='perc')put(G.b,x-sp*1.05,y);
           if([3,1.5,.75,6].some(q=>Math.abs(d-q)<.01)){g.beginPath();g.arc(x+nw+sp*.45,y-(pos[i]%2===base%2?sp*.45:0),sp*.2,0,7);g.fill()}
           if(n.at+n.dur>b*4+4.05)tie(x+nw,bar(b+1)+sp*.6,y+sp*.7);hits.push({n,p,x:x+nw/2,y})});
         const hiY=Y(pos.at(-1)),loY=Y(pos[0]);if(kind!=='w')stems.push({a,d,x:up?x+nw-.6:x+.5,y:up?hiY:loY,far:up?loY:hiY,up});
         const mk=ns[0].mark,my=up?loY+sp*1.3:hiY-sp*1.3;g.fillStyle=col;if(mk.includes('s')||['spic','stac'].includes(ns[0].art)&&d<=1){g.beginPath();g.arc(x+nw/2,my,sp*.19,0,7);g.fill()}if(mk.includes('a')){g.lineWidth=1.1;g.beginPath();const ay=my+(up?sp:-sp)*.8;g.moveTo(x,ay-sp*.35);g.lineTo(x+nw,ay);g.lineTo(x,ay+sp*.35);g.stroke()}
         cursor=Math.max(cursor,a+d);
       }
       if(b*4+4-cursor>.12)rests(cursor,b*4+4);
       // 拍ごとの連桁
       const beams=new Map();for(const s of stems){if(s.d<.95){const k=Math.floor(s.a+1e-6);(beams.get(k)??beams.set(k,[]).get(k)).push(s)}else beams.set('s'+s.a,[s])}
       for(const set of beams.values()){
         const L=sp*3.3;g.lineWidth=1.1;
         if(set.length===1){const s=set[0],e=s.up?s.y-L:s.y+L;line(s.x,s.far,s.x,e);if(s.d<.95)put(s.d<.4?(s.up?G.f16u:G.f16d):(s.up?G.f8u:G.f8d),s.x,e);continue}
         const up=set.filter(s=>s.up).length*2>=set.length,xs=set.map(s=>s.x+(s.up===up?0:up?sp*1.08:-sp*1.08)),e=up?Math.min(...set.map(s=>Math.min(s.y,s.far)))-L*.85:Math.max(...set.map(s=>Math.max(s.y,s.far)))+L*.85;
         set.forEach((s,i)=>line(xs[i],up?Math.max(s.y,s.far):Math.min(s.y,s.far),xs[i],e));const beam=(a,z,k)=>g.fillRect(a-.5,e+(up?k:-k-.5)*sp*.75,z-a+1,sp*.45);beam(xs[0],xs.at(-1),0);
         set.forEach((s,i)=>{if(s.d<.35){const j=set[i+1]?.d<.35?i+1:i-1;if(j>i)beam(xs[i],xs[j],1);else if(!(set[i-1]?.d<.35))beam(xs[i]-sp,xs[i],1)}});
       }
     }
     // 強弱
     g.font='italic 700 '+sp*1.75+'px Georgia';g.fillStyle=col;let last='';for(let q=S.bar*4;q<Math.min(beats,(S.bar+S.span)*4);q++){const t=lv(p.dyn[q]);if(t!==last&&p.notes.some(n=>n.at<q+1&&n.at+n.dur>q)){const low=p.notes.filter(n=>n.at>=q&&n.at<q+1).map(n=>Y(dia(n.midi,p)));g.fillText(t,bx(q)-2,Math.max(top+sp*7.2,...low.map(y=>y+sp*2.6)));last=t}}
     g.globalAlpha=1;
     function ledger(x,y){g.lineWidth=.9;line(x-sp*.35,y,x+sp*1.5,y)}
   });
   function line(a,b,c,d){g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke()}
   function tie(a,z,y){g.lineWidth=1.1;g.beginPath();g.moveTo(a,y);g.quadraticCurveTo((a+z)/2,y+sp*.9,z,y);g.stroke()}
 },'sheet');
 v.append(c);const cur=document.createElement('div');cur.id='cur';cur.style.cssText='position:absolute;top:20px;height:'+(list.length*rowH+20)+'px;width:2px;background:#c43d2bb0;pointer-events:none';v.append(cur);
 c.onclick=e=>{const r=c.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=hits.map(t=>({t,d:Math.hypot(t.x-x,t.y-y)})).sort((a,b)=>a.d-b.d)[0];
   const row=list[Math.max(0,Math.min(list.length-1,(y-40)/rowH|0))];
   if(best?.d<24){S.sel=best.t.n;S.part=best.t.p.id;S.side='note';S.low=false}else{S.part=row.id;S.sel=null;if(x>x0)S.beat=S.bar*4+Math.max(0,(x-x0)/W)*S.span*4}draw()};
}
const dia=(m,p)=>p.id==='perc'?[30,30,40,40,40,34,35,36,37,39,41,42][m-36]??34:(Math.floor(m/12)-1)*7+letter[m%12];
// ---- 打ち込み
const roll={x:b=>b};
function drawRoll(v){
 const p=part(),perc=p.id==='perc',w=v.clientWidth,kw=innerWidth<861?46:perc?104:58,laneH=innerWidth<861?64:92,H=v.clientHeight,W=w-kw,span=S.span*4,here=p.notes.filter(n=>n.at<S.bar*4+span&&n.at+n.dur>S.bar*4),all=here.length?here:p.notes;
 let lo=perc?36:Math.max(p.range[0],Math.min(...all.map(n=>n.midi),p.range[0]+30)-5),hi=perc?47:Math.min(p.range[1],Math.max(...all.map(n=>n.midi),lo+14)+5);if(!Number.isFinite(lo)){lo=60;hi=79}
 const top=20,rh=Math.max(12,Math.min(26,(H-laneH-top)/(hi-lo+1))),gh=rh*(hi-lo+1),bx=b=>kw+(b-S.bar*4)/span*W,ny=m=>top+(hi-m)*rh,c0=hex(p.fam),lock=S.lock.has(p.id);roll.x=b=>bx(b);
 const box=document.createElement('div');box.style.cssText='height:100%;display:flex;flex-direction:column';const sc=document.createElement('div');sc.style.cssText='flex:1;min-height:0;overflow:auto;position:relative';box.append(sc);v.append(box);
 const c=canvas(w,top+gh,(g)=>{
   g.fillStyle='#fffefb';g.fillRect(0,0,w,top+gh);
   for(let m=lo;m<=hi;m++){const black=!perc&&[1,3,6,8,10].includes(m%12);g.fillStyle=black?'#f4f1ea':'#fffefb';g.fillRect(kw,ny(m),W,rh);g.strokeStyle='#eee9de';g.lineWidth=1;g.beginPath();g.moveTo(kw,ny(m)+rh);g.lineTo(w,ny(m)+rh);g.stroke();
     g.fillStyle=black?'#3a362f':'#fff';g.fillRect(0,ny(m),kw-2,rh-1);if(perc||rh>=14&&!black||m%12===0){g.fillStyle='#4b463d';g.font=Math.min(12,rh-3)+'px "Yu Gothic UI"';g.fillText(perc?strokes[m-36]:pname(m),perc?5:kw-34,ny(m)+rh-4)}}
   for(let q=0;q<=span;q+=S.step){g.strokeStyle=q%4===0?'#a9a294':q%1===0?'#ddd7ca':'#f0ece3';g.beginPath();g.moveTo(bx(S.bar*4+q),top);g.lineTo(bx(S.bar*4+q),top+gh);g.stroke();if(q%4===0&&q<span){g.fillStyle='#6c665c';g.font='12px "Yu Gothic UI"';g.fillText(S.bar+q/4+1,bx(S.bar*4+q)+4,14)}}
   // ほかのパートを薄く重ねる
   if(!perc)for(const o of P.parts)if(o!==p&&o.id!=='perc'&&heard(o)){g.globalAlpha=.1;g.fillStyle=hex(o.fam);for(const n of o.notes)if(n.at<S.bar*4+span&&n.at+n.dur>S.bar*4&&n.midi>=lo&&n.midi<=hi)g.fillRect(bx(n.at),ny(n.midi)+1,bx(n.at+n.dur)-bx(n.at)-1,rh-2)}
   g.globalAlpha=1;
   for(const n of here){const x=bx(n.at),nw=Math.max(4,bx(n.at+n.dur)-x-1.5),y=ny(n.midi)+1,h=rh-2;g.fillStyle=c0;g.globalAlpha=(lock?.45:1)*(.35+.65*(p.dyn[n.at|0]??60)/100);g.beginPath();g.roundRect(x,y,['spic','stac','pizz'].includes(n.art)?Math.min(nw,rh*.9):nw,h,3);g.fill();
     if(['spic','stac','pizz'].includes(n.art)){g.globalAlpha=.25;g.fillRect(x,y+h/2-1,nw,2)}
     if(n.art==='trem'||n.art==='roll'){g.globalAlpha=.8;g.strokeStyle='#fff';for(let k=x+4;k<x+nw-3;k+=6){g.beginPath();g.moveTo(k,y+h-3);g.lineTo(k+3,y+3);g.stroke()}}
     g.globalAlpha=1;if(n.art==='leg'){const nx=here.find(m=>Math.abs(m.at-n.at-n.dur)<.01);if(nx){g.strokeStyle=c0;g.lineWidth=1.6;g.beginPath();g.moveTo(x+nw-1,y+h/2);g.lineTo(bx(nx.at)+2,ny(nx.midi)+rh/2);g.stroke();g.lineWidth=1}}
     if(n===S.sel){g.strokeStyle='#c43d2b';g.lineWidth=2.4;g.strokeRect(x-1,y-1,nw+2,h+2);g.lineWidth=1}}
 },'sheet');c.style.touchAction='pan-y';sc.append(c);
 const cur=document.createElement('div');cur.id='cur';cur.style.cssText='position:absolute;top:'+top+'px;height:'+gh+'px;width:2px;background:#c43d2b;pointer-events:none';sc.append(cur);
 // 下の帯。強弱の曲線をなぞって描く
 const lane=canvas(w,laneH,(g)=>{g.fillStyle='#f7f4ed';g.fillRect(0,0,w,laneH);g.fillStyle='#6c665c';g.font='12px "Yu Gothic UI"';g.fillText('強弱',6,17);g.fillText('曲線',6,33);for(const [t,l] of [['ff',89],['mf',60],['p',32]]){const y=laneH-6-(laneH-14)*l/100;g.strokeStyle='#e2dccf';g.beginPath();g.moveTo(kw,y);g.lineTo(w,y);g.stroke();g.font='italic 12px Georgia';g.fillText(t,kw-17,y+4)}
   g.beginPath();g.moveTo(kw,laneH);for(let q=0;q<=span;q++){const i=Math.min(beats-1,S.bar*4+q);g.lineTo(bx(S.bar*4+q),laneH-6-(laneH-14)*p.dyn[i]/100)}g.lineTo(w,laneH);g.closePath();g.globalAlpha=.22;g.fillStyle=c0;g.fill();g.globalAlpha=1;g.strokeStyle=c0;g.lineWidth=2.2;g.stroke()});lane.style.cssText+=';flex:none;touch-action:none;cursor:crosshair;border-top:1px solid var(--line)';box.append(lane);
 lane.onpointerdown=e=>{if(lock)return toast('固定したパートです。左の「固」で外せます');keep();lane.setPointerCapture(e.pointerId);const put=e=>{const r=lane.getBoundingClientRect(),q=S.bar*4+Math.floor((e.clientX-r.left-kw)/W*span+.5);if(q>=0&&q<beats){p.dyn[q]=Math.round(Math.max(3,Math.min(100,(laneH-6-(e.clientY-r.top))/(laneH-14)*100)))}};put(e);lane.onpointermove=put;lane.onpointerup=lane.onpointercancel=()=>{lane.onpointermove=null;draw()}};
 const spot=e=>{const r=c.getBoundingClientRect();return [S.bar*4+(e.clientX-r.left-kw)/W*span,hi-Math.floor((e.clientY-r.top-top)/rh),e.clientX-r.left]};
 let drag;
 c.onpointerdown=e=>{const [b,m,x]=spot(e);if(x<kw||m<lo||m>hi)return;const n=here.findLast(n=>n.midi===m&&b>=n.at&&b<=Math.max(n.at+n.dur,n.at+.3));drag={n,b,m,x:e.clientX,y:e.clientY,edge:n&&bx(n.at+n.dur)-x<9,at:n?.at,dur:n?.dur,midi:n?.midi,moved:false};if(n){S.sel=n;S.side='note';c.setPointerCapture(e.pointerId)}};
 c.onpointermove=e=>{if(!drag?.n||lock)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;if(!drag.moved){keep();drag.moved=true}const [b,m]=spot(e),n=drag.n,sn=v=>Math.round(v/S.step)*S.step;if(drag.edge)n.dur=Math.max(S.step,sn(drag.dur+b-drag.b));else{n.at=Math.max(0,sn(drag.at+b-drag.b));n.midi=Math.max(p.range[0],Math.min(p.range[1],drag.midi+m-drag.m))}const y=sc.scrollTop,d=drag;clearTimeout(c.t);c.t=setTimeout(()=>{$('where').textContent=pname(n.midi)+'　'+n.dur+' 拍'},0);d.dirty=true};
 c.onpointerup=e=>{if(!drag)return;const d=drag;drag=null;if(d.n){if(S.tool==='erase'&&!d.moved){if(lock)return toast('固定したパートです');keep();p.notes.splice(p.notes.indexOf(d.n),1);S.sel=null}return draw()}
   if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>8)return;if(lock)return toast('固定したパートです。左の「固」で外せます');
   if(S.tool==='draw'){keep();const n={at:Math.floor(d.b/S.step)*S.step,dur:S.step,midi:d.m,art:S.pen??usable[p.fam][0],mark:''};p.notes.push(n);p.notes.sort((a,b)=>a.at-b.at);S.sel=n;S.side='note'}else S.sel=null;draw()};
}
const keep=()=>{S.undo.push(JSON.stringify([S.part,part().notes,part().dyn]));if(S.undo.length>60)S.undo.shift()};
function undo(){const u=S.undo.pop();if(!u)return;const [id,notes,dyn]=JSON.parse(u),p=P.parts.find(p=>p.id===id);p.notes=notes;p.dyn=dyn;S.part=id;S.sel=null;draw()}
// ---- ミキサー
function drawMix(v){
 const el=document.createElement('div');el.className='stage';v.append(el);const w=v.clientWidth-28,h=Math.min(360,Math.max(230,w*.42)),X=p=>w/2+p.pan*w*.43*(.72+.28*p.depth),Y=p=>h-34-p.depth*(h-78);
 el.innerHTML='<div class="row"><h2 class="grow">舞台の席</h2><small>丸を動かすと、左右・遠近・残響が一緒に変わります</small></div>';
 const c=canvas(w,h,g=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#e7dcc6');gr.addColorStop(1,'#f8f1e2');g.fillStyle=gr;g.beginPath();g.roundRect(0,0,w,h,14);g.fill();g.strokeStyle='#cdbf9f';for(let i=1;i<5;i++){g.beginPath();g.ellipse(w/2,h+30,w*.13*i+30,h*.24*i+20,0,Math.PI,0);g.stroke()}
   g.fillStyle='#7a6f58';g.font='12px "Yu Gothic UI"';g.textAlign='center';g.fillText('客席　聴く位置',w/2,h-8);
   for(const p of P.parts){const r=9+Math.max(0,8+p.gain)*.8,x=X(p),y=Y(p),s=p.id===S.part;g.globalAlpha=heard(p)?1:.25;g.fillStyle=hex(p.fam);g.beginPath();g.arc(x,y,r,0,7);g.fill();if(s){g.strokeStyle='#4a3cc0';g.lineWidth=3;g.stroke()}g.fillStyle='#fff';g.font='600 11px "Yu Gothic UI"';g.fillText(short(p),x,y+4);g.globalAlpha=1}});
 c.style.touchAction='none';c.style.cursor='grab';el.append(c);
 c.onpointerdown=e=>{const r=c.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,p=P.parts.map(p=>[Math.hypot(X(p)-x,Y(p)-y),p]).sort((a,b)=>a[0]-b[0])[0];if(p[0]>32)return;S.part=p[1].id;S.side='fx';const q=p[1];const move=e=>{q.depth=Math.max(0,Math.min(1,(h-34-(e.clientY-r.top))/(h-78)));q.pan=Math.max(-1,Math.min(1,(e.clientX-r.left-w/2)/(w*.43*(.72+.28*q.depth))))};const up=()=>{removeEventListener('pointermove',move);draw()};addEventListener('pointermove',move);addEventListener('pointerup',up,{once:true})};
 const s=document.createElement('div');s.className='strips';s.innerHTML=P.parts.map(p=>'<div class="strip '+(p.id===S.part?'sel':'')+'" style="--c:var('+color[p.fam]+')" data-p="'+p.id+'"><span title="'+p.name+'">'+p.name+'</span><input type="range" min="-24" max="12" step=".5" value="'+p.gain+'" aria-label="'+p.name+'の音量"><small>'+(p.gain>0?'+':'')+p.gain+' dB</small></div>').join('')+'<div class="strip" style="--c:#1f1d1a"><span><b>全体</b></span><input type="range" min="-24" max="12" value="0" aria-label="全体の音量"><small>−16 LUFS</small></div>';el.append(s);
 s.oninput=e=>{const d=e.target.closest('.strip'),p=P.parts.find(p=>p.id===d.dataset.p);d.querySelector('small').textContent=(e.target.value>0?'+':'')+e.target.value+' dB';if(p)p.gain=+e.target.value};s.onclick=e=>{const d=e.target.closest('.strip')?.dataset;if(d?.p&&d.p!==S.part){S.part=d.p;S.side='fx';const at=s.scrollLeft;draw();document.querySelector('.strips').scrollLeft=at}};
}
// ---- 右側
const slider=(name,val,min,max,unit,key)=>'<label class="sl">'+name+'<input type="range" min="'+min+'" max="'+max+'" step="'+((max-min)/100)+'" value="'+val+'" data-k="'+(key??'')+'"><output>'+Math.round(val*10)/10+unit+'</output></label>';
function sideDraw(){
 const p=part(),n=S.sel,el=$('side'),r=S.range?'第'+(S.range[0]+1)+'〜'+S.range[1]+'小節':'曲全体';el.classList.toggle('low',S.low&&innerWidth<=860);
 const tab='<button id="grab" aria-expanded="'+!S.low+'">'+(S.low?'▲ 開く':'▼ たたむ')+'</button><div class="seg"><button data-side="ai" class="grow '+(S.side==='ai'?'on':'')+'">Claude と</button><button data-side="note" class="grow '+(S.side==='note'?'on':'')+'">音</button><button data-side="fx" class="grow '+(S.side==='fx'?'on':'')+'">音色・効果</button></div>';
 if(S.side==='ai')el.innerHTML=tab+'<div class="ask"><textarea id="say" placeholder="例　頂点をもっと壮大に。ホルンを厚くして、最後は静かに終わって" aria-label="Claude への依頼"></textarea><div class="row"><small class="grow">範囲　<b>'+r+'</b></small><button class="prime" data-do="send">頼む</button></div></div><small>Claude Code・Codex の会話からも同じ曲を直せます。固定したパート '+S.lock.size+' 件は変えません。</small><h3>版</h3><div class="log">'+versions.map((v,i)=>i===6?'':'<button data-v="'+i+'" class="'+(i+1===S.ver?'on':'')+'"><b>'+(i+1)+'　'+v[0]+'</b><small style="display:block">'+v[2]+'　'+v[1]+'</small></button>').reverse().join('')+'</div>'+(S.ver<6?'<div class="row"><button class="prime" data-do="back">第'+S.ver+'版に戻す</button><button data-do="now">最新へ</button></div>':'')+'<h3>聴き取り</h3><small>音量 −16.0 LUFS　静かな所との差 17.3　長さ 2:01</small><div class="hint"><b>第13〜16小節　トロンボーン</b>が低弦に隠れています<br><button data-do="fix1">この場所を聴く</button></div><div class="hint" style="--c:#4a3cc0"><b>第22小節　フルート</b>が息継ぎなしで 16 秒続きます<br><button data-do="fix2">スコアで見る</button></div>';
 else if(S.side==='note')el.innerHTML=tab+(n?'<div><h2>'+p.name+'　'+(p.id==='perc'?strokes[n.midi-36]:pname(n.midi))+'</h2><small>第'+((n.at/4|0)+1)+'小節 '+(n.at%4+1).toFixed(2).replace(/\.?0+$/,'')+'拍目　長さ '+(+n.dur.toFixed(3))+' 拍</small></div>':'<div><h2>'+p.name+'</h2><small>音を選ぶと、その音だけ変えられます。選んでいない間は、次に置く音の奏法です。</small></div>')+'<h3>奏法</h3><div class="arts">'+usable[p.fam].map(a=>'<button data-art="'+a+'" class="'+((n?n.art:S.pen??usable[p.fam][0])===a?'on':'')+'">'+arts[a][0]+'<small>'+arts[a][1]+'</small></button>').join('')+'</div>'+(n?'<h3>記号</h3><div class="arts">'+[['a','アクセント','＞'],['s','短く','・'],['w','膨らませる','＜＞']].map(([k,t,g])=>'<button data-mark="'+k+'" class="'+(n.mark.includes(k)?'on':'')+'">'+t+'<small>'+g+'</small></button>').join('')+'</div><h3>この音の演奏</h3>'+slider('強さ',n.vel??p.dyn[n.at|0],3,100,'','vel')+slider('タイミング',n.push??0,-60,60,' ms','push')+slider('立ち上がり',n.atk??35,0,100,'','atk')+slider('前の音から',n.glide??(n.art==='leg'?30:0),0,100,'','glide')+slider('ビブラート',n.vib??50,0,100,'','vib')+'<div class="row"><button data-do="del" class="grow">音を消す</button><button data-do="copy" class="grow">次へ複製</button></div>':'');
 else el.innerHTML=tab+'<div><h2>'+p.name+'</h2><small>'+(p.fam==='自作の音'?'奏のエンジンが合成する音':'奏者の録音をもとに演奏（CC0）')+'</small></div><h3>演奏</h3>'+slider('人数',({cb:3,hn:4,tp:3,tb:3})[p.id]??1,1,8,' 人')+slider('人らしさ',50,0,100,'')+slider('歌い方',60,0,100,'')+'<h3>席と響き</h3>'+slider('左右',p.pan*100,-100,100,'','pan')+slider('奥行き',p.depth*100,0,100,'','depth')+slider('残響',p.wet*100,0,200,'%','wet')+'<h3>音作り</h3>'+slider('低域',0,-12,12,' dB')+slider('中域',0,-12,12,' dB')+slider('高域',p.id==='vln1'?2:0,-12,12,' dB')+slider('まとまり',0,0,100,'')+slider('ひずみ',0,0,100,'')+slider('こだま',0,0,100,'')+'<h3>時間で動かす</h3><div class="row"><button class="grow" data-do="auto">＋ 曲線を足す</button></div><small>音量・明るさ・残響・左右などを、強弱と同じ曲線で動かします。</small>';
}
$('side').onclick=e=>{const b=e.target.closest('button'),d=b?.dataset;if(!b)return;const p=part(),n=S.sel;
 if(b.id==='grab')S.low=!S.low;else if(d.side){S.side=d.side;S.low=false}
 else if(d.art||d.mark){if(S.lock.has(p.id))return toast('固定したパートです');if(n){keep();S.sel=null;const m=p.notes.find(x=>x.at===n.at&&x.midi===n.midi);S.sel=m;if(d.art)m.art=d.art;else m.mark=m.mark.includes(d.mark)?m.mark.replace(d.mark,''):m.mark+d.mark}else S.pen=d.art;return draw()}
 else if(d.v)S.ver=+d.v+1;
 else if(d.do==='now')S.ver=6;else if(d.do==='back'){toast('第'+S.ver+'版に戻しました。今の版も残っています（見本では中身は変わりません）');S.ver=6}
 else if(d.do==='send'){const t=$('say').value.trim();if(!t)return $('say').focus();toast('「'+t.slice(0,24)+'」を頼みました。できた版から順に、ここに並びます（見本です）')}
 else if(d.do==='del'||d.do==='copy'){if(S.lock.has(p.id))return toast('固定したパートです');keep();if(d.do==='del'){p.notes=p.notes.filter(x=>x!==n);S.sel=null}else{const c={...n,at:n.at+n.dur};if(c.at<beats){p.notes.push(c);S.sel=c}}return draw()}
 else if(d.do==='fix1'){S.part='tb';S.view='score';seek(48);S.bar=12;return draw()}else if(d.do==='fix2'){S.part='fl';S.view='score';seek(84);S.bar=20;return draw()}
 else if(d.do==='auto')return toast('打ち込み画面の下の帯に、選んだ項目の曲線を足します（見本では強弱だけ）');
 sideDraw()};
$('side').oninput=e=>{if(e.target.type!=='range')return;const o=e.target.nextElementSibling,k=e.target.dataset.k,v=+e.target.value,p=part();o.textContent=Math.round(v*10)/10+(o.textContent.match(/[^\d.\-]+$/)?.[0]??'');if(k==='pan'||k==='depth'||k==='wet'){p[k]=v/100}else if(k&&S.sel)S.sel[k]=v};$('side').onchange=e=>{if(['pan','depth'].includes(e.target.dataset.k)&&S.view==='mix')draw()};
// ---- 道具の列
function tools(){
 $('views').innerHTML=views.map(([k,t])=>'<button data-view="'+k+'" class="'+(S.view===k?'on':'')+'">'+t+'</button>').join('');$('tabs').innerHTML=views.map(([k,t],i)=>'<button data-view="'+k+'" class="'+(S.view===k?'on':'')+'"><span style="display:block;font-size:17px">'+['▤','𝄞','▦','⫶'][i]+'</span>'+t+'</button>').join('')+'<button data-new><span style="display:block;font-size:17px">＋</span>新しい曲</button>';
 const seg=(k,l)=>'<div class="seg" data-seg="'+k+'">'+l.map(([v,t])=>'<button data-val="'+v+'" class="'+(String(S[k])===String(v)?'on':'')+'">'+t+'</button>').join('')+'</div>';
 $('tools').innerHTML=S.view==='roll'?seg('tool',[['draw','✎ 置く'],['pick','選ぶ'],['erase','消す']])+seg('step',[[1,'4分'],[.5,'8分'],[.25,'16分'],[1/3,'3連']])+'<button data-do="undo"'+(S.undo.length?'':' disabled')+'>↶ 戻す</button><button data-do="rec">● 弾いて録る</button>'+seg('span',[[2,'2小節'],[4,'4小節'],[8,'8小節']]):S.view==='score'?seg('score',[['main','弦と金管'],['all','全パート'],['one','選んだ1つ']])+seg('span',[[2,'2小節'],[4,'4小節'],[8,'8小節']])+'<button data-do="prev" aria-label="前へ">‹</button><button data-do="next" aria-label="次へ">›</button><button data-do="undo"'+(S.undo.length?'':' disabled')+'>↶ 戻す</button>':S.view==='mix'?'<div class="seg"><button class="on">大ホール 2.5 秒</button><button data-do="hall">室内楽</button><button data-do="hall">映画スタジオ</button><button data-do="hall">響きなし</button></div><button data-do="export">書き出す</button>':'<span class="dim">範囲　'+(S.range?'第'+(S.range[0]+1)+'〜'+S.range[1]+'小節':'曲全体')+'</span>'+(S.range?'<button data-do="whole">曲全体に戻す</button>':'')+'<button data-do="section">＋ 区間を足す</button><button data-do="export">書き出す</button>';
}
$('sub').onclick=e=>{const b=e.target.closest('button'),d=b?.dataset;if(!b)return;if(d.view)return go(d.view);const s=b.closest('[data-seg]');if(s&&d.val){S[s.dataset.seg]=isNaN(d.val)?d.val:+d.val;if(s.dataset.seg==='span')S.bar=Math.floor(S.bar/S.span)*S.span;return draw()}
 if(d.do==='undo')undo();else if(d.do==='prev'||d.do==='next'){S.bar=Math.max(0,Math.min(P.bars-1,S.bar+(d.do==='next'?S.span:-S.span)));S.beat=S.bar*4;if(!failed)audio.currentTime=timeAt(S.beat);draw()}else if(d.do==='whole'){S.range=null;draw()}else if(d.do==='export')fresh('export');else if(d.do==='rec')fresh('rec');else if(d.do)toast('見本では省略しています')};
$('tabs').onclick=e=>{const d=e.target.closest('button')?.dataset;if(!d)return;if(d.view)go(d.view);else fresh('new')};
function go(v){S.view=v;S.side=v==='roll'?'note':v==='mix'?'fx':v==='form'?'ai':S.side;S.bar=Math.floor(S.beat/4/S.span)*S.span;draw()}
// ---- 小窓
function fresh(kind){
 const d=$('dlg'),close='<div class="row"><span class="grow"></span><button data-x>閉じる</button></div>';
 if(kind==='new')d.innerHTML='<div class="dlg"><h2>新しい曲</h2><div class="big" id="way"><button class="on"><b>まっさらから</b><small>小節と楽器だけ用意して、自分で打ち込む</small></button><button><b>Claude に作曲を頼む</b><small>雰囲気や長さを言葉で伝える。あとから全部直せる</small></button><button><b>鼻歌・演奏から</b><small>マイクや MIDI 鍵盤で弾いた旋律から始める</small></button><button><b>棚の曲を編曲する</b><small>楽譜をもとに、編成を変えて新しい曲にする</small></button></div><div id="brief" hidden class="ask"><textarea placeholder="例　映画のような壮大な曲。2分くらい。静かに始まって、後半で全員で盛り上がる" aria-label="作曲の依頼"></textarea></div><h3>編成</h3><div class="big" id="band">'+[['ピアノ独奏','1 パート'],['弦楽四重奏','4 パート'],['室内楽','木管五重奏・ピアノ三重奏など'],['オーケストラ','弦・木管・金管・打楽器'],['映画音楽','オーケストラ＋合唱・低音・効果音'],['自分で選ぶ','楽器を1つずつ']].map(([a,b],i)=>'<button class="'+(i===4?'on':'')+'"><b>'+a+'</b><small>'+b+'</small></button>').join('')+'</div><div class="fields"><label>曲名<input value="無題"></label><label>調<select><option>ニ短調</option><option>ハ長調</option><option>ヘ長調</option></select></label><label>拍子<select><option>4/4</option><option>3/4</option><option>6/8</option></select></label><label>テンポ<input type="number" value="84"></label><label>小節数<input type="number" value="32"></label></div><div class="row"><small class="grow">後からすべて変えられます</small><button data-x>やめる</button><button class="prime" data-make>作る</button></div></div>';
 else if(kind==='add')d.innerHTML='<div class="dlg"><h2>楽器を足す</h2><input placeholder="名前で探す　例　ホルン" aria-label="楽器を探す"><div class="big">'+[['弦','ヴァイオリン・ヴィオラ・チェロ・コントラバス。独奏と合奏'],['木管','ピッコロ〜ファゴット'],['金管','ホルン・トランペット・トロンボーン・チューバ'],['撥弦・鍵盤','ハープ・グランドピアノ'],['打楽器','ティンパニ・太鼓・シンバル・鉄琴・鐘'],['自作の音','合唱・パッド・ブラーム・サブブーム・ライザー']].map(([a,b])=>'<button style="border-left:5px solid var('+color[a]+')"><b>'+a+'</b><small>'+b+'</small></button>').join('')+'</div>'+close+'</div>';
 else if(kind==='rec')d.innerHTML='<div class="dlg"><h2>弾いて録る</h2><p>MIDI 鍵盤・PC のキーボード・画面の鍵盤で弾くと、音の強さも一緒に記録します。</p><div class="big"><button class="on"><b>拍に合わせる</b><small>16分音符にそろえる。そろえる強さは後から変えられる</small></button><button><b>そのまま残す</b><small>揺れも演奏として残す</small></button><button><b>1音ずつ</b><small>拍を止めて、音だけ順に入れる</small></button></div>'+close+'</div>';
 else if(kind==='phone')d.innerHTML='<div class="dlg"><h2>スマホ・タブレットに保存</h2><p>録音素材（PC に約 940 MB）は送りません。PC が仕上げた音と、試し弾き用の軽い音源だけを送ります。</p><div class="card"><label class="row"><input type="checkbox" checked disabled><span class="grow"><b>この曲の完成した音</b><small style="display:block">圏外でも PC と同じ音で聴ける</small></span><b>2.5 MB</b></label><label class="row"><input type="checkbox"><span class="grow"><b>楽器の仲間ごとの音</b><small style="display:block">6 つに分けて送る。スマホでも音量・消音を変えられる</small></span><b>約 9 MB</b></label><label class="row"><input type="checkbox" checked><span class="grow"><b>軽い音源（全曲で共通、最初の1回だけ）</b><small style="display:block">打ち込みの試し弾きと、直した所の仮の音</small></span><b>約 8 MB</b></label></div><small>スマホで直した所は仮の音で鳴り、PC につながると仕上げの音に置き換わります。</small>'+close+'</div>';
 else d.innerHTML='<div class="dlg"><h2>書き出す</h2><div class="big">'+[['音','WAV（24bit）・FLAC・M4A'],['パートごとの音','ほかの DAW でミックスする用'],['MIDI','全パート。強弱の曲線と奏法の切替つき'],['MusicXML','MuseScore で浄書・パート譜へ'],['譜面を棚へ','練習・書き込みで使う']].map(([a,b])=>'<button><b>'+a+'</b><small>'+b+'</small></button>').join('')+'</div>'+close+'</div>';
 d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))return d.close();const b=e.target.closest('.big button');if(b){b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));if(b.parentNode.id==='way')$('brief').hidden=!b.textContent.includes('Claude')}if(e.target.closest('[data-make]')){d.close();toast('空の曲ができ、打ち込みの画面が開きます（見本では今の曲のまま）');go('roll')}};d.showModal();
}
$('newer').onclick=()=>fresh('new');$('phone').onclick=()=>fresh('phone');$('go').onclick=toggle;$('seek').oninput=e=>seek(+e.target.value);
$('loop').onclick=()=>{S.loop=!S.loop;if(S.loop){const s=section();S.range=[s.from-1,s.to];toast(s.name+'を繰り返します')}$('loop').classList.toggle('on',S.loop);sideDraw();tools()};
$('ab').onclick=e=>{const k=e.target.dataset.a;if(k)source(k)};
$('modes').onclick=e=>{if(e.target.tagName==='BUTTON'&&!e.target.classList.contains('on'))toast('「'+e.target.textContent+'」は今の画面のまま変わりません')};
addEventListener('keydown',e=>{if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||$('dlg').open)return;if(e.code==='Space'){e.preventDefault();toggle()}else if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();undo()}else if(S.sel&&/^(Arrow|Delete|Backspace)/.test(e.key)){e.preventDefault();const p=part(),n=S.sel;if(S.lock.has(p.id))return toast('固定したパートです');keep();if(e.key==='ArrowUp')n.midi=Math.min(p.range[1],n.midi+(e.ctrlKey?12:1));else if(e.key==='ArrowDown')n.midi=Math.max(p.range[0],n.midi-(e.ctrlKey?12:1));else if(e.key==='ArrowLeft')n.at=Math.max(0,n.at-S.step);else if(e.key==='ArrowRight')n.at+=S.step;else{p.notes.splice(p.notes.indexOf(n),1);S.sel=null}draw()}});
function paint(){clockText()}
function draw(){
 document.body.dataset.view=S.view;partList();tools();sideDraw();const v=$('view');v.textContent='';v.style.overflow=S.view==='roll'?'hidden':'auto';({form:drawForm,score:drawScore,roll:drawRoll,mix:drawMix})[S.view](v);$('title').textContent=P.title;$('where').textContent='作曲　第6版　Claude とあなた　ニ短調 4/4';clockText();follow();
}
$('seek').max=beats;let wide=innerWidth;addEventListener('resize',()=>{clearTimeout(tick.t);tick.t=setTimeout(()=>{if((wide<=860)!==(innerWidth<=860))S.low=innerWidth<=860;wide=innerWidth;draw()},90)});
if(innerWidth<=860){S.span=2}
source('new');draw();document.fonts.load('30px Bravura').then(draw);tick();
