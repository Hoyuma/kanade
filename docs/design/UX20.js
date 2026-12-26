// 画面案20　音楽プレイヤー。時間だけが進み、音は鳴らない。保存も通信もしない。
'use strict';
const $=(s,r=document)=>r.querySelector(s),esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),body=$('#body'),shade=$('#shade'),lock=$('#lock');
const I=(p,t='')=>'<svg class="i" viewBox="0 0 24 24" aria-hidden="true"'+t+'><path d="'+p+'"/></svg>',ic={play:I('M7 4.5v15l12.5-7.5z'),pause:I('M6 4.5h4v15H6zM14 4.5h4v15h-4z'),next:I('M5 5v14l10-7zM16.5 5H19v14h-2.5z'),prev:I('M19 5v14L9 12zM5 5h2.500v14H5z'),
 shuffle:I('M16 3l5 4-5 4V8.200h-2.300L8 17H3v-2.200h3.800L12.500 6H16zM3 7h5l1.700 2.500-1.300 2L6.800 9.200H3zM16 13l5 4-5 4v-2.800h-3.500l-1.800-2.700 1.300-2 1.700 2.500H16z'),repeat:I('M7 6h9V3l5 4.200-5 4.200V8.400H7a2 2 0 0 0-2 2V12H2.600v-1.600A4.400 4.400 0 0 1 7 6zM17 18H8v3l-5-4.200 5-4.200v3h9a2 2 0 0 0 2-2V12h2.400v1.600A4.400 4.400 0 0 1 17 18z'),
 mark:I('M6 3h12v18l-6-4.500L6 21z'),gear:I('M4 6h9v2.200H4zM17 6h3v2.200h-3zM13.500 4h2.600v6.200h-2.600zM4 15.800h3v2.200H4zM11 15.800h9v2.200h-9zM7.500 13.800h2.600V20H7.500z'),loop:I('M4 4h2.400v16H4zM17.600 4H20v16h-2.400zM8 8.500h6V6l3 3.500-3 3.500v-2.500H8zM16 15.500h-6V18l-3-3.500L10 11v2.500h6z'),part:I('M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4.500 20c0-4 3.300-7 7.500-7s7.500 3 7.500 7z'),list:I('M4 5h16v2.300H4zM4 10.800h16v2.300H4zM4 16.600h10v2.300H4z'),x:I('M6.300 4.800L12 10.500l5.700-5.700 1.500 1.500-5.700 5.700 5.700 5.700-1.500 1.500-5.700-5.700-5.700 5.700-1.500-1.500 5.700-5.700-5.700-5.700z'),up:I('M12 6l7 8h-4.500v5h-5v-5H5z')};
const songs=DATA.map((d,i)=>{const beats=+d.meter[0],bars=48+(i*37)%90,bar=60/d.tempo*beats;return {...d,id:'s'+i,i,bars,bar,len:bars*bar,changed:(i*7)%18,kind:[4,8,14].includes(i)?'score':'compose',quiet:[2,13].includes(i),drill:[1,12,7,21,30][i%5]}});
// 奏が曲のデータから読める所。強弱（帯の高さ）、自分のパートの出番、練習で覚えた範囲
const mineOf={管弦楽:'ホルン',吹奏楽:'ホルン',室内楽:'チェロ',弦楽四重奏:'チェロ',木管五重奏:'ホルン',バンド:'ベース'};
for(const s of songs){s.part=mineOf[s.band]??'';s.loud=Array.from({length:s.bars},(_,k)=>.3+.28*Math.sin(k/7+s.i)+.2*Math.sin(k/3.1+s.i*2)+.22*k/s.bars);s.marks=[1];for(let m=1+8+s.i%5;m<s.bars-4;m+=9+(m*3+s.i)%9)s.marks.push(m);s.mine=[];if(s.part)for(let a=5+s.i%6;a<s.bars-3;){const b=Math.min(s.bars,a+5+(a*3+s.i)%9);s.mine.push([a,b]);a=b+6+(b+s.i)%8}
 s.ranges={1:[[17,24]],3:[[9,16],[41,48]],7:[[21,28],[52,60]],11:[[33,40]],16:[[13,20],[70,78]]}[s.i]??[]}
