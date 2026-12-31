// A piece of 作曲 on the phone, opened from the shelf. 練習: the finished sound with
// its score. 作曲: requests written without stopping it, and what came of them.
// The music is never edited here. Works without a line.
import {barOf,clock,settle} from './engine-notation.mjs';
import {register} from './engine-library.mjs';
import {barsKept,barsSelect,esc,keepBars,keepRows,rowsKept} from './compose-view.mjs';
import {createSheet} from './sheet.mjs';
import {besideOf,clearOf} from './sheet-room.mjs';
import {planChoice} from './sheet-choice.mjs';
import {onPenKey} from './pen.mjs';
import {typing} from './text-box.mjs';
import {standPower} from './reader.mjs';
import {signedIn} from './sync.mjs';
import {pageTurns} from './pages.mjs';
import {lightLimit,lightPlayer} from './light-player.mjs';
import {dropText,fresh,giveHome,inkAct,inkBar,mayTurn,openInk,penTool,pickBand,writeText} from './piece-ink.mjs';
import {markAt,markText,markWord,marksOf} from './marks.mjs';
import {inkStatus,onInk} from './ink-share.mjs';
import {apartRate,apartSize,maxApart} from './sound-parcel.mjs';
import {createPaper} from './print-paper.mjs';
import {dropPrint,pictureOf,printHere} from './print-store.mjs';
import {formOf} from './print-map.mjs';
import {askAgain,askPaper,cancelNote,notes,onChange,openSound,pieces,status,sync,writeNote} from './listen-store.mjs';
const quick=['もっと静かに','もっと前へ','もっと大きく','つなぎをなめらかに','もっとゆっくり','もっと速く','音を減らして','厚くして','ここは好き'];
const stateText={device:'この端末に保存',cloud:'クラウドが受付',pc:'PC に届いた',done:'済み',cancelled:'取り消し済み'};
const store={get(k,d){try{return JSON.parse(localStorage.getItem('kanade-listen-'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('kanade-listen-'+k,JSON.stringify(v))}catch{}}};
let root,db,leave,S=null,off,frame,toastTimer;const audio=new Audio();audio.preload='auto';
const $=s=>root.querySelector(s),time=t=>(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0');
const toast=t=>{const el=$('.toast');if(!el)return;clearTimeout(toastTimer);el.textContent=t;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,3200)},fail=e=>toast(e.message||'処理できませんでした');
const guard=f=>async(...a)=>{try{await f(...a)}catch(e){fail(e)}};
// Two ways to hear the same piece, with one face. 仕上げの音: the file as it is,
// also with the screen locked. 軽い音: unpacked here, for practising.
const finished={kind:'final',play:()=>audio.play(),pause:()=>audio.pause(),get paused(){return audio.paused},get time(){return audio.currentTime},set time(t){audio.currentTime=t},get duration(){return audio.duration}};
const light=lightPlayer({onchange:what=>{if(out!==light)return;if(what==='ended'){want=false;store.set('at:'+S?.row.piece,0)}if(what==='pause'&&!swapping)want=false;playState();tick()}});
let out=finished,swapping=false;
export const inspect=()=>({S,audio,status,out,light,sheet:sheetOf.now,choice});
/** go: come here from the player, at this bar. Where one practised last stays known. */
export async function openListen(database,back,piece,go){
 root=document.getElementById('listen');db=database;leave=back;document.body.classList.add('composing');root.hidden=false;
 if(!root.dataset.ready){
   root.dataset.ready=1;root.addEventListener('click',guard(press));root.addEventListener('input',typed);root.addEventListener('change',guard(picked));
   addEventListener('resize',()=>{if(!root.hidden&&S){clearTimeout(openListen.t);openListen.t=setTimeout(resized,120)}});
   document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!root.hidden&&S?.full)standPower(true,false)});
   document.addEventListener('keydown',e=>{if(root.hidden||!S||e.target.closest?.('input,textarea,select,dialog,.tab-box'))return;const d={PageUp:-1,PageDown:1,ArrowLeft:-1,ArrowRight:1}[e.key];if(d){e.preventDefault();turnPage(d)}else if(e.key==='Escape'&&S.listed)unlist();else if(e.key==='Escape'&&S.full&&!choice.cutting)setFull(false)});
   audio.onplay=()=>{if(out!==finished)return;if(!loading&&!audio.paused)want=true;playState();tick()};audio.onpause=()=>{if(out!==finished)return;if(!audio.ended&&!loading&&audio.paused)want=false;playState();tick()};audio.onended=()=>{if(out!==finished)return;want=false;playState();store.set('at:'+S?.row.piece,0)};
   // The thumb was let go outside, or the finger was taken away by the system.
   for(const k of ['pointerup','pointercancel','touchend','touchcancel'])addEventListener(k,()=>{if(dragging!=null)setTimeout(letGo,60)},true);audio.onerror=()=>S&&audio.src&&toast('この音を再生できません');
   audio.ontimeupdate=()=>{if(document.hidden&&out===finished)place()};
   // A tap on the bare page only brings the controls back: it must not press one that appears under the finger.
   for(const k of ['pointerdown','keydown'])root.addEventListener(k,()=>{if(!root.classList.contains('calm'))wake()},true);
   root.addEventListener('click',e=>{if(root.classList.contains('calm')){e.stopPropagation();wake()}},true);
 }
 theme();off?.();off=onChange(()=>refresh().catch(()=>{}));sync(db);
 // Nothing of the piece before may be seen or heard while this one loads.
 root.innerHTML='<header class="ltop"><button data-l="close" aria-label="音楽棚へ戻る">‹</button><b class="grow" role="status">開いています…</b></header>';
 try{await open(piece);if(go&&S?.row.piece===piece)arrive(go)}catch(e){close();throw e}
}
function arrive({bar,loop}){
 const P=S.piece,prev=S.at,b=Math.max(1,Math.min(P.bars,bar));
 if(loop&&canLight()){if(out!==light){out=light;light.load().catch(()=>{})}const [from,to]=[loop[0],Math.min(P.bars,loop[1])];S.loop={from,to};light.loop([S.sec(P.starts[from]),S.sec(P.starts[to+1]??P.end)])}
 S.guest=true;S.at=P.starts[b];out.time=S.sec(S.at);S.free=null;S.from=barOf(P,prev)===b?null:{at:prev,bar:b};draw();
}
function fromBar(){const el=$('.lfrom');if(!el)return;el.hidden=!S.from;if(S.from)el.innerHTML='<span class="grow">プレイヤーの '+S.from.bar+' 小節目から</span><button data-l="before">前の練習位置　'+barOf(S.piece,S.from.at)+'小節へ</button><button data-l="stay" aria-label="この知らせを閉じる">×</button>'}
function close(){pickBand(null);run(false);light.set([]);S?.paper?.close();dropText(S?.writing);choice.close();if(S?.full)standPower(false);root.classList.remove('full','hud','calm');opened++;remember();sheetOf.clear();off?.();off=null;S=null;root.hidden=true;root.textContent='';document.body.classList.remove('composing');leave()}
const dark=()=>store.get('dark',matchMedia('(prefers-color-scheme: dark)').matches),theme=()=>root.classList.toggle('dark',dark());
async function refresh(){if(root.hidden||!S)return;S.notes=await notes(db,S.row.piece);pick();const row=(await pieces(db)).find(r=>r.piece===S.row.piece);if(row&&!row.gone)S.latest=row;noteList();newer();wish()}
// ---- One piece
async function open(piece,older=false,at){
 const mine=++opened,late=()=>mine!==opened,row=(await pieces(db)).find(r=>r.piece===piece),got=await openSound(db,piece,older);if(late())return false;
 const going=want;swapping=true;light.pause();light.set(got.apart?.tracks??[got.audio]);swapping=false;want=going;register(got.music.mine??[]);const P=settle(got.music);
 if(row.fresh){row.fresh=false;const {io}=await import('./storage.mjs');await io(db,(s,f,t)=>t.put(row,['listen',piece]))}
 const keep=S?.row.piece===piece?S:null,url=URL.createObjectURL(got.audio);if(S?.url)URL.revokeObjectURL(S.url);
 S={row,latest:row,older,version:got.version,piece:P,sec:clock(P),url,layout:keep?.layout??store.get('layout','full'),part:P.parts.some(p=>p.id===keep?.part)?keep.part:P.parts.find(p=>p.id===store.get('part:'+piece,''))?.id??P.parts[0].id,sel:new Set(),bar:1,span:2,step:5040,steady:rowsKept(),mixing:false,trims:{},tool:'look',at:0,notes:await notes(db,piece),ink:await openInk(db,piece),writing:null,sheet:keep?.sheet??null,apart:got.apart?.parts??[],levels:{},speed:1,loop:null,picking:null,audio:got.audio};
 readTrims();light.speed(1);light.loop(null);out=canLight()&&store.get('sound','light')==='light'?light:finished;
 keep?.paper?.close();S.paper=null;S.face='typed';
 // The print belongs to the bars of one version. For another one it is not shown.
 const print=older?null:await printHere(db,piece).catch(()=>null);if(late())return false;
 if(print&&(!print.map||print.form===formOf(P))){S.paper=createPaper({data:print,picture:(n,k)=>pictureOf(db,piece,n,k),touched:()=>place(),seek:(b,bars)=>{if(S.loop?.wait)return setLoop(b);if(S.sheet){S.sheet.from=S.sheet.to=b;S.sheet.section=null;keepDraft();return sheet()}seek(P.starts[b]);if(bars.length>1)toast('第'+b+'小節　'+bars.length+'回弾くうちの '+(bars.indexOf(b)+1)+'回目')}});S.face=store.get('face','typed')}
 S.free=null;S.full=keep?.full??false;dropText(keep?.writing);choice.close();sheetOf.clear();loading=true;dragging=null;S.at=at??Math.min(P.end-1,store.get('at:'+piece,0));
 audio.src=url;const begin=S.sec(S.at);try{await new Promise((ok,no)=>{audio.onloadedmetadata=ok;audio.addEventListener('error',()=>no(Error('この音を再生できません')),{once:true})})}catch(e){if(late())return false;throw e}finally{if(!late())loading=false}if(late())return false;out.time=begin;if(out===light)light.load().catch(()=>{});
 await document.fonts?.load?.('20px Bravura').catch(()=>{});
 if('mediaSession' in navigator){
   const m=navigator.mediaSession,on=(k,f)=>{try{m.setActionHandler(k,f)}catch{}};m.metadata=new MediaMetadata({title:P.title,artist:'第'+got.version+'版',album:'奏　作曲',artwork:[{src:'kanade-512.png',sizes:'512x512',type:'image/png'}]});
   on('play',()=>run(true));on('pause',()=>run(false));on('stop',()=>run(false));on('seekbackward',()=>jump(-10));on('seekforward',()=>jump(10));on('previoustrack',()=>section(-1));on('nexttrack',()=>section(1));on('seekto',e=>{out.time=e.seekTime;place()});
 }
 if(late())return false;draw();return true;
}
// ---- Playing. What the listener last asked for is kept here and nowhere else.
let want=false,loading=false,opened=0,dragging=null,pressed={at:-1e9,on:false},shown={on:false,before:false,at:0};
/** Play or stop. The last call wins; a start that was overtaken says nothing. */
function run(on){
 want=on;if(on&&S)S.guest=false;const p=out;if(on)p.play().then(()=>{if(!want||out!==p)p.pause()},e=>{if(want&&out===p&&e.name!=='AbortError'){want=false;playState();fail(e)}});else p.pause();
 playState();wake();
}
const canLight=()=>S.sec(S.piece.end)<=lightLimit&&typeof AudioWorkletNode==='function';
/** The other sound goes on from the same moment. */
function setSound(kind){
 if(kind==='light'&&!canLight())return toast('長い曲なので、この端末では軽い音にできません');
 const next=kind==='light'?light:finished;if(next===out)return;const t=out.time,on=want;swapping=true;out.pause();swapping=false;out=next;store.set('sound',kind);
 if(kind==='final'){S.speed=1;S.loop=null;light.speed(1);light.loop(null)}out.time=t;$('.lextra').scrollLeft=0;controls();if(on)run(true);
}
/** While the finished sound plays, everything but the music leaves the screen. */
function wake(){
 clearTimeout(wake.t);root.classList.remove('calm');if(!want||out!==finished||!S||S.full||S.listed||S.sheet||S.picking||S.wishing||S.writing)return;
 wake.t=setTimeout(()=>{if(want&&out===finished&&S&&!S.full&&!S.listed&&!S.sheet&&!S.picking&&!S.wishing&&!S.writing&&S.free==null)root.classList.add('calm')},3500);
}
// ---- Players on their own: the first track is everybody else.
const levels=[['','ふつう'],['up','大きく'],['mute','消す']];
const balance=()=>light.levels(['',...S.apart.map(p=>S.levels[p]??'')],[0,...S.apart.map(p=>trimOf(p))]);
// The balance is found by itself; the thumb adds to it. What was set last is where other
// songs begin, and a part that was moved in this song keeps its own.
const TRIM=12,trimOf=p=>S.trims[p]??0;
function readTrims(){const own=store.get('trim:'+S.row.piece,{}),all=store.get('trim',0);S.trims=Object.fromEntries(S.apart.map(p=>[p,Math.max(-TRIM,Math.min(TRIM,+(own[p]??all)||0))]))}
// Nothing is drawn anew here: the thumb would slip out of the hand.
function trim(p,v){S.trims[p]=v;if(S.levels[p]!=='up'){S.levels[p]='up';const b=$('.lextra [data-l="level:'+S.apart.indexOf(p)+'"]');if(b){b.textContent=partOf(p)+'　大きく';b.setAttribute('aria-pressed',true)}}balance();trimText(p)}
const keepTrim=p=>{store.set('trim',trimOf(p));store.set('trim:'+S.row.piece,{...store.get('trim:'+S.row.piece,{}),[p]:trimOf(p)})};
const trimWord=v=>v?(v>0?'このパートを ＋':'ほかの楽器を ＋')+Math.abs(v):'自動';
function trimText(p){const i=S.apart.indexOf(p),el=$('.lmix [data-part="'+i+'"]');if(!el)return;const v=trimOf(p),x=el.querySelector('input');if(+x.value!==v)x.value=v;x.setAttribute('aria-valuetext',trimWord(v));el.querySelector('output').textContent=trimWord(v);el.querySelector('[data-l^=auto]').disabled=!v;el.classList.toggle('off',S.levels[p]!=='up')}
/** 音量の調整　one thumb for each part that came on its own. */
function mix(){
 const el=$('.lmix');if(!el)return;const on=S.mixing&&out===light&&S.apart.length&&!S.picking&&!S.listed&&!S.sheet;el.hidden=!on;if(!on){S.mixing=false;return}
 el.innerHTML='<div class="row"><b class="grow">パートの音量</b><button data-l="mix">閉じる</button></div>'+S.apart.map((p,i)=>'<div class="ltrim" data-part="'+i+'"><div class="row"><b class="grow">'+esc(partOf(p))+'</b><output></output><button data-l="auto:'+i+'">自動に戻す</button></div><div class="row dim"><span>ほか</span><input type="range" min="-'+TRIM+'" max="'+TRIM+'" step="1" value="'+trimOf(p)+'" data-trim="'+i+'" aria-label="'+esc(partOf(p))+'の音量"><span>このパート</span></div></div>').join('')+'<p class="dim">真ん中が、自動で決めた「大きく」です。最後に動かした量は、ほかの曲でも使います。</p>';
 S.apart.forEach(trimText);
 // A finger that turns out to scroll the panel did not mean the thumb: put it back.
 for(const x of el.querySelectorAll('input')){const p=S.apart[+x.dataset.trim];let was=null;x.onpointerdown=()=>{was=[trimOf(p),S.levels[p]]};x.onpointercancel=()=>{if(!was)return;const [v,l]=was;was=null;trim(p,v);if(l!=='up'){S.levels[p]=l;balance();controls()}}}
}
const partOf=id=>S.piece.parts.find(p=>p.id===id)?.name??id;
function setLoop(bar){
 if(S.loop.from==null)S.loop={wait:true,from:bar};else{const from=Math.min(S.loop.from,bar),to=Math.max(S.loop.from,bar);S.loop={from,to};light.loop([S.sec(S.piece.starts[from]),S.sec(S.piece.starts[to+1]??S.piece.end)]);seek(S.piece.starts[from])}
 controls();
}
/** The button. Taps that waited behind a busy screen all meant what the button
 *  showed at that moment, so the second one does not start the music again. */
