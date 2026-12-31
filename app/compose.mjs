// 作曲モード. Holds one open piece, its edits, and what is heard. The music and
// its rules live in engine/; the views only draw; this file joins them.
import {versionText} from './piece-sync.mjs';
import {fineWindow,pick,stepOf,unitName,unitOf} from './fine-values.mjs';
import {Q,articulations,barOf,clock,dynamicsOf,noteId,parse,settle} from './engine-notation.mjs';
import {accept,merge,transform} from './engine-piece.mjs';
import {artsOf,instruments,register} from './engine-library.mjs';
import {barChoices,barsKept,barsSelect,colorOf,esc,form,keepBars,keepRows,mixer,rowsKept,pitchName,roll,score} from './compose-view.mjs';
import {player} from './compose-player.mjs';
import {openPaper} from './compose-paper.mjs';
import {markAt,markText,markWord,marksOf} from './marks.mjs';
import {pageTurns} from './pages.mjs';
import {dropText,fresh,giveHome,inkAct,inkBar,mayTurn,openInk,penTool,pickBand,writeText} from './piece-ink.mjs';
import {createSheet} from './sheet.mjs';
import {besideOf,clearOf} from './sheet-room.mjs';
import {planChoice} from './sheet-choice.mjs';
import {onPenKey} from './pen.mjs';
import {typing} from './text-box.mjs';
import {standPower} from './reader.mjs';
import {inkStatus,onInk} from './ink-share.mjs';
import {openPrint} from './print-view.mjs';
const views=[['form','構成','▤'],['score','スコア','𝄞'],['roll','打ち込み','▦'],['mix','ミキサー','⫶']],lengths=[[4*Q,'全'],[2*Q,'2分'],[Q,'4分'],[Q/2,'8分'],[Q/4,'16分'],[Q/3,'3連']];
const artHint={leg:'音をつなぐ',sus:'弓・息のまま',nv:'揺らさない',vib:'歌うように揺らす',spic:'弾ませる刻み',stac:'短く切る',pizz:'指ではじく',trem:'細かく震わせる',mute:'くぐもった音',roll:'連打',exp:'少しずつ歌い上げる',harmon:'遠くの細い音',bow:'弓でこする'};
const post=async(url,body,raw)=>{const r=await fetch(url,{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(body)});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'この PC の保存先につながりません');return raw?new Uint8Array(await r.arrayBuffer()):r.json()};
const api=(action,data)=>post('/vault/compose',{action,...data});
let store=null,root,S=null,leave,drawn=null,toastTimer,poll,home=null;
const $=s=>root.querySelector(s),part=()=>S.piece.parts.find(p=>p.id===S.part),isLocked=id=>S.meta.locks.some(l=>l.part===id),heard=id=>S.solo.size?S.solo.has(id):!S.mute.has(id),silenced=()=>S.piece.parts.filter(p=>!heard(p.id)).map(p=>p.id),chosen=()=>part()?.notes.filter(n=>S.sel.has(n.id))??[];
const toast=(t,ms=3200)=>{const el=$('.toast');clearTimeout(toastTimer);el.textContent=t;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,ms)},fail=e=>toast(e.message||'処理できませんでした',6000);
const guard=f=>(...a)=>{try{const r=f(...a);return r?.catch?r.catch(fail):r}catch(e){fail(e)}};
const sound=player({fetchSound:async(v,mute,id)=>new Blob([await post('/vault/compose-sound',{piece:id,version:v,mute},true)],{type:'audio/wav'}),fetchKit:inst=>post('/vault/compose-kit',{inst},true),askRender:(version,mute,piece)=>api('render',{piece,version,mute}),onstate:error=>{if(error)toast('仕上げの音を作れませんでした　'+error,6000);if(S){if(!sound.playing()&&S.rec)finishTake();bar()}}});
// ---- Music changes --------------------------------------------------------------------
// Every change makes a new piece, so undo is a step back to an older one. When
// someone else has written meanwhile, the step is applied to what is there now.
function edit(summary,change,{id=S.part,free=false}={}){
 if(S.mode==='practice'){toast('直すときは「作曲」に切り替えてください');return false}
 if(!free&&isLocked(id)){refuse();return false}
 const next=structuredClone(S.piece);let kept;
 try{kept=change(next,next.parts.find(p=>p.id===id));settle(next);accept(next)}catch(e){fail(e);draw();return false}
 if(Array.isArray(kept))S.sel=new Set(kept.map(n=>noteId(id,n)));
 S.undo.push({before:S.piece,after:next,summary});if(S.undo.length>200)S.undo.shift();S.redo=[];S.piece=next;touched(summary);draw();return true;
}
function step(from,to,back){
 const s=from.pop();if(!s)return;const [a,b]=back?[s.after,s.before]:[s.before,s.after],r=merge(a,b,S.piece);
 if(r.conflicts.length)return toast('その後に別の変更が入った所なので、戻せません（'+r.conflicts.join('、')+'）。「Claude と」の版から戻せます');
 to.push({...s,...(back?{before:r.piece,after:S.piece}:{before:S.piece,after:r.piece})});S.piece=r.piece;S.sel=new Set();if(!part())S.part=S.piece.parts[0]?.id;touched((back?'取り消し　':'やり直し　')+s.summary);draw();
}
const undo=()=>step(S.undo,S.redo,true),redo=()=>step(S.redo,S.undo,false),refuse=()=>toast('固定したパートです。左の「固」で外せます');
function touched(summary){S.hear=null;S.dirty=true;S.summary=summary;if(['final','light'].includes(sound.kind()))sound.stop();clearTimeout(S.timer);S.timer=setTimeout(save,700);mark()}
async function save(){
 clearTimeout(S.timer);if(!S.dirty)return;if(S.saving)return S.saving;const s=S,sent=s.piece;
 s.saving=(async()=>{try{
   s.dirty=false;const r=await api('save',{piece:s.id,base:s.version,next:sent,summary:s.summary});
   if(r.conflict){s.dirty=true;clash(r);return}
   if(r.version>s.version&&!s.meta.versions.some(v=>v.version===r.version)){s.meta.versions.push({version:r.version,by:'あなた',summary:s.summary??'',at:new Date().toISOString()});if(s===S&&S.side==='ai'&&document.activeElement?.id!=='say')sides()}
   s.version=r.version;s.offline=false;
   if(r.piece){const m=merge(sent,s.piece,settle(r.piece));if(m.piece){s.piece=m.piece;if(s.dirty===false&&JSON.stringify(m.piece)!==JSON.stringify(r.piece))s.dirty=true;if(s===S){toast('Claude の変更と合わせました');draw()}}}
 }catch(e){s.dirty=true;if(!s.offline)fail(Error('まだ保存できていません。編集は画面に残っています　'+e.message));s.offline=true;s.timer=setTimeout(save,4000)}
 finally{s.saving=null;if(s===S)mark();if(s.dirty&&!s.offline&&!s.clash)s.timer=setTimeout(save,400)}})();
 mark();return s.saving;
}
function clash(r){
 S.clash=true;const names=r.conflict.map(id=>S.piece.parts.find(p=>p.id===id)?.name??({tempos:'テンポ',sections:'区間',meters:'拍子',master:'全体の音',title:'曲名',motifs:'動機',key:'調',keys:'調'}[id]??id));
 dialog('<h2>同じ所が別々に変わりました</h2><p>'+esc(names.join('、'))+'　を、あなたと Claude の両方が変えています。どちらを残しますか？　残さない方も版の一覧から取り出せます。</p><div class="row"><button class="prime" data-c="keepMine">自分の変更を残す</button><button data-c="keepTheirs">Claude の変更を残す</button></div>');S.conflict=r;
}
async function settleClash(mine){
 const r=S.conflict,{piece:theirs}=await api('load',{piece:S.id}),{piece:base}=await api('load',{piece:S.id,version:S.version}),t=settle(theirs),b=settle(base);let next;
 if(mine){next=structuredClone(S.piece);for(const p of t.parts)if(!r.conflict.includes(p.id)){const i=next.parts.findIndex(q=>q.id===p.id),same=JSON.stringify(next.parts[i])===JSON.stringify(b.parts.find(q=>q.id===p.id));if(i<0)next.parts.push(p);else if(same){next.parts[i]=p;if(t.mix[p.id])next.mix[p.id]=t.mix[p.id]}}}
 else{const v=await api('save',{piece:S.id,base:r.version,next:S.piece,summary:'控え　あなたの変更'});await api('name',{piece:S.id,version:v.version,name:'あなたの変更の控え'});r.version=v.version;next=t}
 S.version=r.version;S.piece=settle(next);S.undo=[];S.redo=[];S.clash=false;S.conflict=null;S.dirty=true;$('dialog').close();await save();draw();
}
const mark=()=>{const el=$('.state');if(el)el.textContent=S.offline?'未保存':S.saving||S.dirty?'保存中…':'保存済み　'+versionText(S.version)};
async function watch(){
 if(!S||document.hidden||S.dirty||S.saving||S.clash)return;
 const s=S,h=await api('head',{piece:s.id}).catch(()=>null);if(!h||s!==S||s.dirty||s.saving)return;
 const news=JSON.stringify([h.locks,h.requests])!==JSON.stringify([s.meta.locks,s.meta.requests??[]]);
 if(h.version!==s.version){await reload();toast(h.pair?h.summary==='ホストの変更と合わせた'?'ホストの変更と合わせました':'ホストの'+versionText(h.version)+'になりました　'+h.by+'　'+h.summary:h.by+' が第'+h.version+'版を書きました　'+h.summary)}
 if(S?.print&&h.settled!==S.settled){const had=S.settled!==undefined;S.settled=h.settled;if(had)S.print.reload().catch(()=>{})}
 if(h.version===s.version&&news){s.meta.locks=h.locks;s.meta.requests=h.requests;sides();partsList()}
}
async function reload(){const {meta,piece,mine}=await api('load',{piece:S.id});register(mine);S.meta=meta;S.piece=settle(piece);S.version=meta.version;S.sel=new Set([...S.sel].filter(id=>part()?.notes.some(n=>n.id===id)));if(!part())S.part=S.piece.parts[0]?.id;if(['final','light'].includes(sound.kind()))sound.stop();S.bar=Math.min(S.bar,S.piece.bars);S.report=null;draw();report()}
async function report(){const s=S,{report:r}=await api('report',{piece:s.id,version:s.version}).catch(()=>({}));if(s===S&&r){s.report={...r,version:s.version};sides()}}
// ---- Opening --------------------------------------------------------------------------
/** go: come here from the player, at this bar, to practise. */
export async function openCompose(host,back,id,db,go){
 backTo=go?'戻る':'棚';if(go){await enter(host,back,id,db);if(S?.id===id)arrive(go);return}
 return enter(host,back,id,db);
}
let backTo='棚';
function arrive({bar,loop}){
 const P=S.piece,b=Math.max(1,Math.min(P.bars,bar)),prev=barNow();if(S.writing||S.mode!=='practice'){S.writing=null;setMode('practice')}
 if(sound.playing())halted();if(loop){S.range=[loop[0],Math.min(P.bars,loop[1])];S.loop=true}
 S.at=P.starts[b];S.free=false;page(S.at);S.from=prev>1&&prev!==b?{bar:prev}:null;drawn=null;draw();toast('プレイヤーの '+b+' 小節目から開きました');
}
async function enter(host,back,id,db){
 root=host;store=db??store;leave=back;document.body.classList.add('composing');
 if(!root.dataset.ready){root.dataset.ready=1;root.addEventListener('click',guard(press));root.addEventListener('input',guard(slide));root.addEventListener('change',guard(changed));for(const k of ['pointerup','pointercancel','touchend','touchcancel'])addEventListener(k,()=>{if(S?.held!=null)setTimeout(()=>{if(S?.held==null)return;S.at=S.held;S.held=null;if(active())guard(start)();else bar()},60)},true);document.addEventListener('keydown',e=>{if(!root.hidden)keys(e)},true);document.addEventListener('keyup',e=>{if(!root.hidden)keyUp(e)},true);addEventListener('resize',()=>{if(!root.hidden&&S){clearTimeout(openCompose.t);openCompose.t=setTimeout(resized,90)}});addEventListener('beforeunload',e=>{if(S?.dirty){save();e.preventDefault()}});requestAnimationFrame(tick);midiKeys()}
 root.hidden=false;clearInterval(poll);poll=setInterval(()=>watch().catch(()=>{}),2500);
 if(id==='new')return showHome();if(id&&id!==S?.id){if(S)await save();return openPiece(id)}
 const last=localStorage.getItem('kanade-compose');if(S){draw();if(!S.print)withPrint().catch(()=>{});return}if(last)try{return await openPiece(last)}catch{}
 await showHome();
}
async function close(to){dropText(S?.writing);pickBand(null);choice.close();sheetOf.clear();if(S?.full)standPower(false);root.classList.remove('full','hud');if(S)S.full=false;if(S)halted();else sound.stop();if(S)await save();clearInterval(poll);root.hidden=true;if(S?.print&&!S.print.busy()){S.print.close();S.print=null}document.body.classList.remove('composing');leave(to)}
async function openPiece(id){
 dropText(S?.writing);choice.close();sheetOf.clear(); S?.print?.close();sound.stop();ordered++;const {meta,piece,sounds,mine}=await api('load',{piece:id});register(mine);sound.stop();
 S={id,meta,piece:settle(piece),version:meta.version,mode:'practice',view:'score',part:piece.parts[0]?.id,sel:new Set(),bar:1,span:barsKept(id)??4,tool:'pick',step:Q/2,unit:unitOf(Q/2),fine:false,pen:'sus',layout:'full',pitch:'written',steady:rowsKept(),mute:new Set(),solo:new Set(),at:0,range:null,loop:false,side:'ai',low:innerWidth<=860,undo:[],redo:[],sounds,ink:await openInk(store,id),writing:null,print:null,face:'typed'};
 const p=part();if(p)S.pen=arts(p)[0];localStorage.setItem('kanade-compose',id);draw();report();withPrint().catch(()=>{});
}
// ---- 原譜 -------------------------------------------------------------------------------
// The same piece on its original print. Only where that PDF is, on this PC.
const faceNow=()=>S.print?S.face:'typed',barNow=()=>barOf(S.piece,S.at);
async function withPrint(){
 const s=S,p=await openPrint({api,id:s.id,file:()=>post('/vault/compose-pdf',{piece:s.id},true),piece:()=>s.piece,say:toast,told:()=>{if(s!==S||root.hidden)return;const now=S.face!=='typed'&&!!S.print?.reviewing();if(root.classList.contains('fixing')!==now&&innerWidth<=860)drawView();else root.classList.toggle('fixing',now);backKey();if(S.mode==='compose')sides()},
   seek:(b,bars,quiet)=>{if(quiet&&active())halted();on.seek(S.piece.starts[b]);if(S.face==='both'){page(S.at);drawView()}if(bars.length>1)toast('第'+b+'小節　'+bars.length+'回弾くうちの '+(bars.indexOf(b)+1)+'回目。もう一度押すと次の回')}});
 if(!p)return;if(s!==S||s.print)return p.close();s.print=p;s.face=localStorage.getItem('kanade-face')??'typed';if(!root.hidden)draw();
}
/** 点線の段を決める. In 作曲, where things may be changed, and beside the entered music when there is room. */
async function fixAct(op,v){
 const f=S.print.fix;
 if(op==='fixOpen'){if(S.mode!=='compose')setMode('compose');S.writing=null;S.input=S.fine=false;S.low=false;S.view='score';S.layout='full';if(innerWidth>1100&&S.face!=='both')setFace('both');else draw();return f.open()}
 if(op==='fixAsk')return S.print.ask();
 if(op==='fixAi'){toast('AI に渡す切り抜きを用意しています');const n=await S.print.sheets();await save();const text='原譜の点線の段（'+n+' 段）を確かめる。see の kind=print から始める';if(!(S.meta.requests??[]).some(r=>!r.done&&/^原譜の点線の段/.test(r.text)))S.meta.requests=(await api('ask',{piece:S.id,text})).requests;sides();return toast('依頼に入れました。Claude Code か Codex で「奏の依頼を進めて」と頼んでください',6000)}
if(op==='fixQuiet')return S.print.quiet();
 if(op==='fixFirst')return f.first(v?+v:+$('#fixNumber').value);
 return f[{fixYes:'yes',fixEven:'even',fixAt:'at',fixLater:'later',fixClose:'close',fixDrop:'drop',fixUndo:'undo'}[op]](v==null?undefined:+v);
}
function setFace(to){S.face=to;localStorage.setItem('kanade-face',to);S.free=false;choice.close();if(to==='print'){dropText(S.writing);S.writing=null;S.input=S.fine=false;S.sel=new Set()}page(S.at);drawn=null;draw()}
const soundCard=s=>'<div class="ask" id="soundCard">'+(s.more?'<h2>追加の録音があります</h2><p>この版で増えた楽器（サックスなど）の録音です。取得するまで、その楽器だけ鳴りません。</p><small>通信 '+(s.more.mb==null?'約2.2GB（全体）':'約'+s.more.mb+'MB')+'。取得元　':'<h2>音源の準備</h2><p>奏者の録音（弦・木管・金管・打楽器など、CC0）を GitHub から取得します。1回だけで、曲ごとの取得はありません。</p><small>通信 約2.2GB、空き 約4GB が必要です。取得元　')+'sgossner/VSCO-2-CE、sgossner/VCSL　保存先　'+esc(s.place)+'</small><div class="row">'+(s.state==='working'?'<span role="status">'+esc(s.line??'')+'</span>':'<button class="prime" data-c="sounds">'+(s.state==='error'?'続きから取得する':s.more?'追加の録音を取得する':'音源を準備する')+'</button><small>'+(s.state==='error'?esc(s.error):'準備の前でも、譜面は作れます。')+'</small>')+'</div></div>';
async function watchSounds(){
 for(;;){const s=await api('sounds').catch(()=>null),el=root.querySelector('#soundCard');if(s?.ready&&!s.more&&s.state!=='working'){if(el)el.remove();if(S){S.sounds=true;bar()}if(el)toast('音源の準備ができました');return}if(!el)return;if(s)el.outerHTML=soundCard(s);if(s?.state!=='working')return;await new Promise(ok=>setTimeout(ok,1200))}
}
async function showHome(){
 sheetOf.clear();choice.close();if(S){dropText(S.writing);sound.stop();ordered++;await save();sound.stop();S.print?.close();S=null}home=await api('home');register(home.mine);drawn=null;
 root.innerHTML='<header class="ctop"><button data-c="leave:shelf" aria-label="音楽棚へ戻る">‹ 棚</button><div class="csong"><b>新しい曲</b><small>'+esc(home.place)+'</small></div></header><div class="home">'+(home.sounds&&!home.more?'':'<div id="soundCard"></div>')+'<h2>新しい曲</h2><div class="fields"><label>曲名<input id="nTitle" value="無題" maxlength="120"></label><label>調<select id="nKey">'+keyOptions('C')+'</select></label><label>拍子<select id="nMeter">'+['4/4','3/4','2/4','6/8','12/8','5/4','2/2'].map(x=>'<option>'+x+'</option>').join('')+'</select></label><label>テンポ<input id="nTempo" type="number" min="10" max="400" value="100"></label><label>小節数<input id="nBars" type="number" min="1" max="999" value="32"></label></div><div class="big" id="nBand">'+home.ensembles.map((e,i)=>'<button data-c="band:'+esc(e)+'" class="'+(i?'':'on')+'"><b>'+esc(e)+'</b></button>').join('')+'</div><div class="ask"><textarea id="nAsk" maxlength="2000" placeholder="Claude に頼むとき　例　映画のような壮大な曲。2分くらい。静かに始まって、後半で全員で盛り上がる" aria-label="Claude への作曲の依頼"></textarea><small>書いておくと、曲ができた後に Claude Code で「奏の依頼を進めて」と頼めます。空でもかまいません。</small></div><div class="row"><button class="prime" data-c="create">この内容で作る</button>'+''+'</div>'+'</div><dialog></dialog><div class="toast" role="status" hidden></div>';
 if(!home.sounds||home.more)guard(watchSounds)();
}
const minorKeys=['Am','Em','Bm','F#m','C#m','G#m','Dm','Gm','Cm','Fm','Bbm','Ebm'],majorKeys=['C','G','D','A','E','B','F#','F','Bb','Eb','Ab','Db'],keyName=k=>{const [,l,s,m]=/^([A-G])([#b]?)(m?)$/.exec(k);return ({'#':'嬰','b':'変'}[s]??'')+{C:'ハ',D:'ニ',E:'ホ',F:'ヘ',G:'ト',A:'イ',B:'ロ'}[l]+(m?'短調':'長調')},keyOptions=now=>[...majorKeys,...minorKeys].map(k=>'<option value="'+k+'"'+(k===now?' selected':'')+'>'+keyName(k)+' '+k+'</option>').join('');
// ---- Drawing --------------------------------------------------------------------------
const arts=p=>artsOf(instruments[p.inst]);
// 練習 shows the music and plays it; nothing in it can be changed by a slip of the hand.
/** Another page while practising. What sounds, and where, stays as it is. */
function turnPage(d){
 if(faceNow()==='print'){S.free=S.print.turn(d);return backKey()}
 const s=sheetOf.get(),to=s.turn(d);
 if(s.paged){if(to==null)return;S.bar=S.freeBar=to;S.free=true;drawView();S.free=s.away(barNow())}else{S.free=true;S.freeBar??=barNow()}
 backKey();
}
// The staves of 練習 are the same sheet as on the phone and the tablet.
const sheeting=()=>S.mode==='practice'&&S.view==='score'&&S.piece.parts.length>0;
const choice=planChoice({id:()=>S.id+(S.layout==='part'?':'+S.part:''),kind:()=>S.layout==='part'?'part':'full',sheet:()=>sheetOf.now,full:()=>!!S?.full,old:()=>S.layout==='full'?barsKept(S.id):null,changed(plan){if(S.layout==='full'){if(plan.bars.how==='fixed')S.span=plan.bars.n;keepBars(S.id,plan.bars.how==='fixed'?plan.bars.n:null)}draw()},begin(){dropText(S.writing);S.writing=null}});
const beside=()=>S?.full&&S.writing&&!choice.cutting?besideOf($('.cwrite')):0;
let room=null;
const sheetOf={now:null,clear(){this.now?.clear();this.now=null},get(){
 const failed=e=>{fail(e);inkNow()};
 return this.now??=createSheet($('.cview'),{name:'cpaper',state:()=>S,look:()=>[[...S.sel],[...S.mute],[...S.solo]],plan:choice.plan,flow:choice.flow,auto:()=>4,cutting:()=>choice.cutting,cut:choice.cut,beside,on,
   ink:{rev:()=>S.ink.rev+':'+(S.writing?.picked??[]).join(),picked:()=>S.writing?.picked??[],pickAt:low=>{S.writing.pickUp=low},hold:v=>{S.writing.held=v},moved:l=>S.ink.putAll(l).then(inkNow,failed),pick:l=>{S.writing.picked=l;S.writing.settled=false;inkNow()},home:(map,to)=>giveHome(S.writing,S.ink,map,to,S.piece).then(inkNow,failed),marks:()=>S.ink.marks,draft:()=>S.writing?.text,tool:()=>S?.writing?.tool,color:()=>S.writing.color,add:m=>S.ink.add(m).then(inkNow,failed),remove:id=>S.ink.remove(id).then(inkNow,failed),text:m=>writeText(root,S.writing,m,{ink:S.ink,mark:'data-c="inkPut"',now:()=>{inkNow();if(resized.late&&!typing()){resized.late=false;setTimeout(()=>S&&draw(),200)}},fail:failed})}});
}};
let width=0;
function resized(){if(!S)return;if(typing()&&innerWidth===width){resized.late=true;return}draw()}
onPenKey({active:()=>!!root&&!root.hidden&&!!S&&sheeting()&&faceNow()!=='print'&&!choice.cutting,writing:()=>!!S.writing,act:a=>{
 if(a==='next'||a==='prev')return turnPage(a==='next'?1:-1);if(a==='ink')return setMode(S.writing?'practice':'ink');dropText(S.writing);Promise.resolve(penTool(a,S.writing,S.ink)).then(inkNow,fail)}});
const backKey=()=>{const k=$('.cback');if(k)k.hidden=!((S.mode==='practice'||faceNow()==='print')&&S.free)};
function setFull(on){S.full=on;standPower(on);root.classList.toggle('full',on);root.classList.remove('hud');draw()}
const modeNow=()=>S.writing?'ink':S.mode,modeKeys=()=>[['practice','練習'],['compose','作曲'],['ink','書き込み']].map(([k,t])=>'<button data-c="mode:'+k+'" class="'+(modeNow()===k?'on':'')+'" aria-pressed="'+(modeNow()===k)+'">'+t+'</button>').join('');
/** 書き込み is 練習 with the tools out. */
function inkNow(){const el=$('.cwrite');if(!el)return;el.hidden=!S.writing;root.classList.toggle('drawing',!!S.writing?.tool);root.classList.toggle('inking',!!S.writing);if(S.writing)fresh(el,(S.full?'<button class="fold" data-c="mode:practice" aria-label="書き込みを終える">›</button>':'')+inkBar('data-c',S.writing,S.ink,S.piece,inkStatus(S.id,S.ink.waiting)));pickBand(S.writing,{ink:()=>S.ink,turn:turnPage,now:inkNow,fail:e=>{fail(e);inkNow()}});if(sheeting()&&sheetOf.now){if(sheetOf.now.info&&sheetOf.now.beside!==beside())return drawView();sheetOf.now.ink()}room?.now()}
// Marks from another device, or word that ours have arrived. What is being typed is left alone.
onInk(async seen=>{const own=S;if(!own?.ink)return;if(seen.has(own.id))await own.ink.reload();if(S===own)inkNow()});
function setMode(m){
 if(m!=='compose'&&S.print?.reviewing())S.print.fix.close();
 if(m==='ink'&&faceNow()==='print'){S.face='typed';toast('書き込みは「打ち込み」の譜面に付きます')}
 if(m==='ink'){if(S.mode!=='practice')setMode('practice');root.classList.remove('hud');choice.close();S.writing??={tool:'pen',color:0};return draw()}
 if(S.writing){dropText(S.writing);S.writing=null;root.classList.remove('hud');if(m===S.mode)return draw()}
 if(m===S.mode)return;if(S.full){S.full=false;standPower(false);root.classList.remove('full','hud')}choice.close();const kept={view:S.view,layout:S.layout,tool:S.tool};S.mode=m;S.sel=new Set();S.input=false;if(sound.playing())halted();Object.assign(S,S.other??(m==='practice'?{view:'score',layout:'full',tool:'pick'}:{view:'form',layout:'full',tool:'draw'}));S.other=kept;S.free=false;page(S.at);drawn=null;draw();
}
function draw(){
 if(!S)return;width=innerWidth;root.classList.toggle('practising',S.mode==='practice');if(!root.querySelector('.cbody'))root.innerHTML='<header class="ctop"></header><div class="csub"></div><div class="cbody"><nav class="cparts" aria-label="パート"></nav><div class="csheets"><div class="cprint" hidden></div><main class="cview" tabindex="-1"></main><button class="cturn" data-c="turnPage:-1" aria-label="前のページ">‹</button><button class="cturn next" data-c="turnPage:1" aria-label="次のページ">›</button><button class="cback prime" data-c="return" hidden>再生中の小節へ戻る</button><button class="cpen" data-c="mode:ink" aria-label="書き込む">✎</button><div class="cwrite" hidden></div><section class="cfine" aria-label="細かい音価" hidden></section></div><aside class="cside"></aside></div><div class="cjumps" role="group" aria-label="練習番号へ移る"></div><div class="cplay"></div><nav class="ctabs"></nav><nav class="cmodes" aria-label="この曲の画面"></nav><dialog></dialog><div class="toast" role="status" hidden></div>';
 $('.ctop').innerHTML='<button data-c="leave:shelf" aria-label="'+(backTo==='棚'?'音楽棚へ戻る':'プレイヤーへ戻る')+'">‹ '+backTo+'</button><div class="csong"><b>'+esc(S.piece.title)+'</b><small>作曲　'+keyName(S.piece.key.name)+'　'+S.piece.meters[0].meter+'　'+S.piece.bars+' 小節　<span class="state"></span></small></div><div class="seg modes">'+modeKeys()+'</div><div class="grow"></div>'+(S.print?'<div class="seg face" role="group" aria-label="見る譜面">'+[['print','原譜'],['typed','打ち込み'],['both','並べる']].map(([k,t])=>'<button data-c="face:'+k+'" class="'+(faceNow()===k?'on':'')+'" aria-pressed="'+(faceNow()===k)+'">'+t+'</button>').join('')+'</div>':'')+(S.mode==='practice'&&S.piece.parts.length&&faceNow()!=='print'?'<select class="cshow" aria-label="表示する楽譜"><option value="">スコア</option><option value=":sounding"'+(S.layout==='full'&&!S.steady?' selected':'')+'>スコア（鳴る楽器だけ）</option>'+S.piece.parts.map(p=>'<option value="'+p.id+'"'+(S.layout==='part'&&p.id===S.part?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select>'+(S.layout==='full'?(b=>barsSelect(b.how==='fixed'?b.n:4,'class="cspan"',b.how))(choice.plan().bars):'')+'<button data-c="layoutset">紙面</button>':'')+(S.mode==='practice'&&S.piece.parts.length?'<button data-c="full">'+(S.full?'戻す':'全画面')+'</button>':'')+'<button data-c="settings">曲の設定</button><button data-c="phone">スマホへ</button><button data-c="export">書き出す</button>';mark();
 partsList();toolbar();sides();jumps();bar();drawView();
}
/** 練習番号. Pressed while it sounds, it goes on from there. */
let jumped=0;
function jumps(){const el=$('.cjumps');if(!el)return;S.marks=marksOf(S.piece);jumped=0;el.innerHTML=(S.from?'<button data-c="before" class="cfrom">前の練習位置　'+S.from.bar+'小節へ</button>':'')+S.marks.map(m=>'<button data-c="goBar:'+m.bar+'" title="'+esc(markText(m))+'">'+esc(markWord(m))+(m.name&&m.name!==markWord(m)?'<small>'+esc(m.name)+'</small>':'')+'</button>').join('');jumpNow()}
function jumpNow(){const el=$('.cjumps');if(!el||!S.marks)return;const m=markAt(S.marks,barNow());if(m.bar===jumped)return;jumped=m.bar;for(const b of el.querySelectorAll('[data-c^=goBar]')){const on=b.dataset.c==='goBar:'+m.bar;b.classList.toggle('on',on);if(on&&el.clientWidth)el.scrollTo({left:b.offsetLeft-el.clientWidth/2+b.clientWidth/2,behavior:'smooth'})}}
/** Only the page. A turn while the music plays touches nothing else. */
function drawView(){
 if(!$('.cview').dataset.turns){$('.cview').dataset.turns=1;room=clearOf($('.cview'),{top:[$('.ctop')],bottom:[$('.cplay')],on:()=>!!S?.full&&S.mode==='practice'});pageTurns($('.cview'),{turn:d=>{if(S?.mode==='practice')turnPage(d)},may:()=>S?.mode!=='practice'||!choice.cutting&&!typing()&&mayTurn(S.writing),full:()=>S?.full&&S.mode==='practice',middle:()=>root.classList.toggle('hud')});pageTurns($('.cprint'),{turn:d=>turnPage(d),full:()=>S?.full&&S.mode==='practice',middle:()=>root.classList.toggle('hud')})}
 backKey();const face=faceNow();$('.cprint').hidden=face==='typed';$('.cview').hidden=face==='print';root.classList.toggle('printing',face==='print');root.classList.toggle('fixing',face!=='typed'&&S.print.reviewing());
 if(face==='typed')S.print?.rest();else{S.print.mount($('.cprint'));S.print.show(barNow(),face==='both'&&S.free?{near:S.bar}:{stay:S.free})}
 if(face==='print'){S.follow=()=>{};S.map=null;drawn=null;return inkNow()}
 if(sheeting()){
   const v=$('.cview');v.style.overflow='auto';const s=sheetOf.get();S.map=null;if(drawn!=='sheet')v.textContent='';s.paint(S.at,S.free?S.freeBar??S.bar:null);S.rows=s.leaf?.rows;const i=s.info;if(i.span)[S.bar]=i.span;S.follow=(t,moving)=>s.follow(t,!!moving);drawn='sheet';return inkNow();
 }
 sheetOf.clear();const v=$('.cview'),y=drawn===S.view&&S.view!=='roll'?v.scrollTop:0;v.textContent='';v.style.overflow=S.view==='roll'?'hidden':'auto';
 if(!S.piece.parts.length)v.innerHTML='<div class="form"><h2>まだ楽器がありません</h2><p>左の「＋ 楽器を足す」から始めます。</p></div>',S.follow=()=>{};
 else{const r={form,score,roll,mix:mixer}[S.view](v,S,on);S.follow=r.x;S.rows=r.rows;v.scrollTop=y;S.follow(S.at);
 }
 inkNow();
 drawn=S.view;
}
function partsList(){let last='';$('.cparts').innerHTML=S.piece.parts.map(p=>{const f=instruments[p.inst].family,l=isLocked(p.id);return (f!==last?'<div class="fam" style="--c:'+colorOf(p)+'">'+(last=f)+'</div>':'')+'<div class="part '+(p.id===S.part?'sel ':'')+(heard(p.id)?'':'off')+'" style="--c:'+colorOf(p)+'"><button class="nm" data-c="part:'+p.id+'">'+esc(p.name)+'</button><button class="m '+(S.mute.has(p.id)?'act':'')+'" data-c="mute:'+p.id+'" aria-pressed="'+S.mute.has(p.id)+'" title="消音" aria-label="'+esc(p.name)+'を消音">消</button><button class="'+(S.solo.has(p.id)?'act':'')+'" data-c="solo:'+p.id+'" aria-pressed="'+S.solo.has(p.id)+'" title="このパートだけ聴く" aria-label="'+esc(p.name)+'だけ聴く">独</button><button class="l '+(l?'act':'')+'" data-c="lock:'+p.id+'" aria-pressed="'+l+'" title="固定。Claude は変えられない" aria-label="'+esc(p.name)+'を固定">固</button></div>'}).join('')+'<div class="row" style="padding:9px 4px"><button data-c="add" class="grow">＋ 楽器を足す</button></div>'}
const seg=(k,list)=>'<div class="seg" role="group">'+list.map(([v,t])=>'<button data-c="set:'+k+':'+v+'" class="'+(String(S[k])===String(v)?'on':'')+'" aria-pressed="'+(String(S[k])===String(v))+'">'+t+'</button>').join('')+'</div>';
// The button names the value in use when the row has none for it.
const fineKey=()=>{const own=!lengths.some(([v])=>v===S.step);return '<button data-c="fine" class="'+(own?'on':'')+'" aria-expanded="'+S.fine+'" title="32分〜1024分、付点、連符">'+(own?unitName(S.unit):'細かく')+' ▾</button>'};
function fineBox(){
 const el=$('.cfine'),key=el.contains(document.activeElement)&&document.activeElement.dataset.c,show=S.fine&&S.mode==='compose'&&['roll','score'].includes(S.view)&&S.piece.parts.length>0;
 el.hidden=!show;el.innerHTML=show?fineWindow(S.unit):'';if(key)el.querySelector('[data-c="'+key+'"]')?.focus({preventScroll:true});
}
function toolbar(){
 fineBox();
 const tabs=cls=>views.map(([k,t,i])=>'<button data-c="view:'+k+'" class="'+(S.view===k&&faceNow()!=='print'?'on':'')+'">'+(cls?'<span style="display:block;font-size:17px">'+i+'</span>':'')+t+'</button>').join('');$('.ctabs').innerHTML=tabs(1);$('.cmodes').innerHTML=modeKeys();
 const history='<button data-c="undo"'+(S.undo.length?'':' disabled')+' aria-label="取り消す">↶ 取消</button><button data-c="redo"'+(S.redo.length?'':' disabled')+' aria-label="やり直す">↷</button>',write=seg('tool',[['draw','✎ 置く'],['pick','選ぶ'],['erase','消す']].slice(0,S.view==='score'?2:3))+seg('step',lengths.filter(([v])=>v<=2*Q))+fineKey(),pages='<button data-c="page:-1" aria-label="前の小節">‹</button><button data-c="page:1" aria-label="次の小節">›</button>',span=seg('span',barChoices.map(n=>[n,n===16?'16小節':n]));
 $('.csub').innerHTML='<div class="seg views">'+tabs()+'</div><div class="tools">'+(S.view==='roll'?write+history+'<button data-c="record">● 弾いて入れる</button>'+pages+span:S.view==='score'?seg('layout',[['full','スコア譜'],['part','パート譜']])+'<button data-c="set:pitch:'+(S.pitch==='written'?'concert':'written')+'" class="'+(S.pitch==='written'?'on':'')+'" aria-pressed="'+(S.pitch==='written')+'" title="奏者が読む高さで書く。外すと実音">移調譜</button><button data-c="paper">印刷</button>'+(S.layout==='full'?'<div class="seg" role="group" aria-label="スコアの行">'+[[true,'steady','行を固定'],[false,'sounding','鳴る楽器だけ']].map(([k,o,t])=>'<button data-c="rows:'+o+'" class="'+(S.steady===k?'on':'')+'" aria-pressed="'+(S.steady===k)+'">'+t+'</button>').join('')+'</div>'+pages+span:'<button data-c="turn:-1">‹ 前の楽器</button><button data-c="turn:1">次の楽器 ›</button>')+write+history:'<span class="dim">範囲　'+(S.range?'第'+S.range[0]+'〜'+S.range[1]+'小節':'曲全体')+'</span>'+(S.range?'<button data-c="whole">曲全体に戻す</button>':'')+history)+'</div>';
}
function ways(){const w=wayOf(S);return '<div class="seg" role="group" aria-label="音">'+[['light','軽い音'],['final','仕上げの音']].map(([k,t])=>'<button data-c="way:'+k+'" class="'+(w.way===k?'on':'')+'" aria-pressed="'+(w.way===k)+'">'+t+'</button>').join('')+'</div>'+(w.way==='light'?'<button data-c="speed" class="'+(w.speed!==1?'on':'')+'">速さ '+Math.round(w.speed*100)+'%</button>':'')}
function bar(){
 const k=sound.kind(),el=$('.cplay');if(!el)return;
 // While the thumb is held the bar stays as it is, or it would slip out of the hand.
 if(S.held!=null&&el.querySelector('.seek'))return;const t=timeOf(S.piece)(S.at);
 el.innerHTML='<button class="play prime" data-c="play" aria-label="'+(k?'停止':'再生')+'">'+(k?'■':'▶')+'</button><span class="ctime">'+timeText(t)+'</span><input class="seek" type="range" min="0" max="'+(S.piece.end-1)+'" step="1" value="'+S.at+'" aria-label="再生位置"><button data-c="loop" class="'+(S.loop?'on':'')+'" aria-pressed="'+S.loop+'">↻ くり返し</button>'+(S.mode==='practice'?ways():'')+'<span class="ckind '+(k??'')+'">'+(!S.sounds?'音源の準備がまだです':k==='final'?'仕上げの音':k==='light'?'軽い音':k==='draft'?(S.rec?'録音中':'仮の音　仕上げを準備中'):'停止中')+'</span>';
}
const timeText=t=>barOf(S.piece,S.at)+' 小節　'+(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0');
const slider=(name,key,v,lo,hi,stepBy,unit='')=>'<label class="sl">'+name+'<input type="range" data-s="'+key+'" min="'+lo+'" max="'+hi+'" step="'+stepBy+'" value="'+v+'"><output>'+Math.round(v*100)/100+unit+'</output></label>';
function sides(){
 const el=$('.cside');if(!el||!S)return;const p=part(),y=el.scrollTop,had=$('#say')?.value??S.say??'';el.classList.toggle('low',S.low&&innerWidth<=860);
 const head='<button class="grab" data-c="low" aria-expanded="'+!S.low+'">'+(S.low?'▲ 開く':'▼ たたむ')+'</button><div class="seg">'+[['ai','Claude と'],['note','音'],['fx','音色・効果']].map(([k,t])=>'<button data-c="side:'+k+'" class="grow '+(S.side===k?'on':'')+'">'+t+'</button>').join('')+'</div>';
 if(S.side==='ai'){
   const asks=S.meta.requests??[],groups=[];for(const v of S.meta.versions.filter(v=>!v.became).reverse()){const g=groups.at(-1);if(g&&!v.name&&!g[0].name&&g[0].by===v.by&&g.length<40)g.push(v);else groups.push([v])}
   const r=S.report,marks=r?[...r.remarks,...r.checks??[]].filter(m=>!S.range||!m.bars||String(m.bars).split(',').some(b=>{const [a,z=a]=b.split('-').map(Number);return a<=S.range[1]&&z>=S.range[0]})):[];
   el.innerHTML=head+'<div class="ask"><textarea id="say" maxlength="2000" placeholder="例　頂点をもっと壮大に。ホルンを厚くして、最後は静かに終わって" aria-label="Claude への依頼"></textarea><div class="row"><small class="grow">範囲　<b>'+(S.range?'第'+S.range[0]+'〜'+S.range[1]+'小節':'曲全体')+'</b></small><button class="prime" data-c="ask">依頼に入れる</button></div></div>'+asks.slice(-6).reverse().map(a=>'<div class="hint '+(a.done?'done':'')+'"><b>'+(a.done?'✓ ':'依頼　')+(a.phone?'スマホから　':'')+(a.section?esc(a.section)+'　':'')+(a.from?'第'+a.from+'〜'+a.to+'小節　':'')+(a.parts?.length?esc(a.parts.map(id=>S.piece.parts.find(p=>p.id===id)?.name??id).join('、'))+'　':'')+(a.heard?versionText(a.heard)+'を聴いて　':'')+'</b>'+esc(a.text)+(a.reply?'<br>'+esc(a.reply):'')+(a.done?'':'<br><button data-c="unask:'+a.id+'">取り下げる</button>')+'</div>').join('')+(asks.some(a=>!a.done)?'<div class="row"><small class="grow">Claude Code で次のように頼むと始まります。</small><button data-c="copyAsk">「奏の依頼を進めて」をコピー</button></div>':'')+
   '<h3>演奏</h3><div class="seg" role="group" aria-label="演奏と音">'+[[2,'新しい演奏と音'],[1,'前の音']].map(([k,t])=>'<button class="grow '+((S.piece.sound??1)===k?'on':'')+'" aria-pressed="'+((S.piece.sound??1)===k)+'" data-c="sound:'+k+'">'+t+'</button>').join('')+'</div><div class="row"><small class="grow">'+(S.piece.sound===2?'フレーズの山や、奏者どうしの聴き合いが入ります。':'0.19 までと同じ音です。')+'</small>'+(S.piece.sound===2?'<button data-c="taste">好みを教える</button>':'')+'</div><h3>版</h3><div>'+groups.slice(0,S.more?200:8).map((g,i)=>'<div class="ver '+(i?'':'on')+'"><b>'+esc(g[0].name??g[0].summary??'')+'</b><small>'+(g.length>1?versionText(g.at(-1).version).replace('版','')+'〜'+versionText(g[0].version).replace('第',''):versionText(g[0].version))+'　'+esc(g[0].by)+(g.length>1?'　'+g.length+' 回の変更':'')+'　'+new Date(g[0].at).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'})+'</small><div class="row">'+(i?'<button data-c="hear:'+g[0].version+'" class="'+(S.hear===g[0].version?'on':'')+'">'+(S.hear===g[0].version?'今の版へ':'聴く')+'</button><button data-c="restore:'+g[0].version+'">この版に戻す</button>':'')+'<button data-c="nameIt:'+g[0].version+'">名前</button></div></div>').join('')+(groups.length>8&&!S.more?'<button data-c="more">前の版も見る</button>':'')+'</div><h3>聴き取り</h3>'+(r?'<small>第'+r.version+'版　音量 '+r.loudness.integrated+' LUFS　静かな所との差 '+r.loudness.range+'　長さ '+(r.seconds/60|0)+':'+String(Math.round(r.seconds%60)).padStart(2,'0')+'</small>'+marks.slice(0,8).map(m=>'<div class="hint"><b>'+(m.bars?'第'+m.bars+'小節　':'')+esc(m.kind)+'</b>　'+esc((m.part?(S.piece.parts.find(p=>p.id===m.part)?.name??m.part)+'　':'')+(m.notes??m.hint))+(m.bars?'<br><button data-c="see:'+parseInt(m.bars)+':'+(m.part??'')+'">スコアで見る</button>':'')+'</div>').join(''):'<small>再生して仕上げの音ができると、音量の釣り合いや息継ぎの指摘が出ます。</small>')+'<details class="setup"><summary>AI アプリの設定</summary><div class="setupBody"><small>確認中…</small></div></details>';
   $('#say').value=had;$('.setup').ontoggle=e=>{if(e.target.open)guard(setup)()};
 }else if(!p)el.innerHTML=head;
 else if(S.side==='note'){
   const ns=chosen(),n=ns[0],now=a=>ns.length?ns.every(n=>n.art===a):S.pen===a,has=k=>ns.length&&ns.every(n=>({accent:n.accent===1,marcato:n.accent===2,short:n.short,tenuto:n.tenuto,swell:n.swell===2,crescendo:n.swell===1,diminuendo:n.swell===-1})[k]),play=(k,d)=>n.play?.[k]??d;
   const fineness=n&&(n.dur<Q/8||n.at%(Q/8))?1e4:100; // two places say nothing about a 1024th
   el.innerHTML=head+(n?'<div><h2>'+esc(p.name)+'　'+(ns.length>1?ns.length+' 個の音':esc(pitchName(n)))+'</h2><small>第'+barOf(S.piece,n.at)+'小節 '+Math.round(((n.at-S.piece.starts[barOf(S.piece,n.at)])/Q+1)*fineness)/fineness+'拍目　長さ '+Math.round(n.dur/Q*fineness)/fineness+' 拍</small></div>':'<div><h2>'+esc(p.name)+'</h2><small>音を選ぶと、その音を変えられます。選んでいない間は、次に置く音の奏法です。</small></div>')+'<h3>奏法</h3><div class="arts">'+arts(p).map(a=>'<button data-c="art:'+a+'" class="'+(now(a)?'on':'')+'">'+articulations[a]+'<small>'+(artHint[a]??'')+'</small></button>').join('')+'</div>'+(n?'<h3>記号</h3><div class="arts">'+[['accent','アクセント','＞'],['marcato','強いアクセント','＾'],['short','短く','・'],['tenuto','十分に保つ','－'],['swell','膨らませる','＜＞'],['crescendo','だんだん強く','＜'],['diminuendo','だんだん弱く','＞']].map(([k,t,g])=>'<button data-c="sign:'+k+'" class="'+(has(k)?'on':'')+'">'+t+'<small>'+g+'</small></button>').join('')+'</div><h3>この音の演奏</h3>'+slider('強さ','play.vel',Math.round(play('vel',dynamicsOf(p)(n.at)*100)),1,100,1)+slider('タイミング','play.push',play('push',0),-60,60,1,' ms')+slider('立ち上がり','play.atk',play('atk',50),0,100,1)+slider('つなぎの滑り','play.glide',play('glide',30),0,100,1)+slider('ビブラート','play.vib',play('vib',50),0,100,1)+'<div class="row"><button data-c="plain">演奏を元に戻す</button><button data-c="dup">次へ複製</button><button data-c="del">消す</button></div>':'');
 }else{
   const d=instruments[p.inst],m=S.piece.mix[p.id]??{},l=isLocked(p.id);
   el.innerHTML=head+'<div><h2>'+esc(p.name)+'</h2><small>'+(d.synth||d.patch||d.strokes&&!d.strokes.bd?'奏のエンジンが合成する音':d.shift?'近い楽器の録音を、管の長さに合わせて作り変えた音':'奏者の録音をもとに演奏')+(l?'　固定中':'')+'</small></div><fieldset style="border:0;padding:0;margin:0;display:grid;gap:10px"'+(l?' disabled':'')+'><h3>演奏</h3>'+(d.synth||d.patch||Object.values(d.strokes??{}).some(s=>s.patch)?'':slider('人数','mix.players',m.players??d.players,1,8,1,' 人'))+slider('人らしさ','mix.human',m.human??1,0,3,.1)+slider('立ち上がり','mix.attack',m.attack??1,.2,4,.1)+(d.keys||d.ring?slider('ペダル','mix.pedal',m.pedal??0,0,1,1):'')+'<h3>席と響き</h3>'+slider('音量','mix.gain',m.gain??0,-24,12,.5,' dB')+slider('左右','mix.pan',m.pan??d.seat[0],-1,1,.02)+slider('奥行き','mix.depth',m.depth??d.seat[1],0,1,.02)+slider('残響','mix.wet',m.wet??d.wet??1,0,3,.05)+slider('広がり','mix.width',m.width??(d.patch||d.strokes?.95:d.own?.75:.45),0,2,.05)+'<h3>音作り</h3>'+slider('低域','mix.low',m.low??0,-12,12,.5,' dB')+slider('中域','mix.mid',m.mid??0,-12,12,.5,' dB')+slider('高域','mix.high',m.high??0,-12,12,.5,' dB')+slider('高域を切る','mix.lp',m.lp??20000,80,20000,20,' Hz')+slider('キックで沈む','mix.duck',m.duck??0,0,1,.05)+slider('コーラス','mix.chorus',m.chorus??0,0,1,.05)+slider('粗さ','mix.crush',m.crush??0,0,1,.05)+slider('まとまり','mix.comp',m.comp??0,-40,0,1,' dB')+slider('ひずみ','mix.drive',m.drive??0,0,6,.1)+slider('こだま','mix.echo',m.echo??0,0,1,.05)+'<div class="row"><button data-c="mixPlain">初めの設定に戻す</button><button data-c="rename">名前</button><button data-c="dropPart">楽器を外す</button></div></fieldset><h3>全体</h3>'+slider('残響の長さ','master.hall',S.piece.master.hall??2.3,.4,6,.1,' 秒')+slider('残響の量','master.wet',S.piece.master.wet??1,0,2.5,.05)+slider('仕上げ音量','master.target',S.piece.master.target??-16,-24,-6,.5,' LUFS')+slider('全体のひずみ','master.drive',S.piece.master.drive??0,0,6,.1);
 }
 if(faceNow()!=='typed'&&S.print.reviewing()){el.querySelector('.seg')?.insertAdjacentHTML('beforebegin',S.print.card());el.scrollTop=0;return}
 el.scrollTop=y;
}
async function setup(){const s=await api('setup'),label={none:'未設定',ready:'使えます',other:'別の場所の奏を指しています',off:'止められています',absent:'見つかりません'};const b=root.querySelector('.setupBody');if(b)b.innerHTML='<p class="dim">使うアプリの「追加」を押し、そのアプリを開き直します。元の設定は同じ場所に控えを残します。</p>'+[['claude','Claude Code'],['codex','Codex']].map(([k,t])=>'<div class="row"><span class="grow"><b>'+t+'</b>　<small>'+label[s[k]]+'</small></span>'+(s[k]==='ready'||s[k]==='absent'?'':'<button data-c="register:'+k+'">'+(s[k]==='none'?'追加':'この奏に直す')+'</button>')+'</div>').join('')}
// ---- What the views report -------------------------------------------------------------
const on={heard,locked:isLocked,refuse,redraw:()=>draw(),
 view:v=>{if(faceNow()==='print')S.face='typed';S.view=v;S.low=innerWidth<=860;S.side=v==='roll'?'note':v==='mix'?'fx':v==='form'?'ai':S.side;page(S.at);draw()},
 part:(id,quiet)=>{if(id===S.part)return;S.part=id;S.sel=new Set();S.scroll=null;const p=part();if(!arts(p).includes(S.pen))S.pen=arts(p)[0];if(S.side==='ai'&&S.view==='mix')S.side='fx';if(quiet){partsList();sides()}else draw()},
 seek:t=>{S.held=null;S.free=false;S.at=Math.max(0,Math.min(S.piece.end-1,Math.round(t)));S.follow?.(S.at);S.print?.follow(barNow(),false);backKey();bar();jumpNow();if(active())guard(start)()},
 range:(r,name)=>{S.range=r;toast(name+'（第'+r[0]+'〜'+r[1]+'小節）を選びました');draw()},
 pick:(id,n,more)=>{if(S.mode==='practice')return on.seek(n.at);S.part=id;S.sel=new Set(more?[...S.sel,n.id]:[n.id]);S.side='note';S.at=n.at;sound.note(S.piece,part(),n);draw()},
 select:(ids,full)=>{S.sel=new Set(ids);if(ids.length)S.side='note';if(full)draw();else sides()},
 audition:n=>sound.note(S.piece,part(),{art:S.pen,dur:Q/2,...n}),
 add:(at,midi,stroke,dur=S.step,quiet)=>edit('音を置く',(P,p)=>{const d=instruments[p.inst];if(!d.strokes&&(midi<d.range[0]||midi>d.range[1]))throw Error(p.name+'の音域の外です');const b=barOf(P,at),n={at,dur:Math.min(dur,P.end-at),midi:stroke?60:midi,...(stroke?{stroke}:{}),art:S.pen};if(p.notes.some(x=>x.at===at&&x.midi===n.midi&&x.stroke===stroke))throw Error('同じ場所に同じ音があります');void b;p.notes.push(n);if(!quiet)sound.note(P,p,n);return [n]}),
 move:({dt=0,dm=0,len=0})=>edit(len?'音の長さを変える':'音を動かす',(P,p)=>{const d=instruments[p.inst],ns=p.notes.filter(n=>S.sel.has(n.id)),low=Math.min(...ns.map(n=>n.at));for(const n of ns){n.at+=Math.max(dt,-low);n.midi+=dm;if(len)n.dur=Math.max(Math.min(Q/8,n.dur,S.step),n.dur+len);if(!d.strokes&&(n.midi<d.range[0]||n.midi>d.range[1]))throw Error(p.name+'の音域の外です');if(n.at>=P.end)throw Error('曲の終わりを越えます')}return ns}),
 erase:ids=>edit('音を消す',(P,p)=>{const x=new Set(ids);p.notes=p.notes.filter(n=>!x.has(n.id));return []}),
 curve:pts=>edit('強弱の曲線',(P,p)=>{
   // A drawn line becomes points a sixteenth apart at most, then only those that bend it.
   const grid=Q/2,by=new Map();for(const [t,v] of pts)by.set(Math.max(0,Math.min(P.end-1,Math.round(t/grid)*grid)),v);const keys=[...by.keys()].sort((a,b)=>a-b);if(keys.length>1)for(let i=1;i<keys.length;i++)for(let t=keys[i-1]+grid;t<keys[i];t+=grid)by.set(t,by.get(keys[i-1])+(by.get(keys[i])-by.get(keys[i-1]))*(t-keys[i-1])/(keys[i]-keys[i-1]));
   let line=[...by].sort((a,b)=>a[0]-b[0]);line=line.filter((q,i)=>{const a=line[i-1],b=line[i+1];return !a||!b||Math.abs(a[1]+(b[1]-a[1])*(q[0]-a[0])/(b[0]-a[0])-q[1])>.02});
   const a=line[0][0],z=line.at(-1)[0]+grid,lev=dynamicsOf(p),after=lev(Math.min(z,P.end-1)),run=p.dynamics.findLast(d=>d.at<=z),old=p.dynamics.filter(d=>d.at<a||d.at>=z);
   const made=line.flatMap(([at,v],i)=>[{at,level:Math.round(v*100)/100},...(i<line.length-1?[{at,ramp:true}]:[])]);if(z<P.end&&!old.some(d=>d.at===z&&!d.ramp)){made.push({at:z,level:Math.round(after*100)/100});if(run?.ramp&&run.at<z)made.push({at:z,ramp:true})}
   if(a>0&&!old.some(d=>d.at<a))old.push({at:0,level:Math.round(lev(0)*100)/100});p.dynamics=[...old,...made].sort((x,y)=>x.at-y.at||(x.ramp?1:0)-(y.ramp?1:0))}),
 mix:(id,m)=>edit('音の調整',P=>{P.mix[id]={...P.mix[id],...m}},{id})
};
const page=t=>{S.bar=Math.max(1,Math.floor((barOf(S.piece,t)-1)/S.span)*S.span+1)};
// ---- Listening ------------------------------------------------------------------------
// The tempo map of a piece is asked for at every frame; a piece never changes in place.
const clocks=new WeakMap(),timeOf=P=>{if(!clocks.has(P))clocks.set(P,clock(P));return clocks.get(P)};
// How it is heard while practising. Editing always uses the finished sound.
const wayOf=s=>s.mode==='practice'?{way:localStorage.getItem('kanade-way')==='final'?'final':'light',speed:s.speed??1}:{way:'final'};
let ordered=0; // the number of the last order; an older one that is still waiting gives up
// Sounding, or on its way to sound: either way a move of the place starts again from there.
const active=()=>!!S&&(sound.playing()||!!S.opening);
const halted=()=>{ordered++;S.opening=false;sound.stop()};
async function start(extra={}){
 const mine=++ordered,late=()=>mine!==ordered;
 if(!S.piece.parts.some(p=>p.notes.length)&&!extra.click)return toast('まだ音がありません。「打ち込み」で音を置いてください');
 const taped=p=>{const d=instruments[p.inst];return !d.patch&&!d.synth&&!d.own&&(!d.strokes||Object.values(d.strokes).some(v=>!v.patch))};
 if(!S.sounds&&S.piece.parts.some(p=>p.notes.length&&taped(p)))return dialog('<div id="soundCard"></div><div class="row"><button data-c="shut">閉じる</button></div>'),watchSounds();
 const s=S;S.opening=true;bar();
 if(s.hear&&!extra.click){const {piece}=await api('load',{piece:s.id,version:s.hear});if(late())return;const old=settle(piece),at=Math.min(s.at,old.end-1);await sound.play({id:s.id,piece:old,version:s.hear,mute:silenced(),...wayOf(s)},clock(old)(at));if(late())return;s.opening=false;if(s===S)S.sec=clock(old);return}
 await sound.play({id:s.id,piece:s.piece,version:s.dirty||s.saving?null:s.version,mute:silenced(),...wayOf(s),...extra},timeOf(s.piece)(s.at));if(late())return;s.opening=false;if(s!==S)return;S.sec=clock(S.piece);
 // An unsaved edit is saved while the draft plays, and its finished sound follows.
 if(s.dirty||s.saving){await save();if(!late()&&s===S&&sound.kind()==='draft'&&!s.dirty&&!extra.click)await sound.play({id:s.id,piece:s.piece,version:s.version,mute:silenced(),...wayOf(s)},Math.max(0,sound.position()))}
}
function tick(){
 requestAnimationFrame(tick);if(!S||root.hidden)return;const p=sound.position();if(p==null||S.held!=null)return;
 // What sounds may be the music before the last edit: its own clock tells the place.
 const heardNow=sound.piece()??S.piece,sec=timeOf(heardNow);let lo=0,hi=heardNow.end;for(let i=0;i<26;i++){const m=(lo+hi)/2;if(sec(m)<p)lo=m;else hi=m}
 if(S.loop&&S.range){const a=S.piece.starts[S.range[0]],z=S.piece.starts[Math.min(S.piece.bars,S.range[1])+1];if(lo>=z-1){S.at=a;guard(start)();return}}
 S.at=Math.min(S.piece.end-1,lo);const text=$('.ctime'),seek=$('.seek');if(text)text.textContent=timeText(Math.max(0,p));if(seek)seek.value=S.at;jumpNow();
 const face=faceNow();if(face!=='typed'&&S.print.follow(barNow(),S.free)&&S.free&&face==='print'){S.free=false;backKey()}
 if(face!=='print'&&sheeting()&&sheetOf.now){const away=sheetOf.now.away(barNow());if(!away&&sheetOf.now.paged&&S.free){S.free=false;backKey()}if(away&&!S.free){page(S.at);drawView();return}}
 else if(face!=='print'&&(S.view==='roll'||S.view==='score'&&S.layout==='full')){const b=barOf(S.piece,S.at);const away=b<S.bar||b>=S.bar+S.span;if(!away&&S.free){S.free=false;backKey()}if(away&&!S.free){page(S.at);drawView();return}}
 S.follow?.(S.at,!S.free);
}
// ---- Playing notes in ------------------------------------------------------------------
const board='awsedftgyhujkolp',held=new Map();
function takeKey(id,midi,down,vel){
 const p=part();if(!p||!S.input)return false;const d=instruments[p.inst],stroke=d.strokes?Object.keys(d.strokes)[midi%Object.keys(d.strokes).length]:undefined,m=stroke?60:midi;if(!stroke&&(m<d.range[0]||m>d.range[1])){if(down)toast(p.name+'の音域の外です。Z・X でオクターブを変えられます');return true}
 if(down&&held.has(id))return true;
 if(S.rec){const now=sound.position()??0;if(down){held.set(id,now);sound.note(S.piece,p,{midi:m,stroke,art:S.pen,dur:Q/2})}else{const a=held.get(id);held.delete(id);if(a!=null)S.rec.push({a,z:now,midi:m,stroke,vel})}return true}
 if(down){held.set(id,1);const chord=held.size>1&&S.chordAt!=null,at=chord?S.chordAt:S.at;if(on.add(at,m,stroke,S.step)){if(!chord)S.chordAt=at;S.at=Math.min(S.piece.end-1,at+S.step);page(S.at);draw()}}else{held.delete(id);if(!held.size)S.chordAt=null}
 return true;
}
function finishTake(){
 const takes=S.rec;S.rec=null;held.clear();if(!takes?.length)return;const sec=clock(S.piece),tickAt=x=>{let lo=0,hi=S.piece.end;for(let i=0;i<30;i++){const m=(lo+hi)/2;if(sec(m)<x)lo=m;else hi=m}return lo},snap=x=>Math.round(x/S.step)*S.step;
 edit('弾いて入れる',(P,p)=>{const made=[];for(const t of takes){if(t.z<0)continue;const at=snap(tickAt(Math.max(0,t.a))),dur=Math.max(S.step,snap(tickAt(t.z))-at);if(at>=P.end||p.notes.some(n=>n.at===at&&n.midi===t.midi&&n.stroke===t.stroke)||made.some(n=>n.at===at&&n.midi===t.midi&&n.stroke===t.stroke))continue;const n={at,dur,midi:t.midi,...(t.stroke?{stroke:t.stroke}:{}),art:S.pen,...(t.vel?{play:{vel:Math.max(1,Math.round(t.vel/1.27))}}:{})};made.push(n);p.notes.push(n)}
   // A held note ends where the next one of the line begins.
   made.sort((a,b)=>a.at-b.at);for(const [i,n] of made.entries()){const next=made.slice(i+1).find(m=>m.at>n.at);if(next&&n.at+n.dur>next.at)n.dur=next.at-n.at}const by=Map.groupBy(made,n=>n.at);for(const g of by.values()){const d=Math.max(...g.map(n=>n.dur));for(const n of g)n.dur=d}return made});
}
async function midiKeys(){if(!navigator.requestMIDIAccess)return;openCompose.midi=async()=>{const m=await navigator.requestMIDIAccess(),bind=()=>{for(const i of m.inputs.values())i.onmidimessage=e=>{const [s,k,v]=e.data;if(root.hidden||!S)return;if((s&240)===144&&v)takeKey('m'+k,k,true,v);else if((s&240)===128||(s&240)===144)takeKey('m'+k,k,false,v)}};bind();m.onstatechange=bind;return m.inputs.size}}
function keyUp(e){const i=board.indexOf(e.key.toLowerCase());if(S?.input&&i>=0&&held.has('k'+i))takeKey('k'+i,S.octave+i,false)}
function keys(e){
 if(e.isComposing||e.target.closest?.('input:not([type=range]),textarea,select')||$('dialog')?.open||!S){if(!S||$('dialog')?.open)e.stopPropagation();return}
 e.stopPropagation();const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase(),done=()=>e.preventDefault();
 if(e.target.matches?.('button')&&['Enter',' '].includes(e.key))return;if(e.target.matches?.('input[type=range]')&&e.key.startsWith('Arrow'))return;
 if(S.input&&!mod){if(k==='z'||k==='x'){S.octave=Math.max(24,Math.min(96,S.octave+(k==='z'?-12:12)));done();return toast('鍵盤の左端　'+pitchName({midi:S.octave}))}const i=board.indexOf(k);if(i>=0){done();if(!e.repeat)takeKey('k'+i,S.octave+i,true);return}if(k==='backspace'&&!S.sel.size){done();return}if(e.key===' '&&!S.rec){done();return guard(()=>{S.at=Math.min(S.piece.end-1,S.at+S.step);page(S.at);draw()})()}}
 if(e.key===' '){done();return guard(press)({target:$('.play')})}
 if(S.mode==='practice'){const d={ArrowLeft:-1,PageUp:-1,ArrowRight:1,PageDown:1}[e.key];if(d){done();return turnPage(d)}if(e.key==='Escape'&&S.full){done();return setFull(false)}if(!mod||k!=='z')return}
 if(mod&&k==='z'){done();return e.shiftKey?redo():undo()}if(mod&&k==='y'){done();return redo()}
 if(mod&&k==='a'&&part()){done();return on.select(part().notes.filter(n=>n.at>=S.piece.starts[S.bar]&&n.at<S.piece.starts[Math.min(S.piece.bars,S.bar+S.span-1)+1]).map(n=>n.id),true)}
 if(mod&&k==='c'&&S.sel.size){done();S.clip={notes:structuredClone(chosen()),from:Math.min(...chosen().map(n=>n.at))};return toast(S.clip.notes.length+' 個の音を控えました')}
 if(mod&&k==='v'&&S.clip){done();return edit('貼り付け',(P,p)=>{const d=instruments[p.inst],made=S.clip.notes.map(({id,...n})=>({...n,at:n.at-S.clip.from+S.at})).filter(n=>n.at<P.end&&!!n.stroke===!!d.strokes&&(n.stroke||n.midi>=d.range[0]&&n.midi<=d.range[1])&&!p.notes.some(x=>x.at===n.at&&x.midi===n.midi&&x.stroke===n.stroke));if(!made.length)throw Error('ここには貼り付けられません');p.notes.push(...made);return made})}
 if(e.key==='Escape'&&S.fine){S.fine=false;return toolbar()}
 if(e.key==='Escape'){if(S.input){S.input=false;toast('弾いて入れるのを終わりました')}S.sel=new Set();return draw()}
 if(S.sel.size){const move={ArrowUp:{dm:mod?12:1},ArrowDown:{dm:mod?-12:-1},ArrowLeft:{dt:-S.step},ArrowRight:{dt:S.step}}[e.key];if(move){done();if(e.shiftKey&&move.dt)return on.move({len:move.dt});if(on.move(move)&&move.dm&&chosen().length)sound.note(S.piece,part(),chosen()[0]);return}if(['Delete','Backspace'].includes(e.key)){done();return on.erase([...S.sel])}}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){done();return on.seek(S.at+(e.key==='ArrowLeft'?-1:1)*S.step)}if(e.key==='PageUp'||e.key==='PageDown'){done();return act('page:'+(e.key==='PageUp'?-1:1))}
}
// ---- Buttons ---------------------------------------------------------------------------
function dialog(html){const d=$('dialog');d.classList.remove('wide');d.onchange=null;d.innerHTML='<div>'+html+'</div>';if(!d.open)d.showModal();d.onclick=e=>{if(e.target===d&&!S?.clash)d.close()};d.oncancel=e=>{if(S?.clash)e.preventDefault()}}
// Sounds an AI has sent come first: try one, keep it, or put it away.
function addDialog(){
 const list=Object.entries(instruments).filter(([k])=>k.startsWith('u_')),mine=list.length?'<h3>送られた音</h3><div class="pcs">'+list.map(([id,d])=>'<div class="pc"><b>'+esc(d.name)+(d.state==='new'?'　<small>新着</small>':'')+'</b><small>'+(d.patch?'合成の音':'録音')+(d.by?'　'+esc(d.by):'')+'</small><div class="row"><button data-c="tryIt:'+id+'">試聴</button><button class="prime" data-c="addYes:'+id+'">足す</button>'+(d.state==='new'?'<button data-c="keepIt:'+id+'">残す</button>':'')+'<button data-c="dropIt:'+id+'">片付ける</button></div></div>').join('')+'</div>':'';
 const groups=Object.entries(Object.groupBy(Object.entries(instruments).filter(([k])=>!k.startsWith('u_')),([,i])=>i.family));
 return dialog('<h2>楽器を足す</h2><div class="jumps">'+groups.map(([f],i)=>'<button data-c="jump:'+i+'">'+f+'</button>').join('')+'</div>'+mine+groups.map(([f,l],i)=>'<h3 id="fam'+i+'">'+f+'</h3><div class="big">'+l.map(([id,i])=>'<button data-c="addYes:'+id+'"><b>'+i.name+'</b><small>'+(i.synth||i.patch?'合成の音':i.shift?'近い楽器の録音から作る　'+pitchName({midi:i.range[0]})+'〜'+pitchName({midi:i.range[1]}):i.strokes?Object.keys(i.strokes).length+' 種の打楽器':'音域 '+pitchName({midi:i.range[0]})+'〜'+pitchName({midi:i.range[1]}))+'</small></button>').join('')+'</div>').join('')+'<div class="row"><button data-c="shut">閉じる</button></div>');
}
const press=e=>{const b=e.target.closest('[data-c]');if(b&&!b.disabled)return act(b.dataset.c,b)};
function slide(e){
 if(e.target.classList.contains('seek')){S.held=S.at=+e.target.value;$('.ctime').textContent=timeText(timeOf(S.piece)(S.at));S.follow?.(S.at);S.print?.follow(barNow(),false);return}
 if(e.target.id==='say'){S.say=e.target.value;return}
 if(e.target.dataset.s){const o=e.target.nextElementSibling;o.textContent=Math.round(e.target.value*100)/100+(o.textContent.match(/[^\d.\-]*$/)?.[0]??'')}
}
function changed(e){
 if(e.target.classList.contains('cspan')){const v=e.target.value,p=choice.plan();if(v==='manual')return;S.free=false;return choice.set({...p,bars:{...p.bars,...v==='auto'?{how:'auto'}:{how:'fixed',n:+v}}})}
 if(e.target.classList.contains('cshow')){const x=e.target.value;if(x===''||x===':sounding'){S.steady=!x;keepRows(S.steady);S.layout='full'}else{S.part=x;S.layout='part';drawn=null}return draw()}
 if(e.target.classList.contains('seek')){S.at=S.held??+e.target.value;S.held=null;S.free=false;if(S.view==='roll'||S.view==='score'){page(S.at);draw()}if(active())return start();return bar()}
 const s=e.target.dataset.s;if(!s)return;const [kind,k]=s.split('.'),v=+e.target.value;
 if(kind==='mix')return on.mix(S.part,{[k]:v});
 if(kind==='master')return edit('全体の音',P=>{P.master[k]=v},{free:true});
 return edit('1音の演奏',(P,p)=>{const ns=p.notes.filter(n=>S.sel.has(n.id));for(const n of ns)n.play={...n.play,[k]:v};return ns}),chosen()[0]&&sound.note(S.piece,part(),chosen()[0]);
}
const change=(op,args,summary)=>{const ids=new Set(S.sel);return edit(summary,(P,p)=>{const keep=p.notes.filter(n=>!ids.has(n.id)),one={...P,parts:[{...p,notes:p.notes.filter(n=>ids.has(n.id))}]},r=transform(one,{op,select:{parts:[p.id]},...args}).piece.parts[0];p.notes=[...keep,...r.notes];return r.notes})};
async function act(key,b){
 const [op,v,x]=key.split(':');
 if(op==='leave')return close(v);
 if(op==='band'){for(const q of root.querySelectorAll('#nBand button'))q.classList.toggle('on',q===b);return}
 if(op==='create'){
   const g=id=>$('#'+id).value,text='title '+g('nTitle').replace(/\s+/g,' ')+'\nkey '+g('nKey')+'\nmeter 1 '+g('nMeter')+'\ntempo 1 '+g('nTempo')+'\nbars '+g('nBars');
   const made=await api('create',{ensemble:root.querySelector('#nBand .on').dataset.c.slice(5)}),{piece}=await api('load',{piece:made.piece}),next=parse(text,settle(piece));delete next.written;
   await api('save',{piece:made.piece,base:made.version,next,summary:'曲の枠を決める'});const ask=g('nAsk').trim();if(ask)await api('ask',{piece:made.piece,text:ask});await openPiece(made.piece);setMode('compose');if(!ask)on.view('roll');return}
 if(op==='sounds'){const s=await api('sounds',{start:true}),el=root.querySelector('#soundCard');if(el)el.outerHTML=soundCard(s);return watchSounds()}
 if(op==='shut')return $('dialog').close();if(!S)return;
 if(op==='keepMine'||op==='keepTheirs')return settleClash(op==='keepMine');
 if(op==='mode')return setMode(v);if(op.startsWith('ink')&&S.writing)return inkAct(op,v,S.writing,S.ink,root).finally(inkNow);if(op==='full')return setFull(!S.full);if(op==='layoutset'){root.classList.remove('hud');return choice.open()}if(op==='turnPage')return turnPage(+v);if(op==='face')return setFace(v);if(op==='printTurn'){S.free=S.print.turn(+v);return backKey()}if(op==='printFit')return S.print.fit();if(op.startsWith('fix'))return fixAct(op,v);if(op==='printFind')return S.print.find(v==='new');if(op==='return'){S.free=false;page(S.at);return drawView()}if(op==='view')return on.view(v);if(op==='part'){on.part(v);return}
 if(op==='fine'){S.fine=!S.fine;return toolbar()}
 if(op==='unit'){S.unit=pick(S.unit,v,+x);S.step=stepOf(S.unit);return draw()}
 if(op==='set'){S[v]=v==='step'||v==='span'?+x:x;if(v==='step')S.unit=unitOf(S.step);if(v==='span'){S.free=false;keepBars(S.id,S.span);page(S.at)}if(v==='layout')drawn=null;return draw()}
 if(op==='rows'){S.steady=v==='steady';keepRows(S.steady);return draw()}
 if(op==='turn'){const i=S.piece.parts.findIndex(p=>p.id===S.part),n=S.piece.parts.length;drawn=null;return on.part(S.piece.parts[(i+ +v+n)%n].id)}
 if(op==='page'){S.bar=Math.max(1,Math.min(Math.floor((S.piece.bars-1)/S.span)*S.span+1,S.bar+v*S.span));S.at=S.piece.starts[S.bar];S.held=null;if(active())guard(start)();return draw()}
 if(op==='mute'||op==='solo'){const s=S[op];s.has(v)?s.delete(v):s.add(v);if(sound.kind()==='draft')sound.mute(silenced());else if(active())guard(start)();return draw()}
 if(op==='lock'){await save();S.meta.locks=(await api(isLocked(v)?'unlock':'lock',{piece:S.id,part:v})).locks;toast(isLocked(v)?'固定しました。Claude はこのパートを変えられません':'固定を外しました');return draw()}
 if(op==='undo')return undo();if(op==='redo')return redo();if(op==='whole'){S.range=null;return draw()}
 if(op==='low'){S.low=!S.low;return sides()}if(op==='side'){S.side=v;S.low=false;return sides()}if(op==='more'){S.more=true;return sides()}
 if(op==='goBar')return on.seek(S.piece.starts[+v]);if(op==='before'){const {bar:b}=S.from;S.from=null;jumps();return on.seek(S.piece.starts[Math.min(S.piece.bars,b)])}
 if(op==='play'){if(sound.playing()||S.opening)return halted();if(S.free){S.free=false;page(S.at);drawView()}return start()}
 if(op==='way'){localStorage.setItem('kanade-way',v);if(active())guard(start)();return bar()}
 if(op==='speed'){const l=[1,.9,.8,.7,.6,.5];S.speed=l[(l.indexOf(S.speed??1)+1)%l.length];sound.speed(S.speed);return bar()}
 if(op==='loop'){S.loop=!S.loop;if(S.loop&&!S.range){const b=barOf(S.piece,S.at),s=S.piece.sections.find(s=>b>=s.from&&b<=s.to);S.range=s?[s.from,Math.min(s.to,S.piece.bars)]:[S.bar,Math.min(S.piece.bars,S.bar+S.span-1)];toast('第'+S.range[0]+'〜'+S.range[1]+'小節をくり返します')}return draw()}
 if(op==='art'){if(!S.sel.size){S.pen=v;return sides()}return change('art',{art:v},'奏法を変える')}
 if(op==='sign'){const lit=b.classList.contains('on');return change('marks',lit?{remove:[v]}:{add:[v]},'記号を変える')}
 if(op==='plain')return edit('演奏を元に戻す',(P,p)=>{const ns=p.notes.filter(n=>S.sel.has(n.id));for(const n of ns)delete n.play;return ns});
 if(op==='del')return on.erase([...S.sel]);
 if(op==='dup')return edit('次へ複製',(P,p)=>{const ns=p.notes.filter(n=>S.sel.has(n.id)),a=Math.min(...ns.map(n=>n.at)),z=Math.max(...ns.map(n=>n.at+n.dur)),made=ns.map(({id,...n})=>({...structuredClone(n),at:n.at+z-a})).filter(n=>n.at<P.end);if(!made.length)throw Error('曲の終わりを越えます');p.notes.push(...made);return made});
 if(op==='see'){const t=S.piece.starts[Math.min(S.piece.bars,+v)];if(x)S.part=x;S.at=t;S.layout='full';return on.view('score')}
 if(op==='ask'){const t=$('#say').value.trim();if(!t)return $('#say').focus();await save();S.meta.requests=(await api('ask',{piece:S.id,text:t,...(S.range?{from:S.range[0],to:S.range[1]}:{})})).requests;S.say='';$('#say').value='';toast('依頼に入れました。Claude Code で「奏の依頼を進めて」と頼んでください');return sides()}
 if(op==='phone'){dialog('<div id="phonePanel"></div><div class="row"><button data-c="shut">閉じる</button></div>');const {phonePanel}=await import('./sound-send-ui.mjs');return phonePanel($('#phonePanel'),{piece:S.id,version:()=>S.version,save,parts:()=>S.piece.parts.filter(p=>p.notes.length),seconds:()=>timeOf(S.piece)(S.piece.end)})}
 if(op==='unask'){S.meta.requests=(await api('unask',{piece:S.id,request:v})).requests;return sides()}
 if(op==='copyAsk'){await navigator.clipboard.writeText('奏の作曲「'+S.piece.title+'」の依頼を進めて');return toast('コピーしました。Claude Code に貼り付けてください')}
 if(op==='register'){const r=await api('register',{app:v});if(r.error)throw Error(r.error);toast('追加しました。'+(v==='claude'?'Claude Code':'Codex')+' を開き直してください');return setup()}
 if(op==='restore'){await save();await api('restore',{piece:S.id,version:+v});S.undo=[];S.redo=[];await reload();return toast(versionText(+v)+'に戻しました。直前の版も残っています')}
 if(op==='sound'){if((S.piece.sound??1)===+v)return;edit(v==='2'?'新しい演奏と音にする':'前の音に戻す',P=>{if(v==='2')P.sound=2;else delete P.sound},{free:true});return draw()}
 if(op==='hear'){S.hear=S.hear===+v?null:+v;sides();toast(S.hear?versionText(S.hear)+'を、今と同じ場所から鳴らします':'今の版に戻りました');sound.stop();return start()}
 if(op==='taste'){await save();sound.stop();const {openTaste}=await import('./taste-ui.mjs');return openTaste({dialog,box:()=>$('dialog'),api,post,piece:()=>S,apply:line=>edit('好みを入れる',P=>{const n=parse(line,P);P.play=n.play},{free:true}),fail})}
 if(op==='nameIt'){const now=S.meta.versions.find(q=>q.version===+v)?.name??'';return dialog('<h2>'+versionText(+v)+'の名前</h2><input id="vName" maxlength="60" value="'+esc(now)+'" aria-label="版の名前"><div class="row"><button class="prime" data-c="nameYes:'+v+'">付ける</button><button data-c="shut">やめる</button></div>')}
 if(op==='nameYes'){const n=$('#vName').value.trim();if(!n)return;await save();await api('name',{piece:S.id,version:+v,name:n});$('dialog').close();S.meta=(await api('load',{piece:S.id})).meta;return sides()}
 if(op==='jump')return $('#fam'+v).scrollIntoView({block:'start',behavior:'smooth'});
 if(op==='add'){register((await api('mine')).mine);return addDialog()}
 if(op==='tryIt'){const d=instruments[v],p={id:'try',inst:v,notes:[],dynamics:[]},m=d.strokes?60:Math.round(d.range[0]+(d.range[1]-d.range[0])*.45);return sound.note({...S.piece,mix:{}},p,{midi:m,...(d.strokes?{stroke:Object.keys(d.strokes)[0]}:{}),art:arts(p)[0],dur:Q*1.5})}
 if(op==='keepIt'||op==='dropIt'){register((await api(op==='keepIt'?'keepSound':'dropSound',{sound:v})).mine);return addDialog()}
 if(op==='addYes'){let id=v,n=1;while(S.piece.parts.some(p=>p.id===id))id=v+(++n);if(edit('楽器を足す',P=>{const order=Object.keys(instruments),made={id,inst:v,name:instruments[v].name+(n>1?' '+n:''),notes:[],dynamics:[]},at=P.parts.findIndex(p=>order.indexOf(p.inst)>order.indexOf(v)&&instruments[p.inst].family===instruments[v].family),end=P.parts.findLastIndex(p=>instruments[p.inst].family===instruments[v].family);P.parts.splice(at>=0?at:end>=0?end+1:P.parts.length,0,made)},{free:true})){on.part(id);toast(instruments[v].name+' を足しました');const b=$('dialog [data-c="addYes:'+v+'"]');if(b){b.classList.add('added');b.dataset.n=n}}return}
 if(op==='rename')return dialog('<h2>楽器の名前</h2><input id="pName" maxlength="40" value="'+esc(part().name)+'" aria-label="楽器の名前"><div class="row"><button class="prime" data-c="renameYes">変える</button><button data-c="shut">やめる</button></div>');
 if(op==='renameYes'){const n=$('#pName').value.trim();$('dialog').close();return n&&edit('楽器の名前',(P,p)=>{p.name=n})}
 if(op==='dropPart')return dialog('<h2>「'+esc(part().name)+'」を外しますか？</h2><p>'+part().notes.length+' 個の音も外れます。「取消」で戻せます。</p><div class="row"><button class="prime" data-c="dropYes">外す</button><button data-c="shut">やめる</button></div>');
 if(op==='dropYes'){$('dialog').close();const id=S.part;S.sel=new Set();if(edit('楽器を外す',P=>{P.parts=P.parts.filter(p=>p.id!==id);delete P.mix[id]})){S.part=S.piece.parts[0]?.id;draw()}return}
 if(op==='mixPlain')return edit('音の調整を戻す',P=>{delete P.mix[S.part]});
 if(op==='settings')return settings();if(op==='settingsYes')return applySettings();if(op==='row'){const box=$('#'+v+'Rows');box.insertAdjacentHTML('beforeend',v==='tempo'?tempoRow():sectionRow());return}if(op==='gone')return b.closest('.line').remove();
 if(op==='textYes'){const t=$('#text').value;const next=parse(t,S.piece);delete next.written;$('dialog').close();const locks=S.meta.locks.map(l=>l.part);if(locks.some(id=>JSON.stringify(next.parts.find(p=>p.id===id))!==JSON.stringify(S.piece.parts.find(p=>p.id===id))))return refuse();return edit('譜面テキストで書く',P=>{for(const k of Object.keys(P))delete P[k];Object.assign(P,next)},{free:true})}
 if(op==='paper')return openPaper({box:$('dialog'),S,api,save,locked:isLocked,fail,edit:(change,id)=>edit('パートの読み方',change,{id})});
 if(op==='export')return dialog('<h2>書き出す</h2><div class="big"><button data-c="paper"><b>楽譜</b><small>総譜とパート譜の PDF、MusicXML</small></button>'+[['wav','完成した音','WAV。ホールの響きと仕上げ込み'],['stems','パートごとの音','ほかの DAW でミックスする用'],['midi','MIDI','全パート。強弱の曲線つき'],['text','譜面テキスト','Claude と同じ書き方']].map(([k,t,h])=>'<button data-c="exportYes:'+k+'"><b>'+t+'</b><small>'+h+'</small></button>').join('')+'</div><p id="exported" role="status" class="dim">「ミュージック」の「奏」フォルダーに保存します。</p><div class="row"><button data-c="shut">閉じる</button></div>');
 if(op==='exportYes'){await save();const out=$('#exported');out.textContent='作っています…';for(let n=0;n<400;n++){const r=await api('export',{piece:S.id,format:v});if(r.file){out.textContent='保存しました　'+r.file;return}if(r.state==='error')throw Error(r.error);await new Promise(ok=>setTimeout(ok,800))}return}
 if(op==='record')return dialog('<h2>弾いて入れる</h2><p>MIDI 鍵盤か、PC のキーボードで弾きます。A S D F G H J K が白鍵、W E T Y U が黒鍵、Z・X でオクターブを変えます。入れる先は <b>'+esc(part().name)+'</b>、奏法は '+articulations[S.pen]+' です。</p><div class="big"><button data-c="recStep"><b>1音ずつ</b><small>拍を止めて、選んだ長さで順に入れる。スペースで休符</small></button><button data-c="recLive"><b>拍に合わせて</b><small>1小節の合図のあと、今の位置から録る。選んだ音価にそろえる</small></button></div><p id="midiState" class="dim">MIDI 鍵盤　未確認</p><div class="row"><button data-c="midi">MIDI 鍵盤を使う</button><button data-c="shut">やめる</button></div>');
 if(op==='midi'){if(!openCompose.midi)throw Error('この画面では MIDI 鍵盤を使えません');const n=await openCompose.midi();$('#midiState').textContent=n?'MIDI 鍵盤　'+n+' 台につながりました':'MIDI 鍵盤が見つかりません。つなぐと自動で使えます';return}
 if(op==='recStep'||op==='recLive'){if(isLocked(S.part))return refuse();$('dialog').close();S.input=true;S.octave??=Math.max(36,Math.min(72,Math.ceil(instruments[part().inst].range[0]/12)*12+(instruments[part().inst].range[0]<48?0:0)));if(S.octave<48&&instruments[part().inst].range[1]>76)S.octave=60;$('.cview').focus();if(op==='recStep')return toast('1音ずつ入れます。Esc で終わり。鍵盤の左端は '+pitchName({midi:S.octave}),5000);S.at=S.piece.starts[barOf(S.piece,S.at)];await start({click:true,count:true,silent:true});S.rec=[];bar();return toast('合図のあとに弾いてください。■ で止めると入ります',5000)}
}
const tempoRow=(t={bar:1,end:1,from:100,to:100})=>'<div class="line tempo"><input type="number" min="1" value="'+t.bar+'" aria-label="始まりの小節"><input type="number" min="1" value="'+t.end+'" aria-label="終わりの小節"><input type="number" min="10" max="400" value="'+t.from+'" aria-label="速さ"><input type="number" min="10" max="400" value="'+t.to+'" aria-label="終わりの速さ"><button data-c="gone" aria-label="消す">×</button></div>',sectionRow=(s={from:1,to:8,name:'',note:''})=>'<div class="line section"><input type="number" min="1" value="'+s.from+'" aria-label="最初の小節"><input type="number" min="1" value="'+s.to+'" aria-label="最後の小節"><input maxlength="40" value="'+esc(s.name)+'" placeholder="名前" aria-label="区間の名前"><input maxlength="200" value="'+esc(s.note??'')+'" placeholder="ねらい" aria-label="ねらい"><button data-c="gone" aria-label="消す">×</button></div>';
function settings(){const P=S.piece,m=P.meters[0].meter;dialog('<h2>曲の設定</h2><div class="fields"><label>曲名<input id="sTitle" maxlength="120" value="'+esc(P.title)+'"></label><label>調<select id="sKey">'+keyOptions(P.key.name)+'</select></label><label>最初の拍子<input id="sMeter" value="'+m+'"></label><label>小節数<input id="sBars" type="number" min="1" max="2000" value="'+P.bars+'"></label></div><h3>テンポ　<small>始まり・終わりの小節、速さ、終わりの速さ</small></h3><div id="tempoRows" style="display:grid;gap:5px">'+P.tempos.map(tempoRow).join('')+'</div><button data-c="row:tempo">＋ テンポを足す</button><h3>区間</h3><div id="sectionRows" style="display:grid;gap:5px">'+P.sections.map(sectionRow).join('')+'</div><button data-c="row:section">＋ 区間を足す</button><div class="row"><button class="prime" data-c="settingsYes">変える</button><button data-c="shut">やめる</button></div><details><summary>譜面テキストで書く・途中の拍子や調を変える</summary><p class="dim">Claude と同じ書き方です。例　meter 9 3/4　／　key 17 F　／　@'+(P.parts[0]?.id??'vln1')+' 1 {leg mf} d5:4 e5 f5 g5</p><textarea id="text" aria-label="譜面テキスト" spellcheck="false"></textarea><div class="row"><button data-c="textYes">書き込む</button></div></details>')}
function applySettings(){
 const g=id=>$('#'+id).value.trim(),rows=c=>[...root.querySelectorAll('dialog .line.'+c)].map(l=>[...l.querySelectorAll('input')].map(i=>i.value.trim())),bars=+g('sBars'),P=S.piece;
 if(!(Number.isInteger(bars)&&bars>=1&&bars<=2000))throw Error('小節数を確認してください');const lastNote=Math.max(0,...P.parts.flatMap(p=>p.notes.map(n=>barOf(P,n.at))));if(bars<lastNote)throw Error('第'+lastNote+'小節まで音があります。先に音を消してください');
 const tempo=rows('tempo').map(([a,b,x,y])=>'tempo '+a+(+b>+a?'-'+b:'')+' '+x+(+b>+a?'>'+y:'')).join('\n'),sections=rows('section').map(([a,b,n,t])=>'section '+a+'-'+Math.max(a,b)+' '+(n.replace(/\s+/g,'')||'区間')+(t?' '+t:'')).join('\n');
 const next=parse('title '+(g('sTitle')||'無題')+'\nkey '+g('sKey')+'\nmeter 1 '+g('sMeter')+'\n'+tempo+'\n'+sections,{...structuredClone(P),tempos:[],sections:[],bars});delete next.written;$('dialog').close();
 return edit('曲の設定',Q=>{for(const k of Object.keys(Q))delete Q[k];Object.assign(Q,next)},{free:true});
}
export const playing=()=>({kind:sound.kind(),position:sound.position()});
export const inspect=()=>S; // For tests in the real page.
