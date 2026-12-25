// 画面案15　1曲にいくつでも付けられるタグ。保存も通信もしない。
'use strict';
const $=(s,r=document)=>r.querySelector(s),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),app=$('#app'),body=$('#body'),shade=$('#shade');
// よみは、ひらがな・カタカナ・漢字のどれで探しても見つかるように持つ
const base='冬の演奏会:ふゆ 夏の合宿:なつ 吹奏楽:すいそうがく 映画音楽:えいが バンド:ばんど 室内楽:しつないがく 練習中:れんしゅう 本番近い:ほんばん アンコール候補:あんこーる 静かな曲:しずか 速い曲:はやい 金管が主役:きんかん 弦だけ:げん 朝に聴く:あさ 作業用:さぎょう 初見用:しょけん 苦手な所あり:にがて 完成:かんせい 作りかけ:つくり 直したい:なおし お気に入り:おきに 3拍子:さんびょうし 短調:たんちょう マーチ:まーち バラード:ばらーど 友だちと:とも 文化祭:ぶんか 春の演奏会:はる トロンボーン:とろんぼーん ソロあり:そろ'.split(' ').map(s=>s.split(':'));
const yomi=new Map(base),names=()=>[...yomi.keys()];
const titles='夜明けの艦隊,午後の高速道路,雨のネオン,丘の上の行進,水面のスケッチ,風の小径,遠い灯り,石畳の街,星をかぞえて,青い回廊,雪どけの朝,港の祭り,ひとりの窓辺,砂の城,森の時計,帰り道'.split(',');
let seed=11;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const songs=['compose','score'].flatMap(kind=>titles.map((t,i)=>({id:kind[0]+i,kind,title:t,info:kind==='compose'?'第'+(1+i%7)+'版　'+(1+i%4)+':'+String(10+i*3).slice(-2):['Violin I','Horn','Trombone','Violoncello'][i%4]+'・'+(32+i*4)+'小節',tags:names().filter((_,k)=>rnd()<(k<6?.3:.09)),link:['on','off','on','need'][i%4]})));
const links={on:'連携している',off:'連携していない',need:'途中・要対応'};
const recent=['練習中','冬の演奏会','直したい'],pins=new Set(['練習中','冬の演奏会']);
const V={kind:'compose',word:'',on:[],not:[],pickMode:false,picked:new Set(),sheet:null,q:'',how:'all',auto:'keep',link:''};
const toast=t=>{const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,2600)};
const mine=()=>songs.filter(s=>s.kind===V.kind),count=t=>mine().filter(s=>s.tags.includes(t)).length,hit=s=>(!V.link||(V.link==='on'?s.link!=='off':s.link===V.link))&&(!V.on.length||(V.how==='all'?V.on.every(t=>s.tags.includes(t)):V.on.some(t=>s.tags.includes(t))))&&!V.not.some(t=>s.tags.includes(t));
const seen=()=>mine().filter(s=>hit(s)&&(s.title+s.info+s.tags.join()).includes(V.word));
/** いま選べば1曲以上残るか。0曲になる組み合わせは薄くする */
const left=t=>V.how==='all'?mine().filter(s=>hit(s)&&s.tags.includes(t)).length:count(t);
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)),match=(t,q)=>!q||norm(t).includes(norm(q))||norm(yomi.get(t)).includes(norm(q));
const byUse=l=>[...l].sort((a,b)=>(pins.has(b)-pins.has(a))||count(b)-count(a)||yomi.get(a).localeCompare(yomi.get(b),'ja'));
const chip=(t,op,{on=false,not=false,n,off=false}={})=>'<button class="chip'+(not?' not':'')+(pins.has(t)&&!on?' pin':'')+'" data-do="'+op+':'+esc(t)+'" aria-pressed="'+on+'"'+(off?' disabled':'')+'>'+esc(t)+(n==null?'':'<small>'+n+'</small>')+'</button>';
function draw(){
 const b=document.activeElement?.id==='word';
 body.innerHTML='<header class="top"><span class="seal">奏</span><div class="seg">'+[['compose','作曲'],['score','譜面']].map(([k,t])=>'<button data-do="kind:'+k+'" aria-pressed="'+(V.kind===k)+'">'+t+'</button>').join('')+'</div><span class="grow wide"></span><button class="wide" data-do="none">音楽棚</button><button class="wide" data-do="none">同期と保存</button><button class="wide" data-do="none">設定</button></header><div class="head"><div class="row"><input id="word" type="search" placeholder="曲名・タグで探す" aria-label="棚を探す" value="'+esc(V.word)+'"><button data-do="pickMode">'+(V.pickMode?'やめる':'選ぶ')+'</button></div><div class="bar"></div></div><main class="list"></main><nav class="nav"><button>音楽棚</button><button data-do="none">同期と保存</button><button data-do="none">設定</button></nav>';
 list();if(b){const w=$('#word');w.focus();w.setSelectionRange(99,99)}
}
function bar(){
 const box=$('.bar');box.innerHTML='<button class="chip all" data-do="filter" aria-label="タグと連携で絞り込む">絞り込み ▾</button>'+(V.link?'<button class="chip" data-do="link:'+V.link+'" aria-pressed="true">'+links[V.link]+'</button>':'')+V.on.map(t=>chip(t,'toggle',{on:true})).join('')+V.not.map(t=>chip(t,'toggle',{not:true})).join('')+(V.on.length+V.not.length||V.link?'<button class="chip" data-do="clear">解除</button>':'');
 // 入るだけ、よく使う順に足す。入らない分は「タグ」の中にある
 for(const t of byUse(names().filter(t=>!V.on.includes(t)&&!V.not.includes(t)&&left(t)))){box.insertAdjacentHTML('beforeend',chip(t,'toggle',{n:left(t)}));if(box.scrollWidth>box.clientWidth){box.lastChild.remove();break}}
}
function list(){
 bar();const l=seen();$('.list').innerHTML='<small>'+l.length+' 曲</small><div class="cards" style="margin-top:7px">'+l.map(s=>'<article class="card '+s.kind+(V.picked.has(s.id)?' picked':'')+'" data-do="'+(V.pickMode?'pick:'+s.id:'none')+'"><b>'+esc(s.title)+'</b><small>'+esc(s.info)+'</small><div class="row"><div class="mini grow">'+s.tags.slice(0,2).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+(s.tags.length>2?'<small>＋'+(s.tags.length-2)+'</small>':'')+(s.tags.length?'':'<small>タグなし</small>')+'</div>'+(V.pickMode?'<b>'+(V.picked.has(s.id)?'✓':'○')+'</b>':'<button class="edit" data-do="song:'+s.id+'">タグ</button>')+'</div></article>').join('')+'</div>';
 $('.pickbar')?.remove();if(V.pickMode)body.insertAdjacentHTML('beforeend','<div class="pickbar"><b class="grow">'+V.picked.size+' 曲を選択</b><button data-do="pickAll">すべて</button><button class="prime" data-do="bulk"'+(V.picked.size?'':' disabled')+'>タグを付ける</button></div>');
}
// ---- 1枚の欄。絞り込み・1曲・まとめて、の3つで同じ形
const targets=()=>V.sheet.songs.map(id=>songs.find(s=>s.id===id));
const stateOf=t=>{const l=targets(),n=l.filter(s=>s.tags.includes(t)).length;return n===l.length?'on':n?'some':'off'};
function sheet(){
 const f=V.sheet.type==='filter',m=V.sheet.type==='manage',q=V.q.trim(),all=names().filter(t=>match(t,q)),exact=names().some(t=>norm(t)===norm(q));
 const mark=t=>f?chip(t,'mark',{on:V.on.includes(t),not:V.not.includes(t),n:V.on.includes(t)||V.not.includes(t)?count(t):left(t),off:!V.on.includes(t)&&!V.not.includes(t)&&!left(t)}):(()=>{const s=stateOf(t);return '<button class="chip'+(pins.has(t)&&s!=='on'?' pin':'')+'" data-do="mark:'+esc(t)+'" aria-pressed="'+(s==='on')+'">'+(s==='some'?'一部　':'')+esc(t)+'</button>'})();
 const sect=(t,l)=>l.length?'<section class="sect"><h3>'+t+'</h3><div class="cloud">'+l.map(mark).join('')+'</div></section>':'';
 const chosen=f?[...V.on,...V.not]:names().filter(t=>stateOf(t)!=='off'),none=f?all.filter(t=>!chosen.includes(t)&&!left(t)):[],rest=t=>!chosen.includes(t)&&!none.includes(t);
 let inside;
 if(m)inside=byUse(all).map(t=>V.ren===t?'<div class="line"><input class="grow" id="ren" aria-label="新しい名前" value="'+esc(t)+'"><button class="prime" data-do="renamed:'+esc(t)+'">決める</button><button data-do="rename:">やめる</button></div><small>すでにある名前にすると、1つにまとまります。</small>':'<div class="line"><span class="grow">'+esc(t)+'　<small>'+songs.filter(s=>s.tags.includes(t)).length+' 曲</small></span><button data-do="pin:'+esc(t)+'">'+(pins.has(t)?'★ 固定中':'☆ 固定')+'</button><button data-do="rename:'+esc(t)+'">名前</button><button data-do="drop:'+esc(t)+'">'+(V.sure===t?'本当になくす':'なくす')+'</button></div>').join('');
 else if(q)inside=(!f&&!exact?'<button class="prime" data-do="make">＋「'+esc(q)+'」を新しく作って付ける</button>':'')+(all.length?sect('見つかったタグ '+all.length,byUse(all)):f?'<p class="dim">「'+esc(q)+'」に合うタグはありません。</p>':'');
 else{
   const rows='あかさたなはまやらわ',row=t=>{const c=yomi.get(t)[0].normalize('NFD')[0];return [...rows].findLast(r=>r<=c)??'他'},top=byUse(all.filter(rest)).slice(0,8),groups=Map.groupBy(all.filter(t=>rest(t)&&!top.includes(t)).sort((a,b)=>yomi.get(a).localeCompare(yomi.get(b),'ja')),row);
   inside=(f?'<section class="sect"><h3>スマホとの連携</h3><div class="cloud">'+Object.entries(links).map(([k,t])=>'<button class="chip" data-do="link:'+k+'" aria-pressed="'+(V.link===k)+'">'+t+'</button>').join('')+'</div></section>':sect('最近使った',recent.filter(t=>yomi.has(t)&&rest(t))))+sect('よく使う',top.filter(t=>f||!recent.includes(t)))+[...rows,'他'].filter(r=>groups.has(r)).map(r=>sect(r+(r==='他'?'':'行'),groups.get(r))).join('')+(none.length?'<p class="dim">いま選んでも0曲になるタグ '+none.length+'個は隠しています。名前で探すと出ます。</p>':'');
 }
 const title=f?'絞り込み':m?'タグの整理':V.sheet.type==='bulk'?targets().length+' 曲にタグを付ける':targets()[0].title,old=$('.sheet>div')?.scrollTop??0,focus=document.activeElement?.id==='q',pos=$('#q')?.selectionStart;
 shade.innerHTML='<div class="sheet" role="dialog"><header><div class="row"><h2 class="grow">'+esc(title)+'</h2>'+(m?'':'<button data-do="manage">整理</button>')+'<button data-do="shut">閉じる</button></div><input id="q" type="search" placeholder="'+(f||m?'タグを探す（よみでも）':'タグを探す、または新しく作る')+'" aria-label="タグを探す" value="'+esc(V.q)+'">'+(chosen.length&&!m?'<div class="on-row">'+chosen.map(mark).join('')+'</div>':'')+'</header><div>'+inside+'</div>'+(f?'<footer><span class="grow">'+(V.how==='all'?'選んだタグを<b>全部</b>持つ曲':'選んだタグの<b>どれか</b>を持つ曲')+'<br><small>もう一度押すと「除く」</small></span><button data-do="clear">解除</button><button class="prime" data-do="shut">'+seen().length+' 曲を見る</button></footer>':'')+'</div>';
 shade.hidden=false;$('.sheet>div').scrollTop=old;if(focus){const e=$('#q');e.focus();e.setSelectionRange(pos,pos)}
}
const again=()=>{list();if(!shade.hidden&&V.sheet)sheet()};
const cycle=t=>{if(V.on.includes(t)){V.on=V.on.filter(x=>x!==t);V.not.push(t)}else if(V.not.includes(t))V.not=V.not.filter(x=>x!==t);else V.on.push(t)};
const use=t=>{const i=recent.indexOf(t);if(i>=0)recent.splice(i,1);recent.unshift(t);recent.length=Math.min(6,recent.length)};
const open=(type,ids=[])=>{V.q='';V.sheet={type,songs:ids};sheet();$('.sheet>div').scrollTop=0};
const acts={
 kind(k){V.kind=k;V.picked.clear();draw()},none(){},filter:()=>open('filter'),song:id=>open('song',[id]),bulk:()=>open('bulk',[...V.picked]),manage(){V.back=V.sheet;V.q='';V.sheet={type:'manage',songs:[]};sheet()},
 // 棚の上で押したときは、付ける・外すだけ。「除く」は欄の中で
 toggle(t){if(V.on.includes(t))V.on=V.on.filter(x=>x!==t);else if(V.not.includes(t))V.not=V.not.filter(x=>x!==t);else V.on.push(t);list()},
 mark(t){if(V.sheet.type==='filter')cycle(t);else{const add=stateOf(t)!=='on';for(const s of targets())s.tags=add?[...new Set([...s.tags,t])]:s.tags.filter(x=>x!==t);if(add)use(t)}again()},
 make(){const t=V.q.trim().slice(0,30);yomi.set(t,t);for(const s of targets())s.tags.push(t);use(t);V.q='';again();toast('「'+t+'」を作って付けました')},
 link(k){V.link=V.link===k?'':k;again()},clear(){V.on=[];V.not=[];V.link='';again()},shut(){if(V.sheet?.type==='manage'&&V.back){V.sheet=V.back;V.back=null;V.q='';return sheet()}shade.hidden=true;V.sheet=null;list()},
 pickMode(){V.pickMode=!V.pickMode;V.picked.clear();draw()},pick(id){V.picked.has(id)?V.picked.delete(id):V.picked.add(id);const y=$('.list').scrollTop;list();$('.list').scrollTop=y},pickAll(){const l=seen();if(l.every(s=>V.picked.has(s.id)))V.picked.clear();else for(const s of l)V.picked.add(s.id);list()},
 pin(t){pins.has(t)?pins.delete(t):pins.add(t);again()},rename(t){V.ren=t;V.sure='';sheet();const e=$('#ren');if(e){e.focus();e.select()}},renamed(t){const n=$('#ren').value.trim().slice(0,30);V.ren='';if(!n||n===t)return sheet();const join=yomi.has(n);if(!join)yomi.set(n,n);yomi.delete(t);for(const s of songs)if(s.tags.includes(t))s.tags=[...new Set(s.tags.map(x=>x===t?n:x))];for(const k of ['on','not'])V[k]=[...new Set(V[k].map(x=>x===t?n:x))];if(pins.delete(t))pins.add(n);again();toast(join?'「'+n+'」にまとめました':'名前を変えました')},
 drop(t){if(V.sure!==t){V.sure=t;return sheet()}V.sure='';toast('「'+t+'」をなくしました。曲は残っています');yomi.delete(t);pins.delete(t);for(const s of songs)s.tags=s.tags.filter(x=>x!==t);V.on=V.on.filter(x=>x!==t);V.not=V.not.filter(x=>x!==t);again()},
 how(v){V.how=v;list();ask()}
};
function ask(){V.sheet=null;const two=(op,now,a)=>'<div class="two">'+a.map(([v,t,x])=>'<button data-do="'+op+':'+v+'" aria-pressed="'+(now===v)+'">'+t+'<small>'+x+'</small></button>').join('')+'</div>';shade.innerHTML='<div class="sheet"><header><div class="row"><h2 class="grow">決めたい点</h2><button data-do="shut">画面で試す</button></div></header><div><div class="pick" style="border:0;padding:0"><h3>1　タグを2つ選んだとき</h3>'+two('how',V.how,[['all','A　全部を持つ曲','選ぶほど絞られる（提案）'],['any','B　どれかを持つ曲','選ぶほど増える']])+'</div><div class="pick"><h3>2　今の「演奏会・ジャンル・楽器」の欄</h3>'+two('auto',V.auto,[['keep','A　今のまま残す','曲の情報として別に持つ（提案）'],['tag','B　タグに変える','3つの欄をなくし、タグだけにする']])+'</div></div></div>';shade.hidden=false}
acts.auto=v=>{V.auto=v;ask()};
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(!b){if(e.target===shade)acts.shut();return}const [op,...a]=b.dataset.do.split(':');acts[op](a.join(':'))});
document.addEventListener('input',e=>{if(e.target.id==='word'){V.word=e.target.value;list()}if(e.target.id==='q'){V.q=e.target.value;sheet()}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='ren'&&!e.isComposing)return acts.renamed(V.ren);if(e.key==='Enter'&&e.target.id==='q'&&!e.isComposing){const q=V.q.trim(),t=names().find(t=>norm(t)===norm(q));if(!q||V.sheet.type==='manage')return;if(t){acts.mark(t);V.q='';sheet()}else if(V.sheet.type!=='filter')acts.make()}if(e.key==='Escape'&&!shade.hidden)acts.shut()});
$('#ask').onclick=ask;$('#narrow').onclick=e=>{const on=$('#hold').classList.toggle('phone');e.target.textContent=on?'PC 幅で見る':'スマホ幅で見る'};
$('#many').onclick=e=>{const a='赤:あか 青:あお 白:しろ 黒:くろ 春:はる 夏:なつ 秋:あき 冬:ふゆ 朝:あさ 夜:よる'.split(' ').map(s=>s.split(':')),z='の曲集 の練習 の本番 の候補 の課題 のまとめ の思い出 の録音 の宿題'.split(' ');for(const [n,y] of a)for(const k of z){yomi.set(n+k,y);for(const s of songs)if(rnd()<.03)s.tags.push(n+k)}e.target.disabled=true;e.target.textContent='タグ '+yomi.size+'個';again()};
let size='';new ResizeObserver(()=>{const n=app.clientWidth;if(n!==size){size=n;if($('.bar'))bar()}}).observe(app);draw();