function toggle(e){
 if(!want&&S.free!=null){S.free=null;place()}
 const now=performance.now(),same=now-pressed.at<90,saw=e.timeStamp>0&&e.timeStamp<shown.at?shown.before:shown.on;
 const on=same?pressed.on:!saw;pressed={at:now,on};if(on!==want||on===out.paused)run(on);
}
function letGo(){if(dragging==null||!S)return;S.guest=false;S.free=null;const t=dragging;dragging=null;out.time=t;place();remember()}
const remember=()=>{if(S&&!S.guest)store.set('at:'+S.row.piece,S.at)};
const seek=tick=>{S.guest=false;dragging=null;S.free=null;S.at=Math.max(0,Math.min(S.piece.end-1,Math.round(tick)));out.time=S.sec(S.at);place();remember()};
const jump=d=>{S.guest=false;dragging=null;S.free=null;out.time=Math.max(0,Math.min(S.sec(S.piece.end),out.time+d));place();remember()};
const jumpBar=d=>{const P=S.piece;seek(P.starts[Math.max(1,Math.min(P.bars,barOf(P,S.at)+d))])};
const section=d=>{const P=S.piece,now=S.at,list=P.sections.map(s=>P.starts[s.from]);if(!list.length)return jump(d*30);seek(d>0?list.find(t=>t>now+100)??P.end-1:list.findLast(t=>t<now-10080)??0)};
const tickAt=t=>{let lo=0,hi=S.piece.end;for(let i=0;i<26;i++){const m=(lo+hi)/2;if(S.sec(m)<t)lo=m;else hi=m}return Math.min(S.piece.end-1,lo)};
// The keyboard that comes out while one types changes the window. Nothing is drawn anew
// for it: the words being typed would lose their place.
let width=0;
function resized(){if(!S)return;if(typing()&&innerWidth===width){resized.late=true;return}draw()}
function settled(){if(resized.late){resized.late=false;setTimeout(()=>S&&!typing()&&draw(),250)}}
const kindNow=()=>S.layout==='part'?'part':'full',autoBars=()=>innerWidth>1000?6:innerWidth>680?4:2;
const choice=planChoice({id:()=>S.row.piece+(S.layout==='part'?':'+S.part:''),kind:kindNow,sheet:()=>sheetOf.now,full:()=>!!S?.full,old:()=>S.layout==='full'?barsKept(S.row.piece):null,changed(plan){if(S.layout==='full'){if(plan.bars.how==='fixed')keepBars(S.row.piece,plan.bars.n);else keepBars(S.row.piece,null)}S.free=sheetOf.now?.info?.span?.[0]??null;if(S.free!=null&&S.free<=barOf(S.piece,S.at)&&!sheetOf.now.away(barOf(S.piece,S.at)))S.free=null;draw()},begin(){dropText(S.writing);S.writing=null;tools();noteList()}});
const failed=e=>{fail(e);inkNow()};
const beside=()=>S?.full&&S.writing&&!choice.cutting?besideOf($('.lwrite')):0;
const sheetOf={now:null,clear(){this.now?.clear();this.now=null},get(){
 return this.now??=createSheet($('.lview'),{state:()=>({...S,id:S.row.piece,sel:new Set()}),plan:choice.plan,flow:choice.flow,auto:autoBars,cutting:()=>choice.cutting,cut:choice.cut,beside,
   on:{heard:()=>true,part:()=>{},seek:pressed1,pick:(id,n)=>pressed1(n.at)},
   ink:{rev:()=>S.ink.rev+':'+(S.writing?.picked??[]).join(),picked:()=>S.writing?.picked??[],pickAt:low=>{S.writing.pickUp=low},hold:v=>{S.writing.held=v},moved:l=>S.ink.putAll(l).then(inkNow,failed),pick:l=>{S.writing.picked=l;S.writing.settled=false;inkNow()},home:(map,to)=>giveHome(S.writing,S.ink,map,to,S.piece).then(inkNow,failed),marks:()=>S.ink.marks,draft:()=>S.writing?.text,tool:()=>S?.writing?.tool,color:()=>S.writing.color,add:m=>S.ink.add(m).then(inkNow,failed),remove:id=>S.ink.remove(id).then(inkNow,failed),text:m=>writeText(root,S.writing,m,{ink:S.ink,mark:'data-l="inkPut"',now:()=>{inkNow();settled()},fail:failed})}});
}};
/** A tap on the staves means: go there. */
function pressed1(t){const b=barOf(S.piece,t);if(S.loop?.wait)return setLoop(b);if(S.sheet){S.sheet.from=S.sheet.to=b;S.sheet.section=null;keepDraft();sheet();return}seek(S.piece.starts[b])}
/** The whole screen for the music. Tabs, tools and panels work there as well. */
function setFull(on){
 if(S.full===on)return;S.full=on;root.classList.remove('hud');standPower(on);draw();if(on&&!store.get('full-told',false)){store.set('full-told',true);toast('中央を押すと操作が出ます。端を押すか、横に払うと送れます')}
}
onPenKey({active:()=>!!root&&!root.hidden&&!!S&&S.face!=='print'&&!choice.cutting,writing:()=>!!S.writing,act:a=>{
 if(a==='next'||a==='prev')return turnPage(a==='next'?1:-1);if(a==='ink')return S.writing?guard(press1)('practice'):guard(press1)('ink');
 dropText(S.writing);Promise.resolve(penTool(a,S.writing,S.ink)).then(inkNow,failed)}});
