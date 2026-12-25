// 「聴く」 on the phone: the finished sound with its score, and requests written
// without stopping it. The music is never edited here. Works without a line.
import {barOf,clock,settle} from './engine-notation.mjs';
import {register} from './engine-library.mjs';
import {esc,score} from './compose-view.mjs';
import {signedIn} from './sync.mjs';
import {askAgain,cancelNote,forget,forgetOlder,notes,onChange,openSound,pieces,sizeText,status,sync,writeNote} from './listen-store.mjs';
const quick=['もっと静かに','もっと前へ','もっと大きく','つなぎをなめらかに','もっとゆっくり','もっと速く','音を減らして','厚くして','ここは好き'];
const stateText={device:'この端末に保存',cloud:'クラウドが受付',pc:'PC に届いた',done:'済み',cancelled:'取り消し済み'};
const store={get(k,d){try{return JSON.parse(localStorage.getItem('kanade-listen-'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('kanade-listen-'+k,JSON.stringify(v))}catch{}}};
let root,db,leave,S=null,view={},off,frame,toastTimer;const audio=new Audio();audio.preload='auto';
const $=s=>root.querySelector(s),time=t=>(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0');
const toast=t=>{const el=$('.toast');if(!el)return;clearTimeout(toastTimer);el.textContent=t;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,3200)},fail=e=>toast(e.message||'処理できませんでした');
const guard=f=>async(...a)=>{try{await f(...a)}catch(e){fail(e)}};
export const inspect=()=>({S,audio,status});
export async function openListen(database,back){
 root=document.getElementById('listen');db=database;leave=back;document.body.classList.add('composing');root.hidden=false;
 if(!root.dataset.ready){
   root.dataset.ready=1;root.addEventListener('click',guard(press));root.addEventListener('input',typed);root.addEventListener('change',guard(picked));
   addEventListener('resize',()=>{if(!root.hidden&&S){clearTimeout(openListen.t);openListen.t=setTimeout(draw,120)}});
   audio.onplay=()=>{if(!loading&&!audio.paused)want=true;playState();tick()};audio.onpause=()=>{if(!audio.ended&&!loading&&audio.paused)want=false;playState();tick()};audio.onended=()=>{want=false;playState();store.set('at:'+S?.row.piece,0)};
   // The thumb was let go outside, or the finger was taken away by the system.
   for(const k of ['pointerup','pointercancel','touchend','touchcancel'])addEventListener(k,()=>{if(dragging!=null)setTimeout(letGo,60)},true);audio.onerror=()=>S&&audio.src&&toast('この音を再生できません');
   audio.ontimeupdate=()=>{if(document.hidden)place()};
 }
 theme();off?.();off=onChange(()=>refresh().catch(()=>{}));sync(db);
 if(S)return draw();await home();
}
function close(){run(false);opened++;remember();leaves.clear();off?.();off=null;S=null;root.hidden=true;root.textContent='';document.body.classList.remove('composing');leave()}
const dark=()=>store.get('dark',matchMedia('(prefers-color-scheme: dark)').matches),theme=()=>root.classList.toggle('dark',dark());
async function refresh(){if(root.hidden)return;if(!S)return home();S.notes=await notes(db,S.row.piece);const row=(await pieces(db)).find(r=>r.piece===S.row.piece);if(row&&!row.gone)S.latest=row;noteList();newer()}
// ---- The list of pieces
async function home(){
 const rows=await pieces(db),asks=await notes(db),there=status.cloud?.sounds??[],here=rows.filter(r=>!r.gone).sort((a,b)=>b.at.localeCompare(a.at)),missing=[...there.map(s=>({...s,cloud:true})),...rows.filter(r=>r.gone&&!there.some(s=>s.piece===r.piece))].filter(s=>!here.some(r=>r.piece===s.piece));
 const used=here.reduce((n,r)=>n+r.size+(r.older?.size??0),0),free=await navigator.storage?.estimate?.().catch(()=>null);if(S||root.hidden)return;const top=$('.lhome')?.scrollTop??0;
 const busy=p=>status.busy.has(p)?'<progress max="1" value="'+status.busy.get(p)+'" aria-label="受け取り中"></progress>':'';
 const waits=p=>{const l=asks.filter(n=>n.piece===p&&n.kind!=='send'),w=l.filter(n=>!['done','cancelled'].includes(n.state)).length,d=l.filter(n=>n.state==='done'&&!n.read).length;return (d?'<b class="new">返事 '+d+'件</b>　':'')+(w?'指示 '+w+'件':'')},wished=p=>asks.some(n=>n.piece===p&&n.kind==='send');
 const again=p=>wished(p)?'<small>PC に頼みました。PC の奏が開くと送られます</small>':'<button data-l="again:'+p+'">PC に頼む</button>';
 root.innerHTML='<header class="ltop"><button data-l="close" aria-label="棚へ戻る">‹ 棚</button><b class="grow">作曲した曲を聴く</b><button data-l="dark" aria-label="明るさを切り替える">'+(dark()?'☀':'☾')+'</button></header><main class="lhome">'+
   (status.error?'<p class="bad">'+esc(status.error)+'</p>':!signedIn()?'<p class="dim">ログインしていません。端末にある曲は聴けます。新しい曲の受け取りと指示の送信には、「設定」→「保存と同期」でログインしてください。</p>':'')+
   (here.map(r=>'<section class="lcard"><button class="open" data-l="open:'+r.piece+'"><b>'+esc(r.title)+'</b><small>第'+r.version+'版　'+time(r.seconds)+'　'+sizeText(r.size)+(r.fresh?'　<i>新着</i>':'')+(r.words?'<br>'+esc(r.words):'')+'</small><small>'+waits(r.piece)+'</small></button>'+busy(r.piece)+'<div class="row"><small class="grow">圏外でも聴けます</small>'+again(r.piece)+'<button data-l="forget:'+r.piece+'">'+(view.sure===r.piece?'本当に消す':'端末から消す')+'</button></div>'+(r.older?'<div class="row"><small class="grow">前の版（第'+r.older.version+'版）も保存　'+sizeText(r.older.size)+'</small><button data-l="older:'+r.piece+'">前の版を消す</button></div>':'')+'</section>').join('')||'<p>まだ曲がありません。PC の奏の「作曲」→「スマホへ」で送ると、ここに届きます。</p>')+
   missing.map(s=>'<section class="lcard off"><b>'+esc(s.title)+'</b><small>第'+s.version+'版　'+time(s.seconds)+(s.cloud&&s.state==='ready'?'　'+sizeText(s.size)+'　クラウドにあります（あと'+Math.max(0,Math.ceil((s.until-status.cloud.now)/86400000))+'日）':s.state==='open'?'　PC が送信中':'　クラウドにはもうありません')+'</small>'+busy(s.piece)+'<div class="row">'+(s.cloud&&s.state==='ready'?'<button class="prime" data-l="fetch:'+s.piece+'">受け取る</button>':again(s.piece))+'</div></section>').join('')+
   '<h3>容量</h3><p class="dim">この端末　'+sizeText(used)+(free?.quota?'（使える残り 約'+sizeText(Math.max(0,free.quota-free.usage))+'）':'')+(status.cloud?'<br>クラウドの置き場　'+sizeText(status.cloud.used)+' / '+sizeText(status.cloud.limits.total):'')+'</p><label class="row"><input type="checkbox" data-l="auto"'+(localStorage.getItem('kanade-listen-auto')==='off'?'':' checked')+'>届いた曲を自動で受け取る（1分あたり約1.2MB）</label></main><div class="toast" role="status" hidden></div>';
 $('.lhome').scrollTop=top;
}
// ---- One piece
async function open(piece,older=false,at){
 const mine=++opened,late=()=>mine!==opened,row=(await pieces(db)).find(r=>r.piece===piece),got=await openSound(db,piece,older);if(late())return false;register(got.music.mine??[]);const P=settle(got.music);
 if(row.fresh){row.fresh=false;const {io}=await import('./storage.mjs');await io(db,(s,f,t)=>t.put(row,['listen',piece]))}
 const keep=S?.row.piece===piece?S:null,url=URL.createObjectURL(got.audio);if(S?.url)URL.revokeObjectURL(S.url);
 S={row,latest:row,older,version:got.version,piece:P,sec:clock(P),url,layout:keep?.layout??store.get('layout','full'),part:P.parts.some(p=>p.id===keep?.part)?keep.part:P.parts.find(p=>p.id===store.get('part:'+piece,''))?.id??P.parts[0].id,sel:new Set(),bar:1,span:2,step:5040,sounding:true,tool:'look',at:0,notes:await notes(db,piece),sheet:keep?.sheet??null};
 leaves.clear();loading=true;dragging=null;S.at=at??Math.min(P.end-1,store.get('at:'+piece,0));
 audio.src=url;const begin=S.sec(S.at);try{await new Promise((ok,no)=>{audio.onloadedmetadata=ok;audio.addEventListener('error',()=>no(Error('この音を再生できません')),{once:true})})}catch(e){if(late())return false;throw e}finally{if(!late())loading=false}if(late())return false;audio.currentTime=begin;
 await document.fonts?.load?.('20px Bravura').catch(()=>{});
 if('mediaSession' in navigator){
   const m=navigator.mediaSession,on=(k,f)=>{try{m.setActionHandler(k,f)}catch{}};m.metadata=new MediaMetadata({title:P.title,artist:'第'+got.version+'版',album:'奏　作曲',artwork:[{src:'kanade-512.png',sizes:'512x512',type:'image/png'}]});
   on('play',()=>run(true));on('pause',()=>run(false));on('stop',()=>run(false));on('seekbackward',()=>jump(-10));on('seekforward',()=>jump(10));on('previoustrack',()=>section(-1));on('nexttrack',()=>section(1));on('seekto',e=>{audio.currentTime=e.seekTime;place()});
 }
 if(late())return false;draw();return true;
}
// ---- Playing. What the listener last asked for is kept here and nowhere else.
let want=false,loading=false,opened=0,dragging=null,pressed={at:-1e9,on:false},shown={on:false,before:false,at:0};
/** Play or stop. The last call wins; a start that was overtaken says nothing. */
function run(on){
 want=on;if(on)audio.play().then(()=>{if(!want)audio.pause()},e=>{if(want&&e.name!=='AbortError'){want=false;playState();fail(e)}});else audio.pause();
 playState();
}
/** The button. Taps that waited behind a busy screen all meant what the button
 *  showed at that moment, so the second one does not start the music again. */
function toggle(e){
 const now=performance.now(),same=now-pressed.at<90,saw=e.timeStamp>0&&e.timeStamp<shown.at?shown.before:shown.on;
 const on=same?pressed.on:!saw;pressed={at:now,on};if(on!==want||on===audio.paused)run(on);
}
function letGo(){if(dragging==null||!S)return;const t=dragging;dragging=null;audio.currentTime=t;place();remember()}
const remember=()=>{if(S)store.set('at:'+S.row.piece,S.at)};
const seek=tick=>{dragging=null;S.at=Math.max(0,Math.min(S.piece.end-1,Math.round(tick)));audio.currentTime=S.sec(S.at);place();remember()};
const jump=d=>{dragging=null;audio.currentTime=Math.max(0,Math.min(audio.duration-.1,audio.currentTime+d));place();remember()};
const section=d=>{const P=S.piece,now=S.at,list=P.sections.map(s=>P.starts[s.from]);if(!list.length)return jump(d*30);seek(d>0?list.find(t=>t>now+100)??P.end-1:list.findLast(t=>t<now-10080)??0)};
const tickAt=t=>{let lo=0,hi=S.piece.end;for(let i=0;i<26;i++){const m=(lo+hi)/2;if(S.sec(m)<t)lo=m;else hi=m}return Math.min(S.piece.end-1,lo)};
function draw(){
 const P=S.piece;if(!$('.lview'))root.innerHTML='<header class="ltop"></header><div class="lnew" hidden></div><main class="lview" tabindex="-1"></main><section class="lnotes" hidden></section><section class="lsheet" hidden></section><nav class="lsec" aria-label="区間"></nav><footer class="lplay"></footer><div class="toast" role="status" hidden></div>';
 $('.ltop').innerHTML='<button data-l="home" aria-label="曲の一覧へ">‹</button><div class="grow lname"><b>'+esc(P.title)+'</b><small>第'+S.version+'版'+(S.older?'（前の版）':'')+'</small></div>'+(S.latest.older?'<button data-l="compare" aria-pressed="'+S.older+'">'+(S.older?'新しい版':'前の版')+'</button>':'')+'<button data-l="layout">'+(S.layout==='full'?'パート譜':'スコア譜')+'</button><button data-l="dark" aria-label="明るさを切り替える">'+(dark()?'☀':'☾')+'</button>';
 $('.lsec').innerHTML=(S.layout==='part'?'<select data-l="part" aria-label="楽器">'+P.parts.map(p=>'<option value="'+p.id+'"'+(p.id===S.part?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select>':'')+P.sections.map(s=>'<button data-l="bar:'+s.from+'">'+esc(s.name)+'<small> '+s.from+'</small></button>').join('');
 $('.lplay').innerHTML='<div class="lseek"><span class="lnow"></span><input type="range" min="0" step=".1" max="'+(S.sec(P.end))+'" aria-label="再生位置"><span>'+time(S.sec(P.end))+'</span></div><div class="lkeys"><button data-l="prev" aria-label="前の区間">⏮</button><button data-l="back" aria-label="10秒戻す">−10</button><button class="big" data-l="play"></button><button data-l="on" aria-label="10秒進める">＋10</button><button class="write" data-l="write">✎ ここに指示</button><button data-l="list" class="count"></button></div>';
 paint();place();playState();noteList();newer();sheet();
}
/** Only the staves. The score screen of 作曲 draws them; here a tap means: go there.
 *  A drawn page is kept, and the next one is made ready, so that a turn while the
 *  music plays costs nothing. Three at most: a phone has little room for pictures. */
const leaves={list:new Map(),clear(){clearTimeout(this.soon);for(const l of this.list.values())this.free(l);this.list.clear()},free(l){for(const c of l.box.querySelectorAll('canvas'))c.width=c.height=0;l.box.remove()}};
function leaf(bar){
 const v=$('.lview'),P=S.piece,key=[S.row.piece,S.version,S.layout,S.part,S.span,bar,v.clientWidth,devicePixelRatio].join();let l=leaves.list.get(key);
 if(l){leaves.list.delete(key);leaves.list.set(key,l);return l}
 // The page is drawn into a box of its own; what it asks of the view is passed on.
 const box=document.createElement('div');box.className='lleaf';Object.defineProperties(box,{clientWidth:{value:v.clientWidth},clientHeight:{get:()=>v.clientHeight},scrollTop:{get:()=>v.scrollTop}});box.scrollTo=o=>v.scrollTo(o);
 let gone=null;const r=score(box,{...S,bar},{heard:()=>true,part:()=>{},seek:t=>gone=t,pick:(id,n)=>gone=n.at}),c=box.querySelector('canvas'),ask=c.onpointerdown;c.onpointerdown=null;
 c.onclick=e=>{gone=null;ask(e);if(gone==null)return;const b=barOf(P,gone);if(S.sheet){S.sheet.from=S.sheet.to=b;S.sheet.section=null;keepDraft();sheet();return}seek(P.starts[b])};
 leaves.list.set(key,l={box,follow:r.x});while(leaves.list.size>3){const [k,old]=leaves.list.entries().next().value;leaves.list.delete(k);leaves.free(old)}return l;
}
function paint(){
 const v=$('.lview'),y=v.scrollTop,P=S.piece;S.span=innerWidth>1000?6:innerWidth>680?4:2;if(S.layout==='full')S.bar=Math.floor((barOf(P,S.at)-1)/S.span)*S.span+1;else S.bar=1;
 const l=leaf(S.bar);if(v.firstChild!==l.box||v.childNodes.length>1)v.replaceChildren(l.box);
 S.follow=l.follow;v.scrollTop=S.layout==='full'?y:0;S.follow(S.at,true);
 clearTimeout(leaves.soon);const s=S,next=S.bar+S.span;if(S.layout==='full'&&next<=P.bars)leaves.soon=setTimeout(()=>{if(s===S&&!root.hidden&&S.layout==='full'&&$('.lview'))leaf(next)},350);
}
function place(){
 if(!S||loading)return;const t=dragging??audio.currentTime;S.at=tickAt(t+.02);const b=barOf(S.piece,S.at);
 if(!document.hidden&&$('.lview')){if(S.layout==='full'&&(b<S.bar||b>=S.bar+S.span))paint();else S.follow?.(S.at,true)}
 const now=$('.lnow');if(now){const text=time(t)+'　'+b+'小節';if(now.textContent!==text){now.textContent=text;if(dragging==null)$('.lseek input').value=t;for(const el of root.querySelectorAll('.lsec button')){const s=S.piece.sections.find(s=>s.from===+el.dataset.l.slice(4)),on=s&&b>=s.from&&b<=s.to;if(on&&!el.classList.contains('on'))el.scrollIntoView({block:'nearest',inline:'nearest'});el.classList.toggle('on',!!on)}}}
}
function tick(){cancelAnimationFrame(frame);place();if(S&&!audio.paused)frame=requestAnimationFrame(tick)}
function playState(){
 const b=$('.big');if(b){b.textContent=want?'❚❚':'▶';b.setAttribute('aria-label',want?'一時停止':'再生')}
 // A tap made before the new face was on the screen was meant for the old one.
 if(shown.on!==want){const s=shown={on:want,before:shown.on,at:Infinity};requestAnimationFrame(()=>setTimeout(()=>s.at=performance.now()))}
 if('mediaSession' in navigator){navigator.mediaSession.playbackState=audio.paused?'paused':'playing';try{navigator.mediaSession.setPositionState({duration:audio.duration,position:audio.currentTime,playbackRate:1})}catch{}}if(audio.paused)remember()}
function newer(){const el=$('.lnew');if(!el||!S)return;const more=S.latest.id!==S.row.id;el.hidden=!more;if(more)el.innerHTML='第'+S.latest.version+'版が届きました　<button data-l="swap">聴く</button>'}
// ---- Writing. What is typed is kept at every key, and the sound goes on.
const keepDraft=()=>store.set('draft:'+S.row.piece,S.sheet?.text||S.sheet?.id?{...S.sheet,shown:false}:null);
function write(n){const b=barOf(S.piece,S.at);S.sheet=n??{...(store.get('draft:'+S.row.piece,null)??{text:'',parts:[]}),...(store.get('draft:'+S.row.piece,null)?{}:{from:b,to:b,section:null}),heard:S.version};S.listed=false;keepDraft();noteList();sheet();$('.lsheet textarea').focus({preventScroll:true})}
const where=n=>(n.section?n.section+'　':'')+(n.from?n.from===n.to?'第'+n.from+'小節':'第'+n.from+'〜'+n.to+'小節':n.section?'':'曲全体');
function sheet(){
 const el=$('.lsheet'),n=S.sheet;if(!el)return;el.hidden=!n;root.classList.toggle('writing',!!n);if(!n)return;const P=S.piece,now=P.sections.find(s=>S.at>=P.starts[s.from]&&S.at<P.starts[Math.min(P.bars,s.to)+1]),focus=document.activeElement?.matches?.('.lsheet textarea'),pos=$('.lsheet textarea')?.selectionStart,more=el.querySelector('details')?.open;
 el.innerHTML='<div class="row"><b class="grow">'+esc(where(n))+'</b><button data-l="hide">あとで</button><button class="prime" data-l="save">'+(n.id?'書き直す':'保存')+'</button></div><div class="chips"><button data-l="here">ここ</button><button data-l="from:-1" aria-label="始まりを1小節前へ">◂ 前へ</button><button data-l="to:1" aria-label="終わりを1小節後ろへ">後ろへ ▸</button>'+(now?'<button data-l="sect:'+now.from+'">'+esc(now.name)+'</button>':'')+'<button data-l="all">曲全体</button></div><textarea maxlength="1000" rows="2" placeholder="例　ホルンをもっと前へ。最後は静かに" aria-label="指示">'+esc(n.text)+'</textarea><div class="chips">'+quick.map((q,i)=>'<button data-l="quick:'+i+'">'+q+'</button>').join('')+'</div><details'+(more?' open':'')+'><summary>楽器を選ぶ'+(n.parts?.length?'（'+n.parts.length+'）':'（指定なし）')+'</summary><div class="chips">'+P.parts.map(p=>'<button data-l="who:'+p.id+'" aria-pressed="'+!!n.parts?.includes(p.id)+'" class="'+(n.parts?.includes(p.id)?'on':'')+'">'+esc(p.name)+'</button>').join('')+'</div></details>';
 if(focus){const t=$('.lsheet textarea');t.focus({preventScroll:true});t.setSelectionRange(pos,pos)}
}
function noteList(){
 const el=$('.lnotes'),list=(S?.notes??[]).filter(n=>n.kind!=='send'),b=$('.count');if(b){const d=list.filter(n=>n.state==='done'&&!n.read).length;b.innerHTML='指示 '+list.length+(d?' <i>'+d+'</i>':'')}
 if(!el)return;el.hidden=!S.listed;if(!S.listed)return;
 el.innerHTML='<div class="row"><b class="grow">この曲への指示</b><button data-l="list">閉じる</button></div>'+([...list].reverse().map(n=>'<article class="lnote '+n.state+'"><button class="go" data-l="go:'+n.id+'"><b>'+esc(where(n))+(n.parts?.length?'　'+esc(n.parts.map(id=>S.piece.parts.find(p=>p.id===id)?.name??id).join('、')):'')+'</b><span>'+esc(n.text)+'</span></button><small>'+(n.cancel?'取り消し中　':'')+(n.error?'<b class="bad">'+esc(n.error)+'</b>':stateText[n.state])+'　第'+n.heard+'版を聴いて</small>'+(n.reply?'<p class="reply">'+esc(n.reply)+(n.version?'<br><small>第'+n.version+'版'+(S.latest.version>=n.version?'　この端末で聴けます':'　音は PC で準備中')+'</small>':'')+'</p>':'')+(n.state==='done'&&n.doneRev<n.rev?'<p class="bad">書き直しは間に合いませんでした。</p><button data-l="renew:'+n.id+'">新しい指示として送る</button>':'')+'<div class="row">'+(n.state==='done'?'<button data-l="gone:'+n.id+'">一覧から消す</button>':n.cancel?'':'<button data-l="edit:'+n.id+'">書き直す</button><button data-l="gone:'+n.id+'">取り消す</button>')+'</div></article>').join('')||'<p class="dim">まだありません。「✎ ここに指示」で書けます。</p>');
}
function typed(e){
 if(e.target.matches('.lsheet textarea')){S.sheet.text=e.target.value;keepDraft()}
 if(e.target.matches('.lseek input')){dragging=+e.target.value;place()}
}
async function picked(e){
 if(e.target.matches('.lseek input')){dragging=+e.target.value;return letGo()}
 const op=e.target.dataset.l;if(op==='auto'){localStorage.setItem('kanade-listen-auto',e.target.checked?'on':'off');if(e.target.checked)sync(db)}
 if(op==='part'){S.part=e.target.value;store.set('part:'+S.row.piece,S.part);paint()}
}
async function press(e){
 const b=e.target.closest('[data-l]');if(!b||b.localName==='select'||b.localName==='input')return;const [op,...rest]=b.dataset.l.split(':'),v=rest.join(':'),n=S?.sheet;
 if(op==='close')return close();if(op==='dark'){store.set('dark',!dark());theme();return S?draw():home()}
 if(op==='open')return open(v);if(op==='fetch')return sync(db,v);
 if(op==='forget'){if(view.sure!==v){view.sure=v;return home()}view.sure=null;await forget(db,v);return home()}
 if(op==='older'){await forgetOlder(db,v);return home()}
 if(op==='again'){const row=[...await pieces(db),...status.cloud?.sounds??[]].find(r=>r.piece===v);await askAgain(db,row);return home()}
 if(!S)return;
 if(op==='home'){run(false);opened++;remember();leaves.clear();keepDraft();S=null;return home()}
 if(op==='play')return toggle(e);
 if(op==='back')return jump(-10);if(op==='on')return jump(10);if(op==='prev')return section(-1);
 if(op==='bar')return seek(S.piece.starts[+v]);
 if(op==='layout'){S.layout=S.layout==='full'?'part':'full';store.set('layout',S.layout);return draw()}
 if(op==='compare'||op==='swap'){const on=want,bar=barOf(S.piece,S.at),part=S.at-S.piece.starts[bar];if(!await open(S.row.piece,op==='compare'?!S.older:false,undefined))return;if(op==='compare'||on)seek(Math.min(S.piece.end-1,(S.piece.starts[bar]??0)+part));if(want)run(true);return}
 if(op==='write')return write();
 if(op==='list'){S.listed=!S.listed;if(S.listed){for(const x of S.notes)if(x.state==='done'&&!x.read){const {io}=await import('./storage.mjs');await io(db,(s,f,t)=>t.put({...x,read:true},['listen-note',x.id]))}S.sheet=null;sheet()}noteList();return}
 if(op==='go'){const x=S.notes.find(x=>x.id===v);if(x?.from)seek(S.piece.starts[Math.min(S.piece.bars,x.from)]);return}
 if(op==='edit'){const x=S.notes.find(x=>x.id===v);return write({id:x.id,text:x.text,from:x.from,to:x.to,section:x.section,parts:x.parts??[],heard:S.version})}
 if(op==='renew'){const x=S.notes.find(x=>x.id===v);await writeNote(db,{piece:x.piece,kind:'note',text:x.text,from:x.from,to:x.to,section:x.section,parts:x.parts,heard:S.version});await cancelNote(db,v);return refresh()}
 if(op==='gone'){await cancelNote(db,v);return refresh()}
 if(!n)return;
 if(op==='hide'){keepDraft();S.sheet=null;return sheet()}
 const P=S.piece,at=barOf(P,S.at);
 if(op==='here')Object.assign(n,{from:at,to:at,section:null});
 if(op==='from')Object.assign(n,{from:Math.max(1,(n.from??at)-1),to:n.to??at,section:null});
 if(op==='to')Object.assign(n,{from:n.from??at,to:Math.min(P.bars,(n.to??at)+1),section:null});
 if(op==='sect'){const s=P.sections.find(s=>s.from===+v);Object.assign(n,{from:s.from,to:Math.min(P.bars,s.to),section:s.name})}
 if(op==='all')Object.assign(n,{from:null,to:null,section:null});
 if(op==='quick')n.text=(n.text.trim()?n.text.trim().replace(/[。、]?$/,'。'):'')+quick[+v];
 if(op==='who')n.parts=n.parts?.includes(v)?n.parts.filter(p=>p!==v):[...n.parts??[],v];
 if(op==='save'){
   if(!n.text.trim())return toast('指示を書いてください');const {id,text,from,to,section:name,parts,heard}=n;
   await writeNote(db,{...(id?{id}:{}),piece:S.row.piece,kind:'note',text:text.trim(),from,to,section:name,parts,heard});S.sheet=null;keepDraft();sheet();await refresh();return toast('この端末に保存しました。'+(navigator.onLine&&signedIn()?'':'つながったら送ります。'));
 }
 keepDraft();sheet();
}
