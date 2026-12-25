// 画面案14　音楽棚の統合、共通の曲の画面、全画面、再生の2つの音、同期の一覧。
// 保存も通信もしない。音は仮の合成音。
'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const app=$('#app'),body=$('#body'),shade=$('#shade'),time=t=>(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0');
const pressed=v=>' aria-pressed="'+!!v+'"';
// ---- 見本の曲
const songs=[
 {id:'c1',kind:'compose',title:'夜明けの艦隊',data:'fleet',info:'24パート・38小節・2:00',ver:12,by:'Claude が仕上げ　今日 10:20',folder:'映画音楽',link:'on',cloud:'gone'},
 {id:'c2',kind:'compose',title:'午後の高速道路',seed:5,info:'7パート・30小節・1:04',ver:8,by:'Claude が仕上げ　今日 9:05',folder:'バンド',link:'on',cloud:'wait'},
 {id:'c3',kind:'compose',title:'雨のネオン',seed:9,info:'11パート・48小節・1:52',ver:5,by:'自分で編集　昨日',folder:'バンド',link:'off'},
 {id:'c4',kind:'compose',title:'丘の上の行進',seed:14,info:'31パート・96小節・4:10',ver:21,by:'Claude が仕上げ　昨日',folder:'吹奏楽',link:'on',cloud:'full'},
 {id:'c5',kind:'compose',title:'水面のスケッチ',seed:3,info:'4パート・24小節・1:20',ver:2,by:'自分で編集　12月20日',folder:'',link:'off'},
 {id:'s1',kind:'score',title:'風の小径',data:'wind',part:'vln1',info:'Violin I・64小節',by:'冬の演奏会',folder:'室内楽',link:'on',cloud:'pc',tone:'ok'},
 {id:'s2',kind:'score',title:'風の小径',data:'wind',part:'vc',info:'Violoncello・64小節',by:'冬の演奏会',folder:'室内楽',link:'on',cloud:'wait',tone:'none',only:true},
 {id:'s3',kind:'score',title:'夜明けの艦隊',data:'fleet',part:'hn',info:'Horn・38小節',by:'春の演奏会',folder:'吹奏楽',link:'off',tone:'check',check:[12,20,27],only:true},
 {id:'s4',kind:'score',title:'夜明けの艦隊',data:'fleet',part:'vc',info:'Violoncello・38小節',by:'春の演奏会',folder:'吹奏楽',link:'on',cloud:'pc',tone:'ok',only:true}];