let room=null;
function draw(){
 const P=S.piece;width=innerWidth;if(!$('.lview'))root.innerHTML='<header class="ltop"></header><div class="lnew" hidden></div><div class="lfrom" hidden></div><div class="lsheets"><main class="lview" tabindex="-1"></main><button class="lback prime" data-l="return" hidden>再生中の小節へ戻る</button><button class="lpen" data-l="pen" aria-label="全画面のまま書き込む">✎</button><small class="lpage" aria-hidden="true"></small></div><section class="lnotes" hidden></section><section class="lsheet" hidden></section><section class="lpaper" hidden aria-label="原譜の画像"></section><section class="lpick" hidden></section><section class="lmix" hidden></section><section class="lwrite" hidden></section><nav class="lsec" aria-label="区間"></nav><footer class="lplay"></footer><nav class="lmodes" aria-label="この曲の画面"><button data-l="practice">練習</button><button data-l="list" class="count"></button><button data-l="ink">書き込み</button></nav><div class="toast" role="status" hidden></div>';
 if(!$('.lview').dataset.turns){$('.lview').dataset.turns=1;pageTurns($('.lview'),{turn:turnPage,may:()=>!choice.cutting&&!typing()&&mayTurn(S?.writing),full:()=>S?.full,middle:()=>S.listed?unlist():root.classList.toggle('hud')});room=clearOf($('.lview'),{top:[$('.ltop')],bottom:['.lplay','.lmodes','.lnotes','.lsheet','.lpick','.lpaper','.lmix'].map($),on:()=>!!S?.full&&S.face!=='print'})}
 $('.ltop').innerHTML='<button data-l="close" aria-label="音楽棚へ戻る">‹</button><div class="grow lname"><b>'+esc(P.title)+'</b><small>第'+S.version+'版'+(S.older?'（前の版）':'')+'</small></div>'+(S.latest.older?'<button data-l="compare" aria-pressed="'+S.older+'">'+(S.older?'新しい版':'前の版')+'</button>':'')+(S.paper?'<button data-l="face" aria-pressed="'+(S.face==='print')+'">'+(S.face==='print'?'打ち込み':'原譜')+'</button>':S.latest.about?.pdf&&!S.older?'<button data-l="paper" aria-pressed="'+!!S.wishing+'">原譜</button>':'')+(S.face==='print'?'<button data-l="larger">拡大</button>':'<button data-l="layout">'+(S.layout==='full'?'パート譜':'スコア譜')+'</button>')+'<button data-l="full">'+(S.full?'戻す':'全画面')+'</button><button data-l="dark" aria-label="明るさを切り替える">'+(dark()?'☀':'☾')+'</button>';root.classList.toggle('full',S.full);root.classList.toggle('printed',S.face==='print');
 S.marks=marksOf(P);$('.lsec').innerHTML='<select data-l="mark" aria-label="練習番号へ移る">'+S.marks.map(m=>'<option value="'+m.bar+'">'+esc(markText(m))+'</option>').join('')+'</select>'+(S.face==='print'?'<button data-l="paper">原譜の画像</button>':S.layout==='part'?'<select data-l="part" aria-label="楽器">'+P.parts.map(p=>'<option value="'+p.id+'"'+(p.id===S.part?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select>':'<select data-l="rows" aria-label="スコアの行"><option value="steady">行を固定</option><option value="sounding"'+(S.steady?'':' selected')+'>鳴る楽器だけ</option></select>'+spanSelect())+(S.face==='print'?'':'<button data-l="layoutset">紙面</button>')+S.marks.map(m=>'<button data-l="bar:'+m.bar+'">'+esc(markWord(m))+(m.name&&m.name!==markWord(m)?' '+esc(m.name):'')+'<small> '+m.bar+'</small></button>').join('');fromBar();
 controls();
 paint();place();playState();noteList();newer();sheet();tools();room.now();
}
/** The bar under the score. It is drawn again only when what it offers changes. */
function controls(){
 const el=$('.lplay');if(!el)return;const is=out===light,P=S.piece,b=(op,t,label,cls='',on)=>'<button data-l="'+op+'"'+(label?' aria-label="'+label+'"':'')+(cls?' class="'+cls+'"':'')+(on==null?'':' aria-pressed="'+on+'"')+'>'+t+'</button>',l=S.loop,scroll=$('.lextra')?.scrollLeft??0;
 el.innerHTML='<div class="lseek"><span class="lnow"></span><input type="range" min="0" step=".1" max="'+(S.sec(P.end))+'" value="'+(dragging??out.time)+'" aria-label="再生位置"><span>'+time(S.sec(P.end))+'</span></div><div class="lkeys">'+b('prev','⏮','前の区間')+(is?b('bars:-1','−1小節'):b('back','−10','10秒戻す'))+b('play','','','big')+(is?b('bars:1','＋1小節'):b('on','＋10','10秒進める'))+b('nexts','⏭','次の区間')+'</div><div class="lextra">'+(S.full&&S.face!=='print'?'<button data-l="layoutset">紙面</button>':'')+(S.full&&S.layout==='full'?spanSelect():'')+'<div class="lseg" role="group" aria-label="音">'+b('sound:light','軽い音','','',is)+b('sound:final','仕上げの音','','',!is)+'</div>'+
   (is?b('speed','速さ '+Math.round(S.speed*100)+'%','','',S.speed!==1)+b('loop',!l?'くり返し':l.wait?l.from==null?'始めの小節を押す':'終わりの小節を押す':l.from+'〜'+l.to+'小節 ×','','',!!l)+S.apart.map((p,i)=>b('level:'+i,esc(partOf(p))+'　'+levels.find(x=>x[0]===(S.levels[p]??''))[1],'','',!!S.levels[p])).join('')+(S.apart.length?b('mix','音量の調整','','',S.mixing):'')+b('apart','パートを分ける'):'<small>再生中は操作が隠れます。画面を押すと出ます</small>')+'</div>';
 $('.lextra').scrollLeft=scroll;shownNow='';playState();pick();mix();place();
}
let shownNow='';
/** Which players come on their own. The PC makes them, so this is a wish. */
function pick(){
 const el=$('.lpick');if(!el)return;el.hidden=!S.picking;if(!S.picking)return;const n=S.picking.size,add=apartSize(S.sec(S.piece.end),n),asked=S.notes.some(x=>x.kind==='send'&&x.paper==null&&!x.cancel),same=n===S.apart.length&&S.apart.every(p=>S.picking.has(p));
 el.innerHTML='<div class="row"><b class="grow">分けて送ってもらうパート</b><button data-l="apart">閉じる</button></div><p class="dim">選んだパートを、消したり大きくしたりできます。'+maxApart+'つまで。'+(n?'この曲は約'+(add/1048576).toFixed(1)+'MB増えます。':'')+'</p><div class="chips wrap">'+S.piece.parts.filter(p=>p.notes.length).map(p=>'<button data-l="want:'+p.id+'" aria-pressed="'+S.picking.has(p.id)+'"'+(!S.picking.has(p.id)&&n>=maxApart?' disabled':'')+'>'+esc(p.name)+'</button>').join('')+'</div><button class="prime" data-l="wish"'+(same||asked?' disabled':'')+'>'+(asked?'PC に頼みました。届くのを待っています':same?S.apart.length?'今の音に入っています':'パートを選んでください':n?'PC に作って送ってもらう':'分けずに送ってもらう')+'</button>';
}
const spanSelect=()=>{const {bars}=choice.plan();return barsSelect(bars.how==='fixed'?bars.n:autoBars(),'data-l="span"',bars.how)};
/** The staves, by sheet.mjs. S.free: the bar one is reading, when that is not where the music is. */
function paint(){
 if(S.face==='print'){sheetOf.clear();S.leaf=null;return S.paper.mount($('.lview'))}
 S.paper?.unmount();const s=sheetOf.get();s.paint(S.at,S.free);S.leaf=s.leaf;pageNote();
}
function pageNote(){const el=$('.lpage'),i=S.face==='print'?null:sheetOf.now?.info;if(!el)return;el.hidden=!i?.span||i.pages<2;if(i?.span){el.textContent=i.page+' / '+i.pages;S.bar=i.span[0];S.span=sheetOf.now.widest}}
/** 書き込み　the tools, and the marks as they are now. */
function tools(){const el=$('.lwrite');if(!el)return;el.hidden=!S.writing;root.classList.toggle('inking',!!S.writing);root.classList.toggle('drawing',!!S.writing?.tool);if(S.writing){const x=el.querySelector('.ink-row')?.scrollLeft??0;fresh(el,(S.full?'<button class="fold" data-l="practice" aria-label="書き込みを終える">›</button>':'')+inkBar('data-l',S.writing,S.ink,S.piece,inkStatus(S.row.piece,S.ink.waiting)));el.querySelector('.ink-row').scrollLeft=x}
 pickBand(S.writing,{ink:()=>S.ink,turn:turnPage,now:inkNow,fail:e=>{fail(e);inkNow()}});
 // The same lines beside the tools, a little narrower.
 if(S.face!=='print'&&sheetOf.now?.info&&sheetOf.now.beside!==beside()){paint();place()}}
function inkNow(){if(!S||!S.leaf||!sheetOf.now)return;sheetOf.now.ink();tools()}
// Marks from another device, or word that ours have arrived. What is being typed is left alone.
onInk(async seen=>{const own=S;if(!own?.ink)return;if(seen.has(own.row.piece))await own.ink.reload();if(S===own)inkNow()});
/** Another page, by a swipe or an edge. The music goes on where it is. */
/** 原譜を頼む　To press it is to allow it for this piece; the host makes the pictures. */
const wishKey=()=>'paper:'+S.row.piece,wishNote=()=>S.notes?.findLast(n=>n.kind==='send'&&n.paper!=null&&!n.cancel);
function wish(){
 const el=$('.lpaper');if(!el||!S)return;if(S.listed||S.sheet||S.picking||S.writing)S.wishing=false;el.hidden=!S.wishing;if(!S.wishing)return;
 const n=wishNote(),row=S.latest,asked=store.get(wishKey(),null),b=(op,t,cls='')=>'<button data-l="'+op+'"'+(cls?' class="'+cls+'"':'')+'>'+t+'</button>',late=asked&&Date.now()-asked.at>180000;if(row.hasPaper)store.set(wishKey(),null);
 const waiting=n?.error?'<p class="bad">'+esc(n.error)+'</p>':n?.paper===false?'<p>原譜の画像をやめることを、PC に'+(n.state==='device'?'つながると伝えます。':'伝えています。')+'</p>':
   n?'<p><b>頼みました。</b>'+(n.state==='device'?'今は圏外です。つながると PC に届きます。':'ホストの PC で奏が開くと、画像を作って送ります。')+'</p><div class="row">'+b('paperBack:'+n.id,'取り消す')+'</div>':
   asked&&!row.hasPaper?row.noPaper&&row.id!==asked.id?'<p class="bad">原譜の画像は届きませんでした。'+esc(row.noPaper)+'。</p><div class="row">'+b('paperYes','もう一度頼む')+'</div>':
     row.about?.paper||!late?'<p><b>PC が受け取りました。</b>画像を作って、音と一緒に送ります。40〜60ページの曲では数分かかります。</p><div class="row">'+b('paperNo','やめる')+'</div>':'<p class="bad">PC かクラウドの奏が前の版のようで、頼みが届いていません。PC の奏を新しくしてから、もう一度頼んでください。</p><div class="row">'+b('paperYes','もう一度頼む')+'</div>':'';
 el.innerHTML='<div class="row"><b class="grow">原譜の画像</b>'+b('paper','閉じる')+'</div>'+(waiting||(row.hasPaper?'<p>この曲は、原譜の画像を音と一緒に受け取っています。</p><div class="row">'+b('paperNo','やめて、画像を消す')+'</div><p class="dim">この端末とクラウドから画像を消し、次からも送りません。音は残ります。</p>':'<p>元の原譜を、白い紙の画像にして届けてもらえます。鳴っている小節を追いながら見られます。</p><div class="row">'+b('paperYes','この曲の原譜を頼む','prime')+'</div><p class="dim">頼んだ曲だけ、ホストの PC から自分のクラウドを通って届き、受け取ると消えます。数MB〜13 MB ほどです。元の PDF は送りません。</p>'));
}
function turnPage(d){
 if(S.face==='print'){if(S.paper.zoomed)return;S.free=S.paper.turn(d)?1:null;return place()}
 const s=sheetOf.get(),to=s.turn(d);if(s.paged){if(to==null)return;S.free=to;paint()}else S.free??=1;
 place();
}
function place(){
 if(!S||loading)return;const t=dragging??out.time;S.at=tickAt(t+.02);const b=barOf(S.piece,S.at);
 if(!document.hidden&&$('.lview')&&S.face==='print'){if(S.paper.follow(b,S.free!=null))S.free=null;const k=$('.lback');if(k)k.hidden=S.free==null}
 else if(!document.hidden&&$('.lview')&&sheetOf.now){const s=sheetOf.now,away=s.away(b);if(!away&&s.paged)S.free=null;if(away&&S.free==null)paint();else s.follow(S.at,S.free==null);const k=$('.lback');if(k)k.hidden=S.free==null}
 const now=$('.lnow');if(now){const text=time(t)+'　'+b+'小節';if(shownNow!==text){shownNow=now.textContent=text;if(dragging==null)$('.lseek input').value=t;const m=markAt(S.marks,b),pickMark=$('.lsec [data-l=mark]');if(pickMark&&document.activeElement!==pickMark)pickMark.value=m.bar;for(const el of root.querySelectorAll('.lsec button')){const on=+el.dataset.l.slice(4)===m.bar;if(on&&!el.classList.contains('on'))el.scrollIntoView({block:'nearest',inline:'nearest'});el.classList.toggle('on',!!on)}}}
}
function tick(){cancelAnimationFrame(frame);place();if(S&&!out.paused)frame=requestAnimationFrame(tick)}
function playState(){
 // However it came to stop, the controls are there again.
 if(!want)root.classList.remove('calm');
 const b=$('.big');if(b){b.textContent=want?'❚❚':'▶';b.setAttribute('aria-label',want?'一時停止':'再生')}
 // A tap made before the new face was on the screen was meant for the old one.
 if(shown.on!==want){const s=shown={on:want,before:shown.on,at:Infinity};requestAnimationFrame(()=>setTimeout(()=>s.at=performance.now()));
   // Counted anew from every start and stop: what is left of an older count must not hide the button.
   wake()}
 if('mediaSession' in navigator){navigator.mediaSession.playbackState=out.paused?'paused':'playing';try{navigator.mediaSession.setPositionState({duration:S.sec(S.piece.end),position:out.time,playbackRate:S.speed})}catch{}}if(out.paused)remember()}
function newer(){const el=$('.lnew');if(!el||!S)return;const more=S.latest.id!==S.row.id;el.hidden=!more;if(more)el.innerHTML=S.latest.version===S.version&&S.latest.hasPaper&&!S.paper?'原譜が届きました　<button data-l="swap">見る</button>':'第'+S.latest.version+'版が届きました　<button data-l="swap">聴く</button>'}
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
 if(S?.listed)S.picking=null;if(S?.listed&&$('.lpick'))$('.lpick').hidden=true;
 const el=$('.lnotes'),list=(S?.notes??[]).filter(n=>n.kind!=='send'),b=$('.count');if(b){const d=list.filter(n=>n.state==='done'&&!n.read).length;b.innerHTML='作曲'+(list.length?'　指示 '+list.length:'')+(d?' <i>'+d+'</i>':'');b.setAttribute('aria-pressed',!!S.listed);$('[data-l=practice]').setAttribute('aria-pressed',!S.listed&&!S.writing);$('[data-l=ink]').setAttribute('aria-pressed',!!S.writing)}
 if(!el)return;el.hidden=!S.listed;if(!S.listed)return;
 el.innerHTML='<div class="row"><b class="grow">この曲への指示</b><button data-l="write">✎ 書く</button><button data-l="unlist" aria-label="指示の一覧を閉じる">×</button></div>'+([...list].reverse().map(n=>'<article class="lnote '+n.state+'"><button class="go" data-l="go:'+n.id+'"><b>'+esc(where(n))+(n.parts?.length?'　'+esc(n.parts.map(id=>S.piece.parts.find(p=>p.id===id)?.name??id).join('、')):'')+'</b><span>'+esc(n.text)+'</span></button><small>'+(n.cancel?'取り消し中　':'')+(n.error?'<b class="bad">'+esc(n.error)+'</b>':stateText[n.state])+'　第'+n.heard+'版を聴いて</small>'+(n.reply?'<p class="reply">'+esc(n.reply)+(n.version?'<br><small>第'+n.version+'版'+(S.latest.version>=n.version?'　この端末で聴けます':'　音は PC で準備中')+'</small>':'')+'</p>':'')+(n.state==='done'&&n.doneRev<n.rev?'<p class="bad">書き直しは間に合いませんでした。</p><button data-l="renew:'+n.id+'">新しい指示として送る</button>':'')+'<div class="row">'+(n.state==='done'?'<button data-l="gone:'+n.id+'">一覧から消す</button>':n.cancel?'':'<button data-l="edit:'+n.id+'">書き直す</button><button data-l="gone:'+n.id+'">取り消す</button>')+'</div></article>').join('')||'<p class="dim">まだありません。「✎ 書く」で、いまの小節への指示を書けます。</p>');
}
/** Back to the score alone. On the whole screen nothing else leads out of the list. */
function unlist(){S.listed=false;noteList()}
function typed(e){
 if(e.target.dataset.trim)return trim(S.apart[+e.target.dataset.trim],+e.target.value);
 if(e.target.matches('.lsheet textarea')){S.sheet.text=e.target.value;keepDraft()}
 if(e.target.matches('.lseek input')){dragging=+e.target.value;place()}
}
async function picked(e){
 if(e.target.dataset.trim)return keepTrim(S.apart[+e.target.dataset.trim]);
 if(e.target.matches('.lseek input')){dragging=+e.target.value;return letGo()}
 const op=e.target.dataset.l;
 if(op==='span'){const v=e.target.value,p=choice.plan();if(v==='manual')return;S.free=null;return choice.set({...p,bars:{...p.bars,...v==='auto'?{how:'auto'}:{how:'fixed',n:+v}}},true)}
 if(op==='mark'){e.target.blur();return seek(S.piece.starts[+e.target.value])}
 if(op==='rows'){S.steady=e.target.value==='steady';keepRows(S.steady);paint()}
 if(op==='part'){S.part=e.target.value;store.set('part:'+S.row.piece,S.part);choice.close();S.free=null;paint();place()}
}
/** The same as its button. */
const press1=op=>{const b=root.querySelector('[data-l="'+op+'"]');return press({target:b})};
async function press(e){
 const b=e.target.closest('[data-l]');if(!b||b.localName==='select'||b.localName==='input')return;const [op,...rest]=b.dataset.l.split(':'),v=rest.join(':'),n=S?.sheet;
 if(op==='close')return close();if(op==='dark'){store.set('dark',!dark());theme();return S?draw():undefined}
 if(!S)return;
 if(op==='face'){S.face=S.face==='print'?'typed':'print';store.set('face',S.face);S.free=null;if(S.face==='print'){dropText(S.writing);S.writing=null;choice.close()}return draw()}
 if(op==='larger')return S.paper.larger();
 if(op==='paper'){S.wishing=!S.wishing;S.picking=null;S.sheet=null;S.listed=false;S.mixing=false;pick();mix();sheet();noteList();return wish()}
 if(op==='paperYes'){store.set(wishKey(),{at:Date.now(),id:S.latest.id});await askPaper(db,{piece:S.row.piece,title:S.piece.title},true);S.notes=await notes(db,S.row.piece);return wish()}
 if(op==='paperBack'){store.set(wishKey(),null);await cancelNote(db,v);S.notes=await notes(db,S.row.piece);return wish()}
 if(op==='paperNo'){
   store.set(wishKey(),null);await askPaper(db,{piece:S.row.piece,title:S.piece.title},false);await dropPrint(db,S.row.piece);const {io}=await import('./storage.mjs');await io(db,(s,f,t)=>{const k=['listen',S.row.piece],q=t.get(k);q.onsuccess=()=>{if(q.result)t.put({...q.result,hasPaper:false},k)};return q});
   S.notes=await notes(db,S.row.piece);S.latest={...S.latest,hasPaper:false};S.row.hasPaper=false;S.paper?.close();S.paper=null;S.face='typed';S.wishing=false;draw();return toast('この端末の画像を消しました。PC とクラウドにも伝えます')}
 if(op==='return'&&S.face==='print'){S.free=null;S.paper.back();return place()}
 if(op==='return'){S.free=null;return sheetOf.now?.paged?paint():place()}
 if(op==='full')return setFull(!S.full);
 if(op==='layoutset'){root.classList.remove('hud');return choice.open()}
 if(op==='pen')return press1('ink');
 if(['ink','practice','list'].includes(op)){root.classList.remove('hud');choice.close()}
 if(op==='ink'){if(S.face==='print'){S.face='typed';S.free=null;draw();toast('書き込みは「打ち込み」の譜面に付きます')}S.writing??={tool:'pen',color:store.get('ink-color',0)};S.listed=false;S.sheet=null;S.picking=null;sheet();pick();tools();return noteList()}
 if(op.startsWith('ink')&&S.writing){await inkAct(op,v,S.writing,S.ink,root).catch(fail);if(op==='inkColor')store.set('ink-color',S.writing.color);return inkNow()}
 if(op==='practice'){dropText(S.writing);S.writing=null;tools();S.listed=false;S.sheet=null;sheet();return noteList()}
 if(op==='play')return toggle(e);
 if(op==='before'){const {at}=S.from;S.from=null;fromBar();if(S.loop){S.loop=null;light.loop(null);controls()}return seek(at)}if(op==='stay'){S.from=null;return fromBar()}
 if(op==='back')return jump(-10);if(op==='on')return jump(10);if(op==='prev')return section(-1);if(op==='nexts')return section(1);if(op==='bars')return jumpBar(+v);
 if(op==='sound')return setSound(v);
 if(op==='speed'){const l=[1,.9,.8,.7,.6,.5];S.speed=l[(l.indexOf(S.speed)+1)%l.length];light.speed(S.speed);return controls()}
 if(op==='loop'){if(S.loop){S.loop=null;light.loop(null)}else S.loop={wait:true};return controls()}
 if(op==='level'){const p=S.apart[+v],k=levels.findIndex(x=>x[0]===(S.levels[p]??''));S.levels[p]=levels[(k+1)%3][0];balance();return controls()}
 if(op==='mix'){S.mixing=!S.mixing;S.picking=null;S.sheet=null;S.listed=false;sheet();noteList();return controls()}
 if(op==='auto'){trim(S.apart[+v],0);return keepTrim(S.apart[+v])}
 if(op==='apart'){S.mixing=false;mix();S.picking=S.picking?null:new Set(S.apart);S.sheet=null;S.listed=false;sheet();noteList();return pick()}
 if(op==='want'){S.picking.has(v)?S.picking.delete(v):S.picking.add(v);return pick()}
 if(op==='wish'){await askAgain(db,{piece:S.row.piece,title:S.piece.title},[...S.picking]);S.notes=await notes(db,S.row.piece);pick();return toast('PC に頼みました。PC の奏が開くと、分けた音が届きます。')}
 if(op==='bar')return seek(S.piece.starts[+v]);
 if(op==='layout'){S.layout=S.layout==='full'?'part':'full';store.set('layout',S.layout);choice.close();S.free=null;return draw()}
 if(op==='compare'||op==='swap'){if(op==='swap'&&S.latest.hasPaper&&!S.paper)store.set('face','print');const on=want,bar=barOf(S.piece,S.at),part=S.at-S.piece.starts[bar];if(!await open(S.row.piece,op==='compare'?!S.older:false,undefined))return;if(op==='compare'||on)seek(Math.min(S.piece.end-1,(S.piece.starts[bar]??0)+part));if(want)run(true);return}
 if(op==='write')return write();if(op==='unlist'||op==='list'&&S.listed)return unlist();
 if(op==='list'){dropText(S.writing);S.writing=null;tools();S.listed=true;{for(const x of S.notes)if(x.state==='done'&&!x.read){const {io}=await import('./storage.mjs');await io(db,(s,f,t)=>t.put({...x,read:true},['listen-note',x.id]))}S.sheet=null;sheet()}noteList();return}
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