const song=id=>songs.find(s=>s.id===id),clock=t=>(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0');
// 決めたい点の選び方。初めの値が提案
const D={link:'keep',score:'compose',go:'stop',art:'score'};
const V={screen:'shelf',tab:'compose',on:[],how:'all',word:'',sort:'changed',down:true,view:'cover',sheet:'',scroll:0,practice:null};
// 流している列。棚・練習の位置とは別に持つ
const P={base:[],queue:[],at:0,pos:0,on:false,label:'',shuffle:false,repeat:'off',sleep:'off',left:0,only:'all',times:2,seg:0,rep:0,loop:null,count:0,speed:1,ramp:false,part:'normal',art:'score',gap:2,even:true,wait:0,marks:[]};
const R={only:'all',from:'shelf',tags:['練習中'],how:'all',sort:'changed',shuffle:false};
const cur=()=>song(P.queue[P.at]),barAt=(s,t)=>Math.min(s.bars,1+Math.floor(t/s.bar+1e-6)),can=s=>!s.quiet&&(s.kind==='compose'||D.score==='both');
const why=s=>s.quiet?'音がまだありません':s.kind==='score'&&D.score!=='both'?'譜面の曲は対象外':'';
// 流し方。曲の全部、覚えた範囲だけ、自分の出番だけ（2小節前から）
const segs=(s,o=P.only)=>o==='range'?s.ranges:o==='mine'?s.mine.map(([a,b])=>[Math.max(1,a-2),b]):[],plays=(s,o=P.only)=>can(s)&&(o==='all'||segs(s,o).length>0),miss=s=>why(s)||(P.only==='range'?'覚えた範囲がありません':'自分のパートがありません');
const lenOf=(s,o=P.only)=>o==='all'?s.len:segs(s,o).reduce((n,[a,b])=>n+(b-a+1)*s.bar,0)*(o==='range'?P.times:1),only={all:'曲の全部',range:'練習する範囲だけ',mine:'自分の出番だけ'};
const total=(l,o=P.only)=>Math.max(1,Math.round(l.reduce((a,id)=>a+lenOf(song(id),o),0)/60))+'分';
function begin(){const s=cur();P.loop=null;P.count=0;P.speed=1;P.ramp=false;P.seg=0;P.rep=0;P.wait=0;P.pos=s&&segs(s).length?(segs(s)[0][0]-1)*s.bar:0}
/** 位置を動かしたら、次に鳴らす範囲を選び直す */
function place(t){const s=cur();P.pos=Math.max(0,Math.min(s.len-.1,t));P.wait=0;P.rep=0;const k=segs(s).findIndex(([,b])=>b*s.bar>P.pos);P.seg=k<0?segs(s).length:k}
const toast=t=>{const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,3200)};
const art=s=>'<span class="art"><img alt="" src="'+s.score+'"></span>';
// ---- 並びと範囲
const sorts={changed:['更新した順','新しい順','古い順'],title:['曲名','わ→あ','あ→わ'],composer:['作曲者','わ→あ','あ→わ']},order=(l,k,down)=>[...l].sort((a,b)=>{const d=k==='changed'?a.changed-b.changed:a[k].localeCompare(b[k],'ja');return (down?-d:d)||a.i-b.i});
const hit=(s,on,how)=>!on.length||(how==='all'?on.every(t=>s.tags.includes(t)):on.some(t=>s.tags.includes(t)));
const seen=()=>order(songs.filter(s=>s.kind===V.tab&&hit(s,V.on,V.how)&&(s.title+s.composer+s.band+s.tags).includes(V.word)),V.sort,V.down);
const shelfName=()=>[...V.on.length?[V.on.join(V.how==='all'?'＋':'か')]:[],...V.word?['「'+V.word+'」']:[]].join('・')||(V.tab==='score'?'譜面のすべて':'すべての曲');
const pool=()=>songs.filter(s=>s.kind==='compose'||D.score==='both');
const range=()=>R.from==='shelf'?{list:seen(),name:shelfName()}:R.from==='all'?{list:order(pool(),R.sort,R.sort==='changed'),name:'すべての曲'}:{list:order(pool().filter(s=>R.tags.length&&hit(s,R.tags,R.how)),R.sort,R.sort==='changed'),name:R.tags.join(R.how==='all'?'＋':'か')};
const mix=l=>{l=[...l];for(let i=l.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[l[i],l[j]]=[l[j],l[i]]}return l};
function start(list,name,{first,shuffle=false}={}){
 const ids=list.map(s=>s.id),ok=ids.filter(id=>plays(song(id)));if(!ok.length)return toast(P.only==='all'?'流せる曲がありません':'「'+only[P.only]+'」で流せる曲がありません');if(first&&!plays(song(first)))P.only='all';
 P.base=ids;P.label=name;P.shuffle=shuffle;P.queue=shuffle?first?[first,...mix(ids.filter(i=>i!==first))]:mix(ids):[...ids];P.at=first?P.queue.indexOf(first):P.queue.findIndex(id=>plays(song(id)));begin();P.on=true;
 const n=ids.length-ok.length;if(n)toast('流す所がない '+n+' 曲は飛ばします');draw();
}
// 並び順⇄シャッフル。いまの曲は切らず、まだ流していない曲だけを並べ替える
function setShuffle(on){
 const now=P.queue[P.at];P.shuffle=on;
 if(on){const past=P.queue.slice(0,P.at+1);P.queue=[...past,...mix(P.base.filter(id=>!past.includes(id)))]}else{P.queue=[...P.base];P.at=P.queue.indexOf(now)}
}
function step(d,own=false){
 if(!own&&P.repeat==='one'){begin();return}let k=P.at,n=P.queue.length;
 for(let i=0;i<n;i++){k+=d;if(k>=n){if(P.repeat==='off'&&!own){P.on=false;P.at=P.queue.findIndex(id=>plays(song(id)));begin();toast('最後まで流しました');return}k=0}if(k<0)k=n-1;if(plays(song(P.queue[k])))break}
 P.at=k;begin();
}
const back=()=>{P.pos>3?place(segs(cur()).length?(segs(cur())[0][0]-1)*cur().bar:0):step(-1,true)};
// ---- 画面
const nav=()=>'<nav class="nav">'+[['shelf','音楽棚'],['player','プレイヤー'],['none','同期と保存'],['none','設定']].map(([k,t])=>'<button data-do="'+(k==='none'?'none':'go:'+k)+'"'+(V.screen===k?' aria-current="page"':'')+'>'+t+'</button>').join('')+'</nav>';
const top_=()=>'<header class="top"><span class="seal">奏</span>'+(V.screen==='player'?'<h2 class="grow">プレイヤー</h2>':'<div class="seg"><button data-do="tab:compose" aria-pressed="'+(V.tab==='compose')+'">作曲</button><button data-do="tab:score" aria-pressed="'+(V.tab==='score')+'">譜面</button></div><span class="grow wide"></span>')+[['shelf','音楽棚'],['player','プレイヤー']].map(([k,t])=>'<button class="wide'+(V.screen===k?' on':'')+'" data-do="go:'+k+'">'+t+'</button>').join('')+'<button class="wide" data-do="none">同期と保存</button><button class="wide" data-do="none">設定</button></header>';
const mini=()=>{const s=cur();return s?'<div class="mini" role="group" aria-label="再生中"><span class="line"><i data-live="fill"></i></span><button class="name" data-do="go:player" aria-label="プレイヤーを開く">'+art(s)+'<span class="w"><b>'+esc(s.title)+'</b><small data-live="mini"></small></span></button><button class="round wide" data-do="back" aria-label="前の曲">'+ic.prev+'</button><button class="round" data-do="toggle" aria-label="'+(P.on?'一時停止':'再生')+'">'+(P.on?ic.pause:ic.play)+'</button><button class="round" data-do="next" aria-label="次の曲">'+ic.next+'</button><button class="round" data-do="end" aria-label="プレイヤーを終える">'+ic.x+'</button></div>':''};
function draw(){
 const f=document.activeElement?.id==='word',keep=$('.list')?.scrollTop??V.scroll,q=$('.queue ol')?.scrollTop??0;
 body.innerHTML=V.screen==='shelf'?top_()+shelf()+mini()+nav():V.screen==='player'?top_()+(cur()?player():idle())+nav():practice();
 if(V.screen==='shelf'){bar();$('.list').scrollTop=keep;V.scroll=keep}if($('.queue ol'))$('.queue ol').scrollTop=q;
 if(f){const w=$('#word');w?.focus();w?.setSelectionRange(99,99)}live();if(!lock.hidden)lockScreen();
}
const card=s=>'<article class="card'+(cur()===s?' now':'')+'"><button class="open" data-do="open:'+s.id+'" aria-label="'+esc(s.title)+'を開く">'+art(s)+'<span class="txt"><b>'+esc(s.title)+'</b><small>'+esc(s.composer)+'　'+esc(s.band)+'</small>'+(can(s)?'<small>'+clock(s.len)+'</small>':'<small class="mute">'+why(s)+'</small>')+'</span></button><div class="foot"><div class="tags">'+(s.tags.map(t=>'<span class="tag">'+esc(t)+'</span>').join('')||'<small>タグなし</small>')+'</div>'+(can(s)?'<button class="go" data-do="from:'+s.id+'" aria-label="'+esc(s.title)+'から流す" title="この曲から流す">'+ic.play+'</button>':'')+'<button data-do="more:'+s.id+'" aria-label="'+esc(s.title)+'のメニュー">⋯</button></div></article>';
function shelf(){
 const l=seen(),ok=l.filter(can);
 return '<div class="head"><div class="row tools"><input id="word" type="search" placeholder="曲名・作曲者・タグで探す" aria-label="棚を探す" value="'+esc(V.word)+'"><select id="sort" aria-label="並び替え">'+Object.entries(sorts).map(([k,[t]])=>'<option value="'+k+'"'+(k===V.sort?' selected':'')+'>'+t+'</option>').join('')+'</select><button data-do="turn">'+(V.down?'↓ ':'↑ ')+sorts[V.sort][V.down?1:2]+'</button></div><div class="bar"></div></div><main class="list"><div class="playrow">'+
 (ok.length?'<button class="prime" data-do="flow">'+ic.play+'この '+ok.length+' 曲を流す</button><button class="shuf" data-do="flowmix">'+ic.shuffle+'シャッフル</button><small>'+esc(shelfName())+'　約'+total(ok.map(s=>s.id),'all')+(l.length>ok.length?'　（ほか '+(l.length-ok.length)+' 曲は音がありません）':'')+'</small>':'<small>'+(l.length?V.tab==='score'?'譜面の曲は、まだプレイヤーで流せません（決めたい点の2）':'音のある曲がありません':'当てはまる曲はありません')+'</small>')+'</div><div class="cards">'+l.map(card).join('')+'</div></main>';
}
function bar(){
 const box=$('.bar'),mine=songs.filter(s=>s.kind===V.tab),n=t=>mine.filter(s=>hit(s,[...V.on,t],V.how)).length,rest=[...new Set(mine.flatMap(s=>s.tags))].filter(t=>!V.on.includes(t)).map(t=>[t,n(t)]).sort((a,b)=>b[1]-a[1]);
 box.innerHTML='<button class="chip all" data-do="none">絞り込み ▾</button>'+(V.on.length?'<button class="chip" data-do="clear">解除</button>':'')+V.on.map(t=>'<button class="chip" data-do="tag:'+esc(t)+'" aria-pressed="true">'+esc(t)+' ×</button>').join('<span class="and">かつ</span>');
 for(const [t,k] of rest){box.insertAdjacentHTML('beforeend','<button class="chip'+(k?'':' zero')+'" data-do="tag:'+esc(t)+'" aria-pressed="false">'+esc(t)+'<small>'+k+'</small></button>');if(box.scrollWidth>box.clientWidth){box.lastChild.remove();break}}
}
const rep={off:'くり返し なし',all:'全曲をくり返す',one:'1曲をくり返す'},nap={off:'タイマー なし',15:'15分後に止める',30:'30分後に止める',60:'60分後に止める',song:'この曲で止める'};
const after=()=>{for(let k=P.at+1;k<P.queue.length;k++)if(plays(song(P.queue[k])))return song(P.queue[k]);return null};
const keys=()=>'<div class="keys"><button class="round bare" data-do="back" aria-label="前の曲">'+ic.prev+'</button><button class="round bare ten" data-do="skip:-10" aria-label="10秒戻る">−10秒</button><button class="round main" data-do="toggle" aria-label="'+(P.on?'一時停止':'再生')+'">'+(P.on?ic.pause:ic.play)+'</button><button class="round bare ten" data-do="skip:10" aria-label="10秒進む">＋10秒</button><button class="round bare" data-do="next" aria-label="次の曲">'+ic.next+'</button></div>';
// 位置の帯。高さは強弱、下の線は自分の出番、紫の枠はくり返す範囲、緑は覚えた範囲
const map=s=>{const x=b=>(b-1)/s.bars*1000,w=1000/s.bars;return '<svg viewBox="0 0 1000 64" preserveAspectRatio="none" aria-hidden="true">'+(P.loop?'<rect x="'+x(P.loop[0])+'" y="0" width="'+(P.loop[1]-P.loop[0]+1)*w+'" height="64" fill="#d5cdfb"/>':'')+s.ranges.map(([a,b])=>'<rect x="'+x(a)+'" y="0" width="'+(b-a+1)*w+'" height="5" fill="#1f7a5c"/>').join('')+s.loud.map((v,k)=>{const h=Math.max(5,Math.min(1,v)*42);return '<rect data-bar="'+(k+1)+'" x="'+(k*w+w*.12)+'" y="'+(51-h)+'" width="'+w*.76+'" height="'+h+'"/>'}).join('')+s.mine.map(([a,b])=>'<rect x="'+x(a)+'" y="57" width="'+(b-a+1)*w+'" height="6" fill="#c46932"/>').join('')+'</svg>'};
const partText={normal:'ふつう',up:'大きく',off:'消す'},loopText=()=>P.loop?P.loop.join('〜')+' 小節'+(P.speed<1?'　'+Math.round(P.speed*100)+'%':''):'決めてくり返す';
const sign=k=>k?String.fromCharCode(64+k):'冒頭',signAt=(s,b)=>s.marks.findLast(m=>m<=b),signs=(s,b)=>'<div class="signs" role="group" aria-label="練習番号へ移る">'+s.marks.map((m,k)=>'<button data-do="sign:'+m+'" class="'+(m===signAt(s,b)?'on':'')+'" title="'+m+'小節">'+sign(k)+'</button>').join('')+'</div>';
function player(){
 const s=cur(),n=after(),marks=P.marks.length;
 return '<div class="player" style="--h:'+(s.i*67+250)%360+'"><section class="stage" aria-label="再生中の曲">'+(P.art==='score'?'<button class="roll" data-do="visit" aria-label="この楽譜を開く" data-live="roll"></button>':art(s))+'<div class="what"><div class="grow"><h2>'+esc(s.title)+'</h2><p>'+esc(s.composer)+'　'+esc(s.band)+'</p></div><div class="seg small"><button data-do="art:score" aria-pressed="'+(P.art==='score')+'">譜面</button><button data-do="art:cover" aria-pressed="'+(P.art==='cover')+'">表紙</button></div></div><div class="seek"><div class="map">'+map(s)+'<input type="range" id="seek" min="0" max="'+s.len+'" step=".1" aria-label="再生位置"></div><div class="row"><span data-live="time"></span><b data-live="bar"></b><span>'+clock(s.len)+'</span></div>'+(s.part||s.ranges.length?'<small class="key">'+(s.part?'<i style="background:#c46932"></i>'+s.part+'の出番　':'')+(s.ranges.length?'<i style="background:#1f7a5c"></i>練習する範囲':'')+'</small>':'')+'</div>'+signs(s,barAt(s,P.pos))+keys()+
 '<div class="feat"><button data-do="loop" aria-pressed="'+!!P.loop+'">'+ic.loop+'<span><small>範囲</small>'+loopText()+'</span></button><button data-do="part" aria-pressed="'+(P.part!=='normal'&&!!s.part)+'"'+(s.part?'':' disabled')+'>'+ic.part+'<span><small>'+(s.part||'自分のパート')+'</small>'+(s.part?partText[P.part]:'なし')+'</span></button></div><button class="prime jump" data-do="visit">この楽譜を開く<small data-live="from"></small></button><div class="sub"><button data-do="shuffle" aria-pressed="'+P.shuffle+'">'+ic.shuffle+(P.shuffle?'シャッフル':'並び順')+'</button><button data-do="repeat" aria-pressed="'+(P.repeat!=='off')+'">'+ic.repeat+rep[P.repeat]+'</button><button data-do="mark">'+ic.mark+'ここに印</button><button data-do="set" aria-pressed="'+(P.sleep!=='off')+'">'+ic.gear+(P.sleep==='off'?'再生の設定':nap[P.sleep])+'</button></div>'+
 '<button class="narrow-only q" data-do="queue" style="text-align:left"><span class="w" style="padding:3px 9px"><small>'+esc(P.label)+'　'+(P.at+1)+' / '+P.queue.length+' 曲'+(P.only==='all'?'':'　'+only[P.only])+'</small><b>'+(n?'次　'+esc(n.title):'この曲で最後')+'</b></span>'+ic.list+'</button>'+(marks?'<button data-do="marks">印を付けた所　'+marks+' か所</button>':'')+'</section><aside class="queue" aria-label="流す曲"><header><div class="row"><span class="grow"><b>'+esc(P.label)+'</b><br><small>'+(P.at+1)+' / '+P.queue.length+' 曲　'+(P.shuffle?'シャッフル':'並び順')+'</small></span><button data-do="range">流す曲を変える</button></div>'+onlyRow()+'</header><ol>'+rows()+'</ol></aside></div>';
}
const onlyRow=()=>'<div class="seg small only">'+Object.entries(only).map(([k,t])=>'<button data-do="only:'+k+'" aria-pressed="'+(P.only===k)+'">'+t.replace('だけ','')+'</button>').join('')+'</div>';
const rows=()=>P.queue.map((id,k)=>{const s=song(id),ok=plays(s),now=k===P.at;return '<li class="q'+(now?' now':k<P.at?' past':'')+(ok?'':' skip')+'"><button class="pickit" data-do="'+(ok?'jump:'+k:'none2')+'"'+(now?' aria-current="true"':'')+'>'+art(s)+'<span class="w"><b>'+esc(s.title)+'</b><small>'+(now?'再生中　':'')+(ok?(P.only==='all'?esc(s.composer):segs(s).length+' か所')+'　'+clock(lenOf(s)):'<span class="mute">'+miss(s)+'　飛ばします</span>')+'</small></span></button>'+(k>P.at+1&&ok?'<button class="round bare" data-do="soon:'+k+'" aria-label="'+esc(s.title)+'を次に流す" title="次に流す">'+ic.up+'</button>':'')+(now?'':'<button class="round bare" data-do="drop:'+k+'" aria-label="'+esc(s.title)+'を列から外す" title="列から外す">'+ic.x+'</button>')+'</li>'}).join('');
const idle=()=>'<div class="idle"><h2>何を流しますか</h2><p class="dim">曲を開かずに、続けて流せます。</p><button class="prime" data-do="range">流す曲を選ぶ</button><button data-do="flowall">すべての曲をシャッフル</button></div>';
// ---- 練習の画面。引き継いだ位置が分かればよいので、譜面は簡単な絵
function staves(s,at,lines=4,loop=null){
 const four=$('#app').clientWidth<=760?2:4,first=lines<4?at-(at-1)%four:Math.max(1,at-(at-1)%four-four),W=four*170+20;let out='',y=0;
 for(let r=0;r<lines;r++){const g=[];for(let b=0;b<four;b++){const m=first+r*four+b;if(m>s.bars)break;const x=10+b*170;if(loop&&m>=loop[0]&&m<=loop[1])g.push('<rect x="'+x+'" y="'+(y+84)+'" width="170" height="5" fill="#8c7df0"/>');if(m===at)g.push('<rect x="'+x+'" y="'+(y+8)+'" width="170" height="76" fill="#dcd6ff"/>');for(let l=0;l<5;l++)g.push('<path d="M'+x+' '+(y+30+l*8)+'h170" stroke="#777" stroke-width=".8"/>');g.push('<path d="M'+(x+170)+' '+(y+30)+'v32" stroke="#333"/><text x="'+(x+3)+'" y="'+(y+22)+'" font-size="'+(m===at?14:11)+'" font-weight="'+(m===at?700:400)+'" fill="'+(m===at?'#4a3cc0':'#666')+'">'+m+'</text>');
   for(let k=0;k<4;k++){const p=(m*7+k*k*3+s.i*5+k*m)%8,ny=y+62-p*4;g.push('<ellipse cx="'+(x+26+k*38)+'" cy="'+ny+'" rx="5" ry="3.700" transform="rotate(-20 '+(x+26+k*38)+' '+ny+')"/><path d="M'+(x+30.500+k*38)+' '+ny+'v-25" stroke="#000" stroke-width="1.200"/>')}}
   out+=g.join('');y+=96}
 return '<svg viewBox="0 0 '+W+' '+y+'" role="img" aria-label="'+at+'小節目のあたり">'+out+'</svg>';
}
function practice(){
 const p=V.practice,s=song(p.id),bars=(p.moved?'<div class="from"><span class="grow"><b>プレイヤーの '+p.at+' 小節目から開きました</b>'+(D.go==='go'?'　続けて鳴っています':'')+(p.loop?'<br><small>くり返す範囲 '+p.loop.join('〜')+' 小節も引き継ぎました</small>':'')+'</span>'+(s.drill!==p.at?'<button data-do="drill">前の練習位置　'+s.drill+'小節へ</button>':'')+'</div>':'');
 return '<header class="top"><button data-do="go:shelf" aria-label="音楽棚へ戻る">‹</button><b class="grow" style="font:600 18px/1.3 var(--serif)">'+esc(s.title)+'</b><div class="seg small"><button aria-pressed="true">練習</button><button data-do="none">'+(s.kind==='score'?'校訂':'作曲')+'</button><button data-do="none">書き込み</button></div></header>'+bars+'<main class="paper"><div><h2>'+esc(s.title)+'</h2>'+staves(s,p.at,4,p.loop)+'</div></main>'+signs(s,p.at)+'<div class="bot"><button data-do="bars:-1">前の小節</button><button class="prime" data-do="none">'+(p.moved&&D.go==='go'?'止める':'再生')+'</button><button data-do="bars:1">次の小節</button><b>'+p.at+' 小節</b></div>'+(P.queue.length?'<div class="mini"><span class="w"><b>プレイヤー　'+esc(cur().title)+'</b><small>'+clock(P.pos)+' で止めてあります</small></span><button data-do="resume" style="background:#3b372f;border-color:#6a6355;color:#fff">続きを流す</button></div>':'');
}
// ---- 欄。選んでも閉じない
const sheet=(name,title,inside,foot='')=>{const old=V.sheet===name?$('.sheet>div')?.scrollTop??0:0;V.sheet=name;shade.innerHTML='<div class="sheet" role="dialog" aria-label="'+esc(title)+'"><header class="row"><h2 class="grow">'+esc(title)+'</h2><button data-do="shut">閉じる</button></header><div>'+inside+'</div>'+(foot?'<footer>'+foot+'</footer>':'')+'</div>';shade.hidden=false;$('.sheet>div').scrollTop=old},sect=(t,x)=>'<section class="sect"><h3>'+t+'</h3>'+x+'</section>',opts=(op,l,now)=>'<div class="opts">'+l.map(([k,t])=>'<button data-do="'+op+':'+k+'" aria-pressed="'+(String(now)===String(k))+'">'+t+'</button>').join('')+'</div>';
const sheets={
 range(){
  const r=range(),ok=r.list.filter(s=>plays(s,R.only)),big2=(k,t,x,l)=>{const n=l.filter(s=>plays(s,k)).length;return '<button class="big" data-do="ronly:'+k+'" aria-pressed="'+(R.only===k)+'">'+t+'　'+n+' 曲<small>'+x+'</small></button>'},tags=[...new Set(pool().flatMap(s=>s.tags))],big=(k,t,x)=>'<button class="big" data-do="rfrom:'+k+'" aria-pressed="'+(R.from===k)+'">'+t+'<small>'+x+'</small></button>';
  sheet('range','流す曲を選ぶ',sect('範囲','<div class="src-pick">'+big('shelf','いま棚に出ている曲',esc(shelfName())+'　'+seen().length+' 曲')+big('tag','タグで選ぶ','棚の絞り込みは変わりません')+(R.from==='tag'?opts('rtag',tags.map(t=>[esc(t),esc(t)]),'').replace(/data-do="rtag:([^"]+)" aria-pressed="false"/g,(m,t)=>'data-do="rtag:'+t+'" aria-pressed="'+R.tags.includes(t)+'"')+(R.tags.length>1?opts('rhow',[['all','すべてを持つ曲'],['any','どれかを持つ曲']],R.how):''):'')+big('all','すべての曲',pool().length+' 曲')+'</div>')+
   sect('流し方','<div class="src-pick">'+[['all','曲の全部',''],['range','練習する範囲だけ','練習で覚えた小節だけを、曲をまたいで続けて'],['mine','自分の出番だけ','曲ごとに選んだパートが鳴る所を、2小節前から']].map(([k,t,x])=>big2(k,t,x,r.list)).join('')+'</div>'+(R.only==='range'?opts('times',[[1,'1回ずつ'],[2,'2回ずつ'],[4,'4回ずつ']],P.times):''))+sect('順番',opts('rmix',[['0','並び順'],['1','シャッフル']],+R.shuffle)+(R.shuffle?'<small>全曲を1回ずつ、順不同で流します</small>':R.from==='shelf'?'<small>棚と同じ　'+sorts[V.sort][0]+'（'+sorts[V.sort][V.down?1:2]+'）</small>':opts('rsort',Object.entries(sorts).map(([k,v])=>[k,v[0]]),R.sort))),
   '<small class="grow">'+(ok.length?'約'+total(ok.map(s=>s.id),R.only):'当てはまる曲がありません')+(r.list.length>ok.length?'　流す所がない '+(r.list.length-ok.length)+' 曲は飛ばします':'')+'</small><button class="prime" data-do="rplay"'+(ok.length?'':' disabled')+'>'+ic.play+ok.length+' 曲を流す</button>')},
 queue(){sheet('queue','流す曲','<div class="row"><span class="grow"><b>'+esc(P.label)+'</b>　<small>'+(P.at+1)+' / '+P.queue.length+' 曲</small></span><button data-do="range">流す曲を変える</button></div>'+onlyRow()+'<ol class="qsheet">'+rows()+'</ol>')},
 loop(){
  const s=cur(),b=barAt(s,P.pos),l=P.loop,edge=(k,t)=>'<div class="edge"><b>'+t+'</b><button data-do="edge:'+k+':-1" aria-label="'+t+'を1小節前へ">−</button><span>'+(l?l[k]:'―')+'</span><button data-do="edge:'+k+':1" aria-label="'+t+'を1小節後へ">＋</button><button data-do="here:'+k+'">いまの '+b+' 小節</button></div>',near=s.mine.find(([,z])=>z>=b);
  sheet('loop','範囲をくり返す',sect('範囲',edge(0,'始まり')+edge(1,'終わり')+'<div class="opts">'+(near?'<button data-do="take:'+near.join(':')+'">'+(near[0]<=b?'いまの':'次の')+s.part+'の出番　'+near.join('〜')+'</button>':'')+'<button data-do="take:'+(b-(b-1)%8)+':'+Math.min(s.bars,b-(b-1)%8+7)+'">このあたりの8小節</button></div>')+(s.ranges.length?sect('この曲の練習する範囲','<div class="opts">'+s.ranges.map(([x,y])=>'<button data-do="take:'+x+':'+y+'" aria-pressed="'+(l?.[0]===x&&l[1]===y)+'">'+x+'〜'+y+' 小節</button>').join('')+'</div>'):'')+sect('速さ',opts('speed',[[1,'100%'],[.85,'85%'],[.7,'70%'],[.5,'50%']],P.speed)+'<div class="opts"><button data-do="ramp" aria-pressed="'+P.ramp+'">くり返すたびに 5% ずつ速く</button></div><small>遅くするとスマホでは「軽い音」になり、画面を消すと止まります</small>'),
   (l?'<button data-do="unloop">くり返しをやめる</button><span class="grow"></span>'+(s.ranges.some(([x,y])=>x===l[0]&&y===l[1])?'<button data-do="forget">覚えた範囲から外す</button>':'<button class="prime" data-do="keep">この範囲を覚える</button>'):'<small class="grow">覚えた範囲は、曲をまたいで続けて流せます</small>'))},
 part(){const s=cur();sheet('part','自分のパート',sect(s.part+'の音',opts('level',Object.entries(partText),P.part)+'<small>「大きく」で覚え、「消す」で一緒に吹けます。次の曲でも、その曲で選んだパートに同じ設定が効きます。</small>')+sect('決まり','<p class="dim">スマホでは、PC から「パートを分けて」送った曲だけで使えます。「軽い音」で鳴らすので、画面を消すと止まります。</p>'))},
 set(){sheet('set','再生の設定',sect('自動で止める',opts('sleep',Object.entries(nap).sort((a,b)=>['off','15','30','60','song'].indexOf(a[0])-['off','15','30','60','song'].indexOf(b[0])),P.sleep))+sect('曲と曲の間',opts('gap',[[0,'空けない'],[2,'2秒'],[5,'5秒']],P.gap))+sect('曲ごとの音量の差',opts('even',[['true','そろえる'],['false','元のまま']],P.even)+'<small>曲の中の強弱は変えません</small>'))},
 marks(){sheet('marks','印を付けた所',P.marks.length?'<div class="qsheet">'+P.marks.map((m,k)=>'<div class="q"><button class="pickit" data-do="see:'+k+'">'+art(song(m.id))+'<span class="w"><b>'+esc(song(m.id).title)+'</b><small>'+m.bar+' 小節　楽譜で開く</small></span></button><button class="round bare" data-do="unmark:'+k+'" aria-label="印を消す">'+ic.x+'</button></div>').join('')+'</div>':'<p class="dim">まだありません。</p>')},
 more(id=V.about){V.about=id;const s=song(id);sheet('more',s.title,(can(s)?sect('プレイヤー','<div class="opts"><button class="prime" data-do="from:'+id+'">この曲から流す</button><button data-do="then:'+id+'"'+(P.queue.length?'':' disabled')+'>次に流す</button><button data-do="last:'+id+'"'+(P.queue.length?'':' disabled')+'>最後に足す</button></div>'):'<p>'+why(s)+(s.quiet?'。「作曲」で仕上げの音を作ると流せます。':'。')+'</p>')+sect('ほか','<p class="dim">表紙・曲の情報・タグなど、今ある欄がこの下に続きます。</p>'))},
 ask(){
  const two=(op,a)=>'<div class="two">'+a.map(([v,t,x])=>'<button data-do="choose:'+op+':'+v+'" aria-pressed="'+(D[op]===v)+'">'+t+'<small>'+x+'</small></button>').join('')+'</div>';
  sheet('ask','決めたい点','<p class="dim">押すと見本の動きが変わります。</p>'+sect('1　流している途中で棚の絞り込みを変えたら',two('link',[['keep','A　流している曲はそのまま（提案）','棚で別の曲を探しても、続きが変わらない。変えるときは「この曲を流す」をもう一度押す'],['follow','B　続きの曲も入れ替わる','絞り込みがそのまま再生の範囲になる']]))+sect('2　「譜面」の曲',two('score',[['compose','A　まず「作曲」の曲だけ（提案）','仕上げの音があり、スマホの画面を消しても鳴り続ける。早く使える'],['both','B　「譜面」の曲も最初から','PC で音を作ってスマホへ送る仕組みが要り、時間がかかる']]))+sect('3　「この楽譜を開く」を押したあとの音',two('go',[['stop','A　止めて、その小節で待つ（提案）','落ち着いて譜面を見られる。再生を押せばそこから鳴る'],['go','B　鳴ったまま楽譜に切り替わる','聴きながら目で追える']]))+sect('4　プレイヤーを開いたときの絵',two('art',[['score','A　流れる譜面（提案）','いま鳴っている所が見える。表紙にも切り替えられる'],['cover','B　表紙','曲を見分けやすく、落ち着いた見た目']])))}
};
const shut=()=>{shade.hidden=true;V.sheet=''},again=()=>{draw();if(V.sheet)sheets[V.sheet]()};
function lockScreen(){const s=cur();if(!s){lock.hidden=true;return toast('先に曲を流してください')}lock.hidden=false;lock.innerHTML='<small>12月26日 土曜日</small><div class="clock">21:08</div><div class="np"><div class="row">'+art(s)+'<div class="grow"><b>'+esc(s.title)+'</b><br><small>'+esc(s.composer)+'　'+esc(P.label)+'</small></div></div><div class="bar2"><i data-live="fill"></i></div><div class="keys"><button class="round" data-do="back" aria-label="前の曲">'+ic.prev+'</button><button class="round" data-do="toggle" aria-label="再生・一時停止">'+(P.on?ic.pause:ic.play)+'</button><button class="round" data-do="next" aria-label="次の曲">'+ic.next+'</button></div></div><button data-do="unlock">ロックを解除</button>';live()}
// ---- 押したとき
function visit(id,at){P.on=false;V.practice={id,at,moved:true,loop:cur()?.id===id?P.loop:null};V.screen='practice';shut();draw()}
const acts={
 none(){toast('この見本では、ここは動きません')},none2(){toast('この曲は流す所がないので飛ばします')},shut,ask(){sheets.ask()},range(){sheets.range()},queue(){sheets.queue()},set(){sheets.set()},marks(){sheets.marks()},more(id){sheets.more(id)},
 go(k){V.screen=k;shut();draw()},tab(k){V.tab=k;V.on=[];follow()},turn(){V.down=!V.down;follow()},tag(t){V.on=V.on.includes(t)?V.on.filter(x=>x!==t):[...V.on,t];follow()},clear(){V.on=[];follow()},
 open(id){P.on=false;V.practice={id,at:song(id).drill,moved:false};V.screen='practice';draw()},
 flow(){start(seen(),shelfName())},flowmix(){start(seen(),shelfName(),{shuffle:true})},flowall(){start(order(pool(),'changed',true),'すべての曲',{shuffle:true})},from(id){shut();start(seen(),shelfName(),{first:id,shuffle:P.shuffle&&!!P.queue.length})},
 toggle(){P.on=!P.on;draw()},next(){step(1,true);draw();if(V.sheet==='queue')sheets.queue()},back(){back();draw()},skip(d){place(P.pos+ +d);live()},end(){P.on=false;P.queue=[];P.base=[];P.at=0;P.pos=0;draw()},
 visit(){visit(cur().id,barAt(cur(),P.pos))},resume(){P.on=true;V.screen='player';draw()},drill(){const p=V.practice;p.at=song(p.id).drill;p.moved=false;draw()},bars(d){const p=V.practice,s=song(p.id);p.at=Math.max(1,Math.min(s.bars,p.at+ +d));p.moved=false;s.drill=p.at;draw()},
 shuffle(){setShuffle(!P.shuffle);draw();toast(P.shuffle?'まだ流していない曲を混ぜました':'元の並び順に戻しました')},repeat(){P.repeat={off:'all',all:'one',one:'off'}[P.repeat];draw()},
 mark(){const s=cur(),bar=barAt(s,P.pos);if(!P.marks.some(m=>m.id===s.id&&m.bar===bar))P.marks.push({id:s.id,bar});draw();toast(bar+' 小節に印を付けました。あとで楽譜を開けます')},see(k){const m=P.marks[k];visit(m.id,m.bar)},unmark(k){P.marks.splice(k,1);again()},
 jump(k){P.at=+k;begin();P.on=true;again()},soon(k){const [id]=P.queue.splice(k,1);P.queue.splice(P.at+1,0,id);again()},drop(k){k=+k;const [id]=P.queue.splice(k,1);P.base=P.base.filter(x=>x!==id);if(k<P.at)P.at--;again()},
 then(id){put(id,true)},last(id){put(id,false)},
 rfrom(k){R.from=k;sheets.range()},rtag(t){R.tags=R.tags.includes(t)?R.tags.filter(x=>x!==t):[...R.tags,t];sheets.range()},rhow(k){R.how=k;sheets.range()},rmix(k){R.shuffle=k==='1';sheets.range()},rsort(k){R.sort=k;sheets.range()},ronly(k){R.only=k;sheets.range()},times(k){P.times=+k;again()},rplay(){const r=range();shut();P.only=R.only;V.screen='player';start(r.list,r.name,{shuffle:R.shuffle})},
 sleep(k){P.sleep=k;P.left=+k*60||0;again()},gap(k){P.gap=+k;again()},even(k){P.even=k==='true';again()},choose(op,v){D[op]=v;if(op==='art')P.art=v;again()},
 art(k){P.art=k;draw()},loop(){sheets.loop()},part(){sheets.part()},level(k){P.part=k;again()},only(k){if(!P.queue.some(id=>plays(song(id),k)))return toast('この列には「'+only[k]+'」で流せる曲がありません');P.only=k;if(!plays(cur()))step(1,true);else{place(P.pos);const g=segs(cur())[P.seg];if(g&&P.pos<(g[0]-1)*cur().bar)P.pos=(g[0]-1)*cur().bar}again()},
 edge(k,d){const s=cur(),b=barAt(s,P.pos),l=P.loop??[b,Math.min(s.bars,b+3)];l[k]=Math.max(1,Math.min(s.bars,l[k]+(P.loop?+d:0)));if(l[0]>l[1])l[1-k]=l[k];P.loop=l;again()},here(k){const s=cur(),b=barAt(s,P.pos),l=P.loop??[b,Math.min(s.bars,b+3)];l[k]=b;if(l[0]>l[1])l[1-k]=b;P.loop=l;again()},take(a,b){P.loop=[+a,+b];P.count=0;const s=cur(),n=barAt(s,P.pos);if(n<+a||n>+b)P.pos=(a-1)*s.bar;P.on=true;again()},
 unloop(){P.loop=null;P.speed=1;P.ramp=false;place(P.pos);again()},keep(){const s=cur();s.ranges=[...s.ranges,[...P.loop]].sort((a,b)=>a[0]-b[0]);again();toast('覚えました。「練習する範囲だけ」で流せます')},forget(){const s=cur();s.ranges=s.ranges.filter(([a,b])=>a!==P.loop[0]||b!==P.loop[1]);again()},speed(v){P.speed=+v;again()},ramp(){P.ramp=!P.ramp;if(P.ramp&&P.speed===1)P.speed=.7;again()},
 sign(m){if(V.screen==='practice'){V.practice.at=+m;V.practice.moved=false;song(V.practice.id).drill=+m;return draw()}place((m-1)*cur().bar+.01);draw()},near(){if(!cur())return toast('先に曲を流してください');const z=segs(cur());P.loop=null;place((z.length?z.at(-1)[1]*cur().bar:cur().len)-4);P.rep=9;P.on=true;draw()},lock(){lock.hidden?lockScreen():lock.hidden=true},unlock(){lock.hidden=true}};
function put(id,soon){if(id===P.queue[P.at])return toast('いま流れている曲です');const now=P.queue[P.at];P.queue=P.queue.filter(x=>x!==id);P.at=P.queue.indexOf(now);P.queue.splice(soon?P.at+1:P.queue.length,0,id);if(!P.base.includes(id))P.base.push(id);again();toast(soon?'次に流します':'最後に足しました')}
// 決めたい点1のB　棚の絞り込みを、流す列にも当てる
function follow(){if(D.link==='follow'&&cur()&&seen().some(can)){const now=cur().id;P.base=[now,...seen().map(s=>s.id).filter(i=>i!==now)];P.queue=P.shuffle?[now,...mix(P.base.slice(1))]:[...P.base];P.at=0;P.label=shelfName()}V.scroll=0;const l=$('.list');if(l)l.scrollTop=0;draw()}
// ---- 時間。動く所だけを書き換える
function live(){
 const s=cur();if(!s)return;const pct=P.pos/s.len*100,b=barAt(s,P.pos),say={time:clock(P.pos),bar:b+' / '+s.bars+' 小節'+(P.loop?'　'+(P.count+1)+'回目':P.only==='range'&&segs(s).length?'　'+(P.rep%P.times+1)+'/'+P.times+'回':''),from:b+' 小節から',mini:P.wait>0?'次の曲へ':clock(P.pos)+' / '+clock(s.len)+'　'+P.label};
 for(const e of document.querySelectorAll('[data-live]'))e.dataset.live==='roll'?0:e.dataset.live==='fill'?e.style.width=pct+'%':e.textContent=say[e.dataset.live];
 const roll=$('[data-live=roll]'),key=s.id+b+P.loop;if(roll&&roll.dataset.key!==key){roll.dataset.key=key;roll.innerHTML=staves(s,b,2,P.loop)}for(const e of document.querySelectorAll('.map [data-bar]'))e.setAttribute('fill',+e.dataset.bar<=b?'#4a3cc0':'#bcb5a6');
 const on=signAt(s,b);if(V.screen==='player')for(const e of document.querySelectorAll('.signs button'))e.classList.toggle('on',e.dataset.do==='sign:'+on);
 const k=$('#seek');if(k){if(!k.matches(':active'))k.value=P.pos;k.style.setProperty('--p',pct+'%')}
}
let last=performance.now();setInterval(()=>{
 const now=performance.now(),d=Math.min(1,(now-last)/1000);last=now;const s=cur();if(!s||!P.on)return;
 if(P.left>0&&(P.left-=d)<=0){P.on=false;P.sleep='off';draw();return toast('時間になったので止めました')}
 if(P.wait>0){P.wait-=d;if(P.wait<=0){step(1);draw();if(V.sheet==='queue')sheets.queue()}else live();return}
 P.pos+=d*P.speed;const l=P.loop;
 if(l&&P.pos>=l[1]*s.bar){P.pos=(l[0]-1)*s.bar;P.count++;if(P.ramp&&P.speed<1){P.speed=Math.min(1,+(P.speed+.05).toFixed(2));again()}return live()}
 // 範囲だけを流すとき。終わりまで来たら、同じ所をもう一度か、次の所へ
 const z=l?[]:segs(s),g=z[P.seg];let over=P.pos>=s.len;
 if(g&&P.pos>=g[1]*s.bar){P.rep++;if(P.rep<(P.only==='range'?P.times:1))P.pos=(g[0]-1)*s.bar;else if(z[P.seg+1]){P.seg++;P.rep=0;P.pos=(z[P.seg][0]-1)*s.bar}else over=true}
 if(!over)return live();
 if(P.sleep==='song'){P.on=false;P.sleep='off';begin();draw();return toast('この曲で止めました')}if(P.gap){P.pos=Math.min(P.pos,s.len);P.wait=P.gap;live()}else{step(1);draw()}
},200);
document.addEventListener('click',e=>{if(e.target.id==='narrow'){const on=$('#hold').classList.toggle('phone');e.target.textContent=on?'PC の幅で見る':'スマホ幅で見る';return draw()}const b=e.target.closest('[data-do]');if(!b){if(e.target===shade)shut();return}if(b.disabled)return;const [op,...a]=b.dataset.do.split(':');acts[op](...a)});
document.addEventListener('input',e=>{if(e.target.id==='word'){V.word=e.target.value;follow()}if(e.target.id==='seek'){place(+e.target.value);live()}});
document.addEventListener('change',e=>{if(e.target.id==='sort'){V.sort=e.target.value;V.down=V.sort==='changed';follow()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!shade.hidden)return shut();if(e.key===' '&&cur()&&V.screen!=='practice'&&!e.target.closest('button,input,select')){e.preventDefault();acts.toggle()}});
let wide=innerWidth;addEventListener('resize',()=>{if(innerWidth!==wide){wide=innerWidth;draw()}});
draw();