const folders=['吹奏楽','映画音楽','バンド','室内楽'];
const V={screen:'shelf',kind:'compose',folder:'all',filter:'all',word:'',song:null,mode:'practice',part:null,full:false,hud:false,sound:'light',auto:true,follow:true,speed:1,loop:null,mine:'normal'};
// 決めたい点。最初の値が、こちらの提案。
const pick={tabs:'top',tap:'move',mix:'whole'};
const song=()=>songs.find(s=>s.id===V.song),D=()=>DATA.songs[song().data];
const state=s=>s.link==='off'?['off','連携していない']:s.kind==='compose'?({gone:['on','スマホで聴ける　第'+s.ver+'版'],wait:['wait','クラウドで待機中　スマホは未受信'],full:['bad','送れていない　置き場が不足'],make:['wait',s.step||'送信中']})[s.cloud]:({pc:['on','PC に保存済み'],wait:['wait','クラウドが受付　PC は未保存']})[s.cloud];
let tt;const toast=t=>{const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(tt);tt=setTimeout(()=>e.hidden=true,2800)};
// ---- 描く
const glyph={};for(const k in DATA.glyphs)glyph[k]=new Path2D(DATA.glyphs[k]);
const faces={r:'',b:'600 ',i:'italic '};
function ink(c,page,k,ox=0,oy=0){
 const g=c.getContext('2d');g.save();g.scale(k,k);g.translate(-ox,-oy);g.fillStyle=g.strokeStyle='#1f1d1a';
 for(const q of page.i){
  if(q[0]===0){g.save();g.translate(q[2],q[3]);g.scale(q[4]/1000,q[4]/1000);g.fill(glyph[q[1]]);g.restore()}
  else if(q[0]===1){g.lineWidth=Math.max(q[5],.6/k*devicePixelRatio);g.beginPath();g.moveTo(q[1],q[2]);g.lineTo(q[3],q[4]);g.stroke()}
  else if(q[0]===2)g.fillRect(q[1],q[2],q[3],q[4]);
  else if(q[0]===3){g.font=faces[q[5]]+q[4]+'px "Times New Roman","Yu Mincho","Hiragino Mincho ProN",serif';g.textAlign=['left','center','right'][q[6]*2];g.fillText(q[1],q[2],q[3])}
  else g.fill(new Path2D(q[1]));
 }
 g.restore();
}
function cover(c,s){
 const r=devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;if(!w)return;c.width=w*r;c.height=h*r;const g=c.getContext('2d');
 if(s.kind==='score'){const p=DATA.songs[s.data].pages[s.part].a4[0];return ink(c,p,c.width/p.w*(w<130?2.1:1),w<130?20:0,w<130?55:34)}
 g.scale(r,r);const tone=['#e9a07c','#8fd0b2','#e8c069','#93b4ee','#cf9bd3'];let rows;
 if(s.data)rows=DATA.songs[s.data].dens.map(d=>[...d].map(Number));
 else{let x=s.seed;const rnd=()=>(x=(x*16807+11)%2147483647)/2147483647;rnd();rnd();rows=Array.from({length:4+s.seed%9},()=>{let on=rnd()>.4;return Array.from({length:32},(_,i)=>{if(i%4===0)on=rnd()>.38;return on?3+rnd()*5:0})})}
 const dy=(h-16)/rows.length,dx=(w-20)/rows[0].length;rows.forEach((row,i)=>{g.fillStyle=tone[Math.floor(i/rows.length*5)];row.forEach((v,k)=>{if(!v)return;g.globalAlpha=.35+v/14;g.fillRect(10+k*dx,8+i*dy,dx+.4,Math.max(1.4,dy-1.4))})});
}
// ---- 音の準備。作曲した曲は最初から音があるので、譜面だけに出す
const partName=s=>s.info.split('・')[0],has=(s=song())=>s.tone!=='none'&&s.tone!=='make';
const tone=s=>({none:['none','楽譜だけ・音なし'],make:['make','音を用意中'],check:['check','音あり・未確認 '+(s.check?.length??0)+'小節'],ok:['ok','音あり・確認済み'+(s.only?'（'+partName(s)+'だけ）':'')]})[s.tone];
const toneTag=s=>s.tone?'<span class="tone '+tone(s)[0]+'">'+esc(tone(s)[1])+'</span>':'';
const toneAct=s=>({none:'<button class="prime" data-do="prepare:'+s.id+'">音を用意する</button>',make:'<button data-do="cancel:'+s.id+'">取り消す</button>',check:'<button data-do="confirm:'+s.id+'">確認する</button>'})[s.tone]??'';
const toneNote=s=>({none:'見る・めくる・書き込むは、音がなくてもできます',make:s.step+'。見る・書き込むは続けられます',check:'印の小節は、音が違うかもしれません',ok:s.only?'鳴るのは '+partName(s)+' だけです':'全パートの音があります'})[s.tone];
function prepare(id){
 const s=songs.find(s=>s.id===id),link=phone()&&s.link!=='on';
 sheet('<div class="row"><h2 class="grow">音を用意する</h2><button data-do="shut">閉じる</button></div><p><b>'+esc(s.title)+'</b>　'+esc(s.info)+'</p><p>自宅の PC が原譜を読み取り、音のデータを作ります。原譜と書き込みは変わりません。</p><p class="dim">長い曲は数時間かかることがあり、画面を閉じても続きます。終わったら、音が違うかもしれない小節を確かめます。</p>'+(link?'<p class="dim">スマホから頼むには、この曲の連携が必要です。</p>':'')+'<div class="row wrap"><button class="prime" data-do="request:'+id+'">'+(link?'連携して PC に頼む':'PC に頼む')+'</button><button data-do="later:MusicXML の読み込み">MusicXML を読み込む</button></div><small>見本では、約5秒で終わったことにします。</small>');
}
const waits={};
function toneTo(s,x){Object.assign(s,x);if(!shade.hidden&&shade.dataset.id===s.id)organize(s.id);if(V.screen==='song'){if(V.song===s.id)draw()}else if(V.screen==='shelf')cards();else sync()}
function request(id){
 const s=songs.find(s=>s.id===id);shade.hidden=true;if(phone()&&s.link!=='on'){s.link='on';s.cloud='wait'}
 toneTo(s,{tone:'make',step:phone()?'依頼済み　PC が受け取るのを待っています':'依頼済み　順番を待っています'});
 waits[id]=[setTimeout(()=>toneTo(s,{step:'PC が原譜を読み取っています',...(s.link==='on'?{cloud:'pc'}:{})}),2200),setTimeout(()=>{toneTo(s,{tone:'check',check:[6,19,33]});toast('「'+s.title+'」の音ができました。3小節を確かめてください')},5000)];
}
// ---- 棚
const kinds=()=>'<div class="seg kinds" role="tablist" aria-label="棚の種類">'+[['compose','作曲'],['score','譜面']].map(([k,t])=>'<button role="tab" data-do="kind:'+k+'" aria-selected="'+(V.kind===k)+'">'+t+'</button>').join('')+'</div>';
const topBar=()=>'<header class="top"><span class="seal" aria-hidden="true">奏</span>'+(phone()&&pick.tabs==='bottom'?'<b class="grow">'+(V.screen==='sync'?'同期と保存':'音楽棚')+'</b>':kinds())+'<span class="grow wide"></span><div class="row wide"><button data-do="shelf"'+pressed(V.screen==='shelf')+'>音楽棚</button><button data-do="sync"'+pressed(V.screen==='sync')+'>同期と保存</button><button data-do="later:設定">設定</button></div></header>';
const tabs=()=>'<nav class="tabs" aria-label="画面">'+(pick.tabs==='bottom'?[['kind:compose','作曲',V.screen==='shelf'&&V.kind==='compose'],['kind:score','譜面',V.screen==='shelf'&&V.kind==='score']]:[['shelf','音楽棚',V.screen==='shelf']]).concat([['sync','同期と保存',V.screen==='sync'],['later:設定','設定',false]]).map(([d,t,on])=>'<button data-do="'+d+'"'+pressed(on)+'>'+t+'</button>').join('')+'</nav>';
const phone=()=>app.clientWidth<=760;
const seen=()=>songs.filter(s=>s.kind===V.kind&&(V.folder==='all'||s.folder===V.folder)&&(V.filter==='all'||V.filter==='on'&&s.link==='on'||V.filter==='off'&&s.link==='off'||V.filter==='need'&&['wait','bad'].includes(state(s)[0]))&&(s.title+s.info+s.by).includes(V.word));
const card=s=>{const [c,t]=state(s);return '<article class="card '+s.kind+'"><button class="open" data-do="open:'+s.id+'"><canvas data-cover="'+s.id+'"></canvas><div class="txt"><b>'+esc(s.title)+'</b><small>'+esc(s.info)+'</small><small>'+(s.ver?'第'+s.ver+'版　':'')+esc(s.by)+'</small>'+toneTag(s)+'</div></button><div class="foot"><span class="link '+c+' grow">'+esc(t)+'</span><button class="quiet" data-do="card:'+s.id+'" aria-label="'+esc(s.title)+'の整理">⋯</button></div></article>'};
function shelf(){
 const mine=songs.filter(s=>s.kind===V.kind),n=f=>mine.filter(s=>s.folder===f).length,list=[['all','すべて',mine.length],...folders.map(f=>[f,f,n(f)]),['','未整理',n('')]];
 body.innerHTML=topBar()+'<div class="shelf"><nav class="side" aria-label="フォルダ"><h3>フォルダ</h3>'+list.map(([k,t,c])=>'<button data-do="folder:'+k+'"'+pressed(V.folder===k)+'><span class="grow">'+t+'</span><small>'+c+'</small></button>').join('')+'<button data-do="newfolder" class="dim">＋ フォルダを作る</button></nav><main class="main"><div class="tools"><input id="word" type="search" placeholder="曲名・楽器・演奏会で探す" aria-label="棚を探す" value="'+esc(V.word)+'"><button class="prime" data-do="later:'+(V.kind==='compose'?'新しい曲':'取り込み')+'">＋ '+(V.kind==='compose'?'新しい曲':'取り込む')+'</button></div><div class="folders" aria-label="フォルダ">'+list.map(([k,t,c])=>'<button class="chip" data-do="folder:'+k+'"'+pressed(V.folder===k)+'>'+t+' '+c+'</button>').join('')+'</div><div class="links" aria-label="連携で絞り込む">'+[['all','すべて'],['on','連携している'],['off','連携していない'],['need','途中・要対応']].map(([k,t])=>'<button class="chip" data-do="filter:'+k+'"'+pressed(V.filter===k)+'>'+t+'</button>').join('')+'</div><div class="cards"></div></main></div>'+tabs();
 cards();
}
function cards(){$('.cards').innerHTML=seen().map(card).join('')||'<p>当てはまる曲はありません。</p>';$$('[data-cover]').forEach(c=>cover(c,songs.find(s=>s.id===c.dataset.cover)))}
function organize(id){
 const s=songs.find(s=>s.id===id);sheet('<div class="row"><h2 class="grow">'+esc(s.title)+'</h2><button data-do="shut">閉じる</button></div>'+(s.tone?'<div><h3>音の準備</h3><div class="row" style="margin-top:5px"><div class="grow">'+toneTag(s)+'<br><small>'+esc(toneNote(s))+'</small></div>'+toneAct(s)+'</div></div>':'')+linkSwitch(s)+'<div><h3>フォルダ</h3><div class="row wrap" style="margin-top:7px">'+[...folders,''].map(f=>'<button class="chip" data-do="move:'+id+':'+f+'"'+pressed(s.folder===f)+'>'+(f||'未整理')+'</button>').join('')+'</div></div><div class="row wrap"><button data-do="stand:'+id+'">全画面で開く</button><button data-do="later:名前の変更">名前を変える</button><button data-do="later:ごみ箱">ごみ箱へ</button></div>');shade.dataset.id=id;
}
const linkSwitch=s=>'<label class="sw"><input type="checkbox" data-link="'+s.id+'"'+(s.link==='on'?' checked':'')+'><span><b>スマホと連携する</b><br><small>'+(s.kind==='compose'?'仕上がった音と譜面を送る。スマホが受け取るとクラウドから消える':'原譜と編集を、PC とスマホでそろえる。クラウドにも残る')+'</small></span></label>';
function sheet(html){delete shade.dataset.id;shade.innerHTML='<div class="sheet" role="dialog">'+html+'</div>';shade.hidden=false}
// ---- 同期と保存
function way(s){
 const v='第'+s.ver+'版';if(s.link==='off')return [['ok',s.kind==='compose'?'PC':'この端末','保存済み'],['','クラウド','送らない'],['',s.kind==='compose'?'スマホ':'PC','なし']];
 if(s.kind==='score')return s.cloud==='pc'?[['ok','この端末','保存済み'],['ok','クラウド','受付済み'],['ok','PC','保存済み']]:[['ok','この端末','保存済み'],['ok','クラウド','受付済み'],['now','PC','未保存　起動待ち']];
 return {gone:[['ok','PC',v+' 保存済み'],['ok','クラウド','渡して消去済み'],['ok','スマホ',v+' 保存済み']],wait:[['ok','PC',v+' 保存済み'],['ok','クラウド','受付済み　あと13日'],['now','スマホ','未受信　前の版は聴ける']],full:[['ok','PC',v+' 保存済み'],['bad','クラウド','送れていない'],['','スマホ','第20版のまま']],make:s.way}[s.cloud];
}
function sync(){
 const compose=V.kind==='compose',list=songs.filter(s=>s.kind===V.kind);
 body.innerHTML=topBar()+'<main class="sync"><h2>'+(compose?'作曲　PC からスマホへ':'譜面　PC とスマホでそろえる')+'</h2>'+(compose?'<section class="box"><label class="sw"><input type="checkbox" id="auto"'+(V.auto?' checked':'')+'><span><b>AI の作曲が終わったら自動で送る</b><br><small>連携している曲と、AI が新しく作った曲。途中の版と自分の編集は送らない</small></span></label><div class="row"><small class="grow">クラウドの置き場</small><small>186 / 200 MB</small></div><div class="meter"><i style="width:93%"></i></div><small>スマホが受け取るか14日たつと消える。PC の曲は消えない。</small><div class="row"><button data-do="finish">見本：AI の完成を再現</button></div></section>':'<p class="dim">クラウドの受付と、自宅 PC への保存を分けて表示します。</p>')+list.map(s=>'<article class="song"><div><b>'+esc(s.title)+'</b><small>'+esc(s.kind==='compose'?s.info:s.info)+'</small></div><div class="way">'+way(s).map(([c,t,x])=>'<div class="'+c+'"><b>'+t+'</b>'+x+'</div>').join('')+'</div><label class="sw"><input type="checkbox" data-link="'+s.id+'" aria-label="'+esc(s.title)+'を連携する"'+(s.link==='on'?' checked':'')+'></label>'+(s.cloud==='full'&&s.link==='on'?'<div class="why">置き場があと 9 MB 足りません。空くと自動で送り直します。<div class="row wrap" style="margin-top:6px"><button data-do="later:置き場の整理">置き場を整理</button><button data-do="retry:'+s.id+'">今すぐ送り直す</button></div></div>':'')+'</article>').join('')+'</main>'+tabs();
}
let steps=[];
function finish(){
 const s=songs[0];steps.forEach(clearTimeout);steps=[];s.link='on';if(!V.auto)return toast('自動で送る設定がオフなので、PC に保存するだけです');s.ver++;s.by='Claude が仕上げ　たった今';s.cloud='make';const v='第'+s.ver+'版',old='第'+(s.ver-1)+'版は聴ける';
 [['PC に保存しました',[['ok','PC',v+' 保存済み'],['','クラウド','これから送る'],['','スマホ',old]]],['クラウドへ送信中',[['ok','PC',v+' 保存済み'],['now','クラウド','送信中 60%'],['','スマホ',old]]],['クラウドが受付　スマホは未受信',[['ok','PC',v+' 保存済み'],['ok','クラウド','受付済み'],['now','スマホ','受信中']]],null].forEach((x,i)=>steps.push(setTimeout(()=>{if(x){s.step=x[0];s.way=x[1]}else{s.cloud='gone';toast('スマホに届き、クラウドから消えました')}if(V.screen==='sync'&&V.kind==='compose'){const y=$('.sync').scrollTop;sync();$('.sync').scrollTop=y}},i*1500)));
}
// ---- 曲の画面。作曲と譜面で同じもの
function openSong(id,full=false){stop();const s=songs.find(s=>s.id===id);Object.assign(V,{song:id,screen:'song',mode:'practice',full,hud:full,loop:null,follow:true,part:s.part??(phone()?'vln1':'score')});T.at=0;draw()}
const modes=()=>{const s=song();return [['practice','練習'],s.kind==='compose'?['compose','作曲']:['correct','校訂'],['write','書き込み']]};
const parts=()=>'<select id="part" aria-label="表示する楽譜">'+Object.keys(D().pages).filter(p=>!song().only||p===song().part).map(p=>'<option value="'+p+'"'+(p===V.part?' selected':'')+'>'+(p==='score'?'スコア':esc(D().parts.find(x=>x[0]===p)[1]))+'</option>').join('')+'</select>';
function draw(){
 app.classList.toggle('full',V.full&&V.screen==='song');app.classList.remove('calm');app.classList.toggle('fixing',fixing());
 if(V.screen==='shelf')return shelf();if(V.screen==='sync')return sync();
 P.leaves=[];const s=song(),[c,t]=state(s);
 body.innerHTML='<header class="top"><button data-do="shelf" aria-label="音楽棚へ">‹<span class="wide"> 棚</span></button><div class="name grow"><b class="ell">'+esc(s.title)+'</b><span class="link '+c+' wide">'+esc(t)+'</span></div><span class="wide">'+toneTag(s)+'</span><div class="seg wide">'+modes().map(([k,n])=>'<button data-do="mode:'+k+'"'+pressed(V.mode===k)+'>'+n+'</button>').join('')+'</div><span class="grow wide"></span>'+parts()+'<button data-do="full">全画面</button></header>'+(fixing()&&!V.full?'<div id="cbars"></div>':'')+'<div class="work"><div class="sheets"><div id="pager" tabindex="0" aria-label="楽譜"></div><button class="turn" style="left:8px" data-do="page:-1" aria-label="前のページ">‹</button><button class="turn" style="right:8px" data-do="page:1" aria-label="次のページ">›</button><button class="back prime" data-do="return" hidden>再生中の小節へ戻る</button><span class="where"></span>'+(V.full?'<div class="thin"><i></i></div><div class="hud" hidden></div>':'')+'</div>'+panel()+'</div><footer class="play"></footer><nav class="modes" aria-label="曲の表示">'+modes().map(([k,n])=>'<button data-do="mode:'+k+'"'+pressed(V.mode===k)+'>'+n+'</button>').join('')+'</nav>';
 player();hud();if(fixing()&&!V.full)fixDraw();pages();
}
function panel(){
 const s=song();if(V.mode==='practice')return '';
 if(V.mode==='compose')return '<aside class="panel">'+(phone()?'':'<div class="row wrap">'+['構成','スコア','打ち込み','ミキサー'].map(t=>'<button class="chip" data-do="later:'+t+'"'+pressed(t==='スコア')+'>'+t+'</button>').join('')+'</div><small>この4つは今の作曲画面のまま、ここへ移します。</small>')+'<div><h3>Claude への指示　<span class="bar-now"></span></h3><textarea id="order" style="margin-top:6px" placeholder="例　ホルンをもっと前へ"></textarea><div class="row"><span class="grow"></span><button class="prime" data-do="order">指示を残す</button></div></div><div><h3>版</h3>'+[[s.ver,s.by],[s.ver-1,'前の版']].map(([v,t],i)=>'<div class="ver"><span class="grow">第'+v+'版<br><small>'+esc(t)+'</small></span><button data-do="later:聴き比べ"'+(i?'':' disabled')+'>'+(i?'聴き比べる':'今の版')+'</button></div>').join('')+'</div></aside>';
 if(fixing())return V.full?'':'<aside class="panel fix"></aside>';
 if(V.mode==='correct'&&s.tone!=='ok')return '<aside class="panel"><h3>音の確認</h3>'+(s.tone==='check'?'<p class="dim">原譜と見比べます。押すとその小節へ移ります。</p>'+s.check.map(b=>'<div class="ver"><button class="grow" data-do="bar:'+b+'">第'+b+'小節</button><button class="prime" data-do="good:'+b+'">合っている</button></div>').join('')+'<small>原譜との並べ表示と、直す道具は今の校訂のものを使います（見本では省略）。</small>':'<p>'+esc(toneNote(s))+'</p><div>'+toneAct(s)+'</div>')+'</aside>';
 return '<aside class="panel"><h3>'+(V.mode==='write'?'書き込み':'校訂')+'</h3><p>'+(V.mode==='write'?'ペン・蛍光ペン・メモは今の道具のまま、ここへ出します。描いている間はスワイプで動きません。作曲の曲にも書けるようにします。':'今の校訂の道具と確認リストが、ここに入ります。')+'</p></aside>';
}
// ---- ページ。幅に合う組み方を選ぶ
let P={leaves:[],at:0};
function pages(){
 const box=$('#pager');if(!box)return;const w=box.clientWidth,h=box.clientHeight,every=D().pages[V.part],all=has()?every:{a4:every.a4},aspect=w/h;let best=null;
 for(const k in all)for(const two of [1,2]){if(two>1&&(k!=='a4'&&k!=='sp'||all[k].length<2||w<900))continue;const p=all[k][0],scale=Math.min((w-(phone()?0:110*!V.full))/(p.w*two),(h-(phone()?0:16))/p.h),fill=scale*scale*p.w*p.h*two/(w*h),cost=Math.abs(Math.log(p.w*two/p.h/aspect))+(phone()&&k==='a4'?2:0)-(two>1?.15:0)+(w>900&&k==='wide'?.9:0)+(k==='a4'&&h<800?.4:0);if(!best||cost<best.cost)best={k,two,cost,scale,fill}}
 const list=all[best.k],k=best.scale,r=Math.min(3,devicePixelRatio||1);P={list,k,two:best.two,leaves:[],at:0,busy:0};box.innerHTML='';
 for(let i=0;i<list.length;i+=best.two){const leaf=document.createElement('div');leaf.className='leaf';for(const p of list.slice(i,i+best.two)){const d=document.createElement('div');d.style.width=p.w*k+'px';d.style.height=p.h*k+'px';d.innerHTML='<canvas></canvas>';const c=d.firstChild;c.width=p.w*k*r;c.height=p.h*k*r;ink(c,p,k*r);d.page=p;if(song().tone==='check')for(const q of p.p)if(song().check.some(b=>b>=q[0]&&b<=q[1]))d.insertAdjacentHTML('beforeend','<i class="unsure" style="left:'+q[2]*k+'px;width:'+(q[3]-q[2])*k+'px;top:'+(q[4]-8)*k+'px;height:'+(q[5]-q[4]+16)*k+'px"></i>');leaf.append(d)}box.append(leaf);P.leaves.push(leaf)}
 box.onscroll=()=>{const at=Math.round(box.scrollLeft/box.clientWidth);if(at!==P.at){P.at=at;where()}};
 const hand=()=>{if(T.on){V.follow=false;back()}};box.ontouchmove=e=>{if(!P.x)P.x=e.touches[0].clientX;else if(Math.abs(e.touches[0].clientX-P.x)>14)hand()};box.ontouchstart=()=>P.x=0;box.onwheel=e=>{if(Math.abs(e.deltaX)>Math.abs(e.deltaY)&&Math.abs(e.deltaX)>4)hand()};
 // PC のマウスでも、つかんで送れるようにする
 let drag=null;box.onpointerdown=e=>{if(e.pointerType==='mouse')drag={x:e.clientX,moved:false}};box.onpointermove=e=>{if(drag&&Math.abs(e.clientX-drag.x)>8)drag.moved=true};box.onpointerup=e=>{if(drag?.moved&&Math.abs(e.clientX-drag.x)>50){turn(e.clientX<drag.x?1:-1);P.skip=performance.now()}drag=null};
 box.onclick=tapped;where();marks();place(true);
}
const where=()=>{const e=$('.where');if(e)e.textContent=(P.at+1)+' / '+P.leaves.length};
const back=()=>{const e=$('.back');if(e)e.hidden=V.follow||!T.on;if(!V.follow)app.classList.remove('calm')};
function go(i,quick){const box=$('#pager');i=Math.max(0,Math.min(P.leaves.length-1,i));box.scrollTo({left:i*box.clientWidth,behavior:quick||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})}
function turn(d){if(T.on){V.follow=false;back()}go(P.at+d)}
function find(tick){const s=D(),bar=barAt(tick);for(const [i,leaf] of P.leaves.entries())for(const d of leaf.children)for(const q of d.page.p)if(bar>=q[0]&&bar<=q[1]){const c=q[6],end=s.starts[q[1]];let j=0;while(j+2<c.length&&c[j+2]<=tick)j+=2;const a=c[j],b=c[j+2]??end,x=c[j+1]+((c[j+3]??q[3])-c[j+1])*Math.min(1,(tick-a)/(b-a));return {i,d,q,x,bar}}}
function tapped(e){
 if(P.skip&&performance.now()-P.skip<80)return;const box=$('#pager').getBoundingClientRect(),x=(e.clientX-box.left)/box.width;
 if(V.full){if(x<.26)return turn(-1);if(x>.74)return turn(1);V.hud=!V.hud;return hud()}
 if(app.classList.contains('calm')){wake();return}
 const d=e.target.closest('.leaf>div');if(!d||!has())return;const r=d.getBoundingClientRect(),px=(e.clientX-r.left)/P.k,py=(e.clientY-r.top)/P.k;let hit=null,near=1e9;
 for(const q of d.page.p){if(px<q[2]||px>q[3])continue;const v=py<q[4]?q[4]-py:py>q[5]?py-q[5]:0;if(v<near&&v<30){near=v;hit=q}}if(!hit)return;
 if(fixing())return pickNote(d,hit,px);
 const tick=D().starts[hit[0]-1];V.follow=true;if(V.loop?.wait){const bar=hit[0];V.loop=V.loop.from==null?{wait:true,from:bar}:{from:Math.min(V.loop.from,bar),to:Math.max(V.loop.from,hit[1])};if(!V.loop.wait)seek(tickSec(D().starts[V.loop.from-1]));player();return place(true)}
 seek(tickSec(tick));if(!T.on&&pick.tap==='play')play();
}
// ---- 再生。状態はここだけに置き、最後の操作が必ず勝つ
const T={on:false,at:0,ctx:null,from:0,run:null,timer:0};
const tickSec=t=>{const s=D();let i=s.starts.findLastIndex(x=>x<=t);i=Math.min(i,s.sec.length-2);return s.sec[i]+(s.sec[i+1]-s.sec[i])*(t-s.starts[i])/(s.starts[i+1]-s.starts[i])},secTick=x=>{const s=D();let i=Math.max(0,Math.min(s.sec.length-2,s.sec.findLastIndex(v=>v<=x)));return s.starts[i]+(s.starts[i+1]-s.starts[i])*(x-s.sec[i])/(s.sec[i+1]-s.sec[i])};
const barAt=t=>Math.min(D().bars,Math.max(1,D().starts.findLastIndex(x=>x<=t)+1)),length=()=>D().sec.at(-1),now=()=>T.on?Math.min(length(),T.at+Math.max(0,T.ctx.currentTime-T.from)*V.speed):T.at;
function halt(){clearInterval(T.timer);if(T.run){const {gain,osc}=T.run,t=T.ctx.currentTime;gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(gain.gain.value,t);gain.gain.linearRampToValueAtTime(0,t+.02);for(const o of osc)try{o.stop(t+.03)}catch{}T.run=null}}
function begin(){
 halt();const C=T.ctx??=new (window.AudioContext||window.webkitAudioContext)();C.resume();const gain=C.createGain();gain.gain.value=.5;const lim=C.createDynamicsCompressor();gain.connect(lim).connect(C.destination);
 const run=T.run={gain,osc:new Set()},notes=D().notes,mine=V.part==='score'?null:V.part,list=Object.entries(notes).filter(([id])=>!song().only||id===song().part).flatMap(([id,l])=>{const own=pick.mix==='parts'&&id===mine,v=own?{normal:1,up:2.4,mute:0}[V.mine]:1;return v?l.map(n=>[n[0],n[1],n[2],v]):[]}).sort((a,b)=>a[0]-b[0]);
 T.from=C.currentTime+.04;const at=T.at,z=V.speed;let i=list.findIndex(n=>n[0]>=at-.01);if(i<0)i=list.length;
 const fill=()=>{if(T.run!==run)return;const to=at+(C.currentTime-T.from+.35)*z;while(i<list.length&&list[i][0]<to){const [s,d,m,v]=list[i++],t=Math.max(C.currentTime,T.from+(s-at)/z),len=Math.max(.07,d/z),o=C.createOscillator(),g=C.createGain();o.type=m<55?'triangle':'sine';o.frequency.value=440*2**((m-69)/12);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.09*v,t+.012);g.gain.setTargetAtTime(.045*v,t+.03,.25);g.gain.setTargetAtTime(0,t+len,.04);o.connect(g).connect(gain);o.start(t);o.stop(t+len+.25);run.osc.add(o);o.onended=()=>run.osc.delete(o)}};
 fill();T.timer=setInterval(fill,90);
}
function play(){if(!D()||!has())return;if(T.at>=length()-.05)T.at=0;T.on=true;V.follow=true;begin();player();hud();loopFrame();calm()}
function stop(){if(T.on){T.at=now();T.on=false}halt();clearTimeout(calm.t);app.classList.remove('calm');if(V.screen==='song'&&$('.play')){player();hud();place()}}
function seek(x){if(!has())return;T.at=Math.max(0,Math.min(length()-.05,x));if(T.on)begin();place(true)}
const jump=d=>{V.follow=true;if(V.sound==='light'){const b=barAt(secTick(now()+.03));seek(tickSec(D().starts[Math.max(0,Math.min(D().bars-1,b-1+d))]))}else seek(now()+d*10)},sect=d=>{V.follow=true;const b=barAt(secTick(now()+.03)),l=D().sections.map(s=>s[0]),to=d>0?l.find(x=>x>b)??D().bars:l.findLast(x=>x<b)??1;seek(tickSec(D().starts[to-1]))};
function loopFrame(){cancelAnimationFrame(T.f);if(!T.on||V.screen!=='song')return;const n=now(),l=V.loop;if(l?.to&&n>=D().sec[l.to]-.01){seek(D().sec[l.from-1])}else if(n>=length()-.05){stop();T.at=0;place(true);return}place();T.f=requestAnimationFrame(loopFrame)}
function calm(){clearTimeout(calm.t);if(V.sound==='final'&&T.on&&!V.full)calm.t=setTimeout(()=>{if(T.on&&V.follow&&V.mode==='practice')app.classList.add('calm'),refit()},3000)}
function wake(){app.classList.remove('calm');refit();calm()}
function refit(){pages()}
let last='';
function place(force){
 if(V.screen!=='song'||!P.leaves.length||!has())return;const n=now(),tick=secTick(n),f=find(tick);if(!f)return;
 let cur=$('.cur'),bar=$('.bar');if(!cur||cur.parentNode!==f.d){cur?.remove();bar?.remove();f.d.insertAdjacentHTML('beforeend','<i class="bar"></i><i class="cur"></i>');cur=$('.cur');bar=$('.bar');last=''}
 const k=P.k,q=f.q;cur.style.transform='translate('+f.x*k+'px,'+(q[4]-7)*k+'px)';cur.style.height=(q[5]-q[4]+14)*k+'px';const key=q[0]+'/'+k;if(last!==key){last=key;Object.assign(bar.style,{left:q[2]*k+'px',width:(q[3]-q[2])*k+'px',top:(q[4]-8)*k+'px',height:(q[5]-q[4]+16)*k+'px'})}
 if(V.follow&&f.i!==P.want){P.want=f.i;go(f.i,force&&!T.on)}else if(force&&V.follow&&f.i!==P.at)go(f.i);
 const text=time(n)+'　第'+f.bar+'小節',e=$('.now');if(e&&e.textContent!==text){e.textContent=text;const r=$('#seek');if(r&&!r.held)r.value=n;const b=$('.bar-now');if(b)b.textContent='第'+f.bar+'小節'}const th=$('.thin i');if(th)th.style.width=n/length()*100+'%';back();
}
function player(){
 const el=$('.play');if(!el)return;const s=song(),light=V.sound==='light',l=V.loop,notice='<div class="notice">'+(has()?'':toneTag(s))+'<span class="grow">'+esc(toneNote(s)??'')+'</span>'+toneAct(s)+'</div>';
 if(!has()){el.innerHTML=notice;return}
 el.innerHTML=(s.tone==='check'&&V.mode!=='correct'?notice:'')+'<div class="line"><span class="now"></span><input id="seek" type="range" min="0" max="'+length()+'" step=".05" aria-label="再生位置" value="'+now()+'"><span>'+time(length())+'</span></div><div class="keys"><button data-do="sect:-1" aria-label="前の区間">⏮</button><button data-do="jump:-1">'+(light?'−1小節':'−10秒')+'</button><button class="big prime" data-do="play" aria-label="'+(T.on?'停止':'再生')+'">'+(T.on?'■':'▶')+'</button><button data-do="jump:1">'+(light?'＋1小節':'＋10秒')+'</button><button data-do="sect:1" aria-label="次の区間">⏭</button></div><div class="extra"><div class="seg" aria-label="音">'+[['light','軽い音'],['final','仕上げの音']].map(([k,t])=>'<button data-do="sound:'+k+'"'+pressed(V.sound===k)+'>'+t+'</button>').join('')+'</div>'+(light?'<button data-do="speed" aria-label="速さ">速さ '+Math.round(V.speed*100)+'%</button><button data-do="loop"'+pressed(l)+'>'+(!l?'くり返し':l.wait?l.from==null?'始めの小節を押す':'終わりの小節を押す':l.from+'〜'+l.to+'小節 ×')+'</button>'+(pick.mix==='parts'&&V.part!=='score'&&!s.only?'<button data-do="mine"'+pressed(V.mine!=='normal')+'>自分の音 '+{normal:'ふつう',up:'大きく',mute:'消す'}[V.mine]+'</button>':''):'<small>再生中は操作を隠します。画面を押すと出ます</small>')+(s.only?'<small class="own">'+esc(toneNote({...s,tone:'ok'}))+'</small>':'')+(s.kind==='score'?'<button data-do="sign:playMore">再生の設定</button>':'')+'</div>';
 last='';if(fixing()&&!V.full&&$('#cbars'))fixDraw();place();
}
function hud(){const h=$('.hud');if(!h)return;h.hidden=!V.hud;if(V.hud)h.innerHTML=(!has()?'<div class="row wrap">'+toneTag(song())+toneAct(song())+'</div>':'<div class="row"><button data-do="jump:-1">'+(V.sound==='light'?'−1小節':'−10秒')+'</button><button class="prime" data-do="play" style="min-width:84px">'+(T.on?'■ 停止':'▶ 再生')+'</button><button data-do="jump:1">'+(V.sound==='light'?'＋1小節':'＋10秒')+'</button></div>')+'<div class="row">'+parts()+'<button data-do="unfull">全画面を終わる</button></div><small style="color:#cfc8ba;text-align:center">左右の端か、スワイプでページ移動。中央で操作を隠す</small>'}
// ---- 決めたい点
function ask(){
 const two=(key,a,b)=>'<div class="two">'+[a,b].map(([v,t,x])=>'<button data-do="pick:'+key+':'+v+'"'+pressed(pick[key]===v)+'>'+t+'<small>'+x+'</small></button>').join('')+'</div>';
 sheet('<div class="row"><h2 class="grow">決めたい点</h2><button data-do="shut">画面で試す</button></div><p class="dim">選ぶと見本がすぐ変わります。A がこちらの提案です。</p><div class="pick" style="border:0;padding:0"><h3>1　スマホの「作曲／譜面」の場所</h3>'+two('tabs',['top','A　上','PC と同じ場所。下は棚・同期・設定'],['bottom','B　下','親指で届く。PC とは場所が違う'])+'</div><div class="pick"><h3>2　止まっているときに小節を押したら</h3>'+two('tap',['move','A　位置だけ移る','▶ を押すまで鳴らない'],['play','B　すぐ鳴る','今のスマホ版と同じ'])+'</div><div class="pick"><h3>3　軽い音で「自分の音」を変えられるか</h3>'+two('mix',['whole','A　全体の音だけ','約0.5MB／分（見積もり）'],['parts','B　消す・大きくする','約1.8MB／分（見積もり）。「自分の音」が出る'])+'</div>');
}
// ---- 操作
const acts={...fixActs,
 prepare,request,cancel(id){waits[id]?.forEach(clearTimeout);toneTo(songs.find(s=>s.id===id),{tone:'none'});toast('依頼を取り消しました')},
 confirm(id){shade.hidden=true;if(V.song!==id||V.screen!=='song')openSong(id);V.full=false;V.mode='correct';F.tab='check';F.panel=true;draw();acts.bar(song().check[0])},
 bar(b){V.follow=true;P.want=-1;if(fixing()){F.check=+b;F.range=null;F.sel=Math.max(0,notes().findIndex(n=>n.bar>=+b))}seek(tickSec(D().starts[b-1]));if(fixing())refresh()},
 good(b){const s=song();s.check=s.check.filter(x=>x!==+b);if(!s.check.length){s.tone='ok';toast('確認が終わりました。安心して練習に使えます')}draw();if(s.check.length)acts.bar(s.check[0])},
 kind(k){V.kind=k;if(V.screen==='song')V.screen='shelf';V.folder='all';draw()},shelf(){stop();V.full=false;V.screen='shelf';draw()},sync(){stop();V.screen='sync';draw()},
 folder(f){V.folder=f;shelf()},filter(f){V.filter=f;shelf()},card:organize,shut(){shade.hidden=true;if(V.screen==='song'){player()}else draw()},
 move(id,f){songs.find(s=>s.id===id).folder=f;organize(id)},newfolder(){toast('名前を付けてフォルダを作ります（見本では省略）')},open:id=>openSong(id),stand(id){shade.hidden=true;openSong(id,true)},
 mode(m){if(V.mode===m&&phone())m='practice';V.mode=m;const at=now();void at;draw()},full(){V.full=V.hud=true;draw()},unfull(){V.full=false;draw()},page:d=>turn(+d),return(){V.follow=true;P.want=-1;place(true);calm()},
 play(){T.on?stop():play()},jump:d=>jump(+d),sect:d=>sect(+d),sound(k){const was=T.on;if(was)T.at=now();V.sound=k;if(k==='final'){V.speed=1;V.loop=null}if(was)begin();player();calm()},
 speed(){const l=[1,.9,.8,.7,.6,.5],was=now();T.at=was;V.speed=l[(l.indexOf(V.speed)+1)%l.length];if(T.on)begin();player()},loop(){V.loop=V.loop?null:{wait:true};player()},mine(){T.at=now();V.mine={normal:'up',up:'mute',mute:'normal'}[V.mine];if(T.on)begin();player()},
 order(){const e=$('#order');if(!e.value.trim())return toast('指示を書いてください');e.value='';toast('この端末に保存しました。PC に届くと知らせます')},finish,retry(){toast('まだ置き場が足りません。空くと自動で送り直します')},
 pick(k,v){pick[k]=v;if(k==='mix')V.mine='normal';draw();ask()},later:t=>toast('「'+t+'」は、この見本では省略しています')};
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(!b){if(e.target===shade)acts.shut();return}const [op,...a]=b.dataset.do.split(':');acts[op](...a);if(['jump','sect'].includes(op))calm()});
document.addEventListener('input',e=>{const t=e.target;if(t.id==='word'){V.word=t.value.trim();cards()}if(t.id==='seek'){t.held=true;$('.now').textContent=time(+t.value)+'　第'+barAt(secTick(+t.value))+'小節'}});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='seek'){t.held=false;V.follow=true;seek(+t.value);calm()}if(t.id==='auto')V.auto=t.checked;if(t.id==='part'){V.part=t.value;V.follow=true;if(T.on){T.at=now();begin()}P.want=-1;draw()}
 if(t.dataset.link){const s=songs.find(s=>s.id===t.dataset.link);s.link=t.checked?'on':'off';if(t.checked&&!s.cloud)s.cloud='wait';if(V.screen==='sync')sync();else{cards();organize(s.id)}}});
document.addEventListener('keydown',e=>{if(V.screen!=='song'||e.target.matches('input,textarea,select')||!shade.hidden)return;if(fixing()){const op={ArrowRight:'step:1',ArrowLeft:'step:-1',ArrowUp:'semi:1',ArrowDown:'semi:-1'}[e.key]??((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'?e.shiftKey?'redo':'undo':null);if(op){e.preventDefault();return sign(op)}if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();return turn(e.key==='PageUp'?-1:1)}}if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();turn(e.key==='ArrowRight'?1:-1)}if(e.key===' '&&!e.target.matches('button')){e.preventDefault();acts.play()}if(e.key==='Escape'&&V.full)acts.unfull()});
$('#ask').onclick=ask;$('#narrow').onclick=e=>{const on=$('#hold').classList.toggle('phone');e.target.textContent=on?'PC 幅で見る':'スマホ幅で見る';e.target.setAttribute('aria-pressed',on)};
let size='';new ResizeObserver(()=>{const n=app.clientWidth+'x'+app.clientHeight;if(n===size)return;const was=size;size=n;if(!was)return;clearTimeout(size.t);if(document.activeElement?.matches('textarea,input'))return;draw()}).observe(app);
draw();
