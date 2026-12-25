// 音楽棚の「作曲」。PC では保管してある曲、スマホでは受け取った曲を同じ形で並べる。
// 譜面の棚は main.mjs にあり、上の「作曲／譜面」と下のタブを共有する。
import {esc} from './score.mjs';
import {button as b} from './ui.mjs';
import {desktop,signedIn} from './sync.mjs';
import {jobInfo} from './job-ui.mjs';
import {untouched} from './preview.mjs';
import {pendingChecks} from './checks.mjs';
import {io} from './storage.mjs';
const kinds=[['compose','作曲'],['score','譜面']],time=t=>(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0');
export const kindTabs=now=>'<div class="segment kinds" role="group" aria-label="棚の種類">'+kinds.map(([k,t])=>b('shelf:'+k,t,k===now)).join('')+'</div>';
export const shelfNav=()=>'<nav class="bottom shelf-nav" aria-label="画面">'+b('library','音楽棚',true)+b('syncAll','同期と保存')+b('preferences','設定')+'</nav>';
// ---- フォルダと絞り込み。作曲と譜面で共通。1曲に1つで、この端末に覚える
export const sift={folder:'all',link:'all'};let book={names:[],of:{}};
export async function loadFolders(db){const b=db&&await io(db,(s,f,t)=>t.get(['folders']));if(b)book=b}
const keep=db=>db?io(db,(s,f,t)=>t.put(book,['folders'])):Promise.resolve();
const folderOf=id=>book.of[id]??'';
export const folderPick=id=>'<h3>フォルダ</h3><div class="row chips">'+[...book.names,''].map((n,i)=>b('folderPut:'+id+':'+(n?i:-1),n||'未整理',folderOf(id)===n)).join('')+b('folderNew:'+id,'＋ 作る')+'</div>';
export async function folderAct({op,v,i,db,notice}){
 if(op==='folder'){sift.folder=v==='all'||v==='none'?v:book.names[+v];return}
 if(op==='linked'){sift.link=v;return}
 if(op==='folderNew'){
   const name=prompt('フォルダの名前')?.trim().slice(0,30);if(!name)return;
   if(book.names.includes(name))return notice('同じ名前のフォルダがあります');
   book.names.push(name);if(v)book.of[v]=name;return keep(db);
 }
 if(op==='folderPut'){const n=book.names[+i];if(n)book.of[v]=n;else delete book.of[v];return keep(db)}
 if(op==='folderDrop'){const n=sift.folder;if(!confirm('フォルダ「'+n+'」をなくしますか？　中の曲は消えず、未整理に移ります。'))return;book.names=book.names.filter(x=>x!==n);for(const k in book.of)if(book.of[k]===n)delete book.of[k];sift.folder='all';return keep(db)}
}
/** list: [{id,state}]. state: on, off, wait or bad. */
export const siftBar=list=>{
 const n=f=>list.filter(x=>folderOf(x.id)===f).length,chosen=book.names.includes(sift.folder);
 return '<div class="chips" role="group" aria-label="フォルダ">'+b('folder:all','すべて '+list.length,sift.folder==='all')+book.names.map((t,i)=>b('folder:'+i,esc(t)+' '+n(t),sift.folder===t)).join('')+(book.names.length?b('folder:none','未整理 '+n(''),sift.folder==='none'):'')+b('folderNew','＋ フォルダ')+(chosen?b('folderDrop','このフォルダをなくす'):'')+'</div>'+
   '<div class="chips" role="group" aria-label="連携で絞り込む">'+[['all','すべて'],['on','連携している'],['off','連携していない'],['need','途中・要対応']].map(([k,t])=>b('linked:'+k,t,sift.link===k)).join('')+'</div>';
};
export const sifted=x=>(sift.folder==='all'||(sift.folder==='none'?!folderOf(x.id):folderOf(x.id)===sift.folder))&&(sift.link==='all'||(sift.link==='on'?x.state!=='off':sift.link==='off'?x.state==='off':['wait','bad'].includes(x.state)));
/** 譜面の同期の言葉から、連携の状態を読む */
export const linkOf=text=>/失敗|競合|削除済み/.test(text)?'bad':/限定|同期解除|一時モード/.test(text)?'off':/待ち|未反映/.test(text)?'wait':'on';
// ---- 音の準備。音のデータがどこまでそろっているか
export function readiness(x){
 if(untouched(x)){const job=jobInfo(x);return job&&['waiting','running'].includes(job.state)?{state:'make',text:'音を用意中',note:job.state==='waiting'?'PC が受け取るのを待っています。見る・書き込むは続けられます':'PC が原譜を読み取っています。見る・書き込むは続けられます'}:job?.state==='done'&&!job.adopted?{state:'make',text:'音ができました・確認前',note:'読み取った結果を確かめて採用すると、鳴らせます'}:{state:'none',text:'楽譜だけ・音なし',note:'見る・めくる・書き込むは、音がなくてもできます'}}
 const left=pendingChecks(x).length;return left?{state:'check',text:'音あり・未確認 '+left+'小節',note:'音が違うかもしれない小節が '+left+' あります',left}:{state:'ok',text:x.measures.some(m=>m.recognition)?'音あり・気になる小節は確認済み':'音あり',note:''};
}
export const readyTag=r=>'<span class="ready '+r.state+'">'+esc(r.text)+'</span>';
/** 音がない譜面では、再生の代わりにこれを出す */
export function quiet(x,r){
 const act=r.state==='make'?b('request:'+x.id,'様子を見る'):x.file?b('request:'+x.id,'音を用意する',false,'自宅の PC に読み取りを頼む','prime'):b('workspace:correct','音符を入れる',false,'','prime');
 return '<div class="quiet row"><span>'+readyTag(r)+'<small>'+esc(x.file||r.state==='make'?r.note:'まだ音符がありません。「校訂」で入れると鳴らせます')+'</small></span>'+act+'<div class="row jump">'+b('prev','前へ')+b('next','次へ')+'</div></div>';
}
const link=(state,text)=>'<span class="link '+state+'">'+esc(text)+'</span>';
const day=s=>new Date(s).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
/** What is known of the pieces, from this PC or from what this phone has received. */
async function gather(db){
 if(desktop()){
   const send=await import('./sound-send.mjs'),{compose,cloudSounds,work}=send,[home,phones]=await Promise.all([compose('home'),compose('phones')]);let cloud=null;
   if(signedIn())cloud=await cloudSounds().catch(()=>null);
   return {error:'',rows:home.pieces.map(p=>{
     const f=phones.pieces.find(q=>q.piece===p.piece),w=work.get(p.piece),there=cloud?.sounds.find(s=>s.piece===p.piece),sent=f?.sent?.version;
     return {piece:p.piece,title:p.title,at:p.changed,open:true,line:'第'+p.version+'版　'+day(p.changed),note:p.requests.length?'依頼 '+p.requests.length+'件':'',
       link:w?.error?link('bad','送れていない　'+w.error):!f?.on?f?.finished&&send.autoSend.on&&signedIn()?link('wait','完成した第'+f.finished+'版を送ります'):link('off','スマホと連携していない'):w?link('wait',w.text):there?.state==='ready'?link('wait','クラウドが受付　スマホは未受信'):sent===p.version?link('on','スマホへ渡した　第'+sent+'版'):sent?link('wait','スマホは第'+sent+'版のまま'):link('wait','まだ送っていない')};
   })};
 }
 const {pieces,notes,status,sizeText}=await import('./listen-store.mjs'),[rows,asks]=await Promise.all([pieces(db),notes(db)]),there=status.cloud?.sounds??[];
 const here=rows.filter(r=>!r.gone),away=[...there,...rows.filter(r=>r.gone&&!there.some(s=>s.piece===r.piece))].filter(s=>!here.some(r=>r.piece===s.piece));
 const wished=p=>asks.some(n=>n.piece===p&&n.kind==='send'),words=p=>{const l=asks.filter(n=>n.piece===p&&n.kind!=='send'),w=l.filter(n=>!['done','cancelled'].includes(n.state)).length,d=l.filter(n=>n.state==='done'&&!n.read).length;return [d?'返事 '+d+'件':'',w?'指示 '+w+'件':''].filter(Boolean).join('　')};
 return {error:status.error,rows:[
   ...here.map(r=>({piece:r.piece,title:r.title,at:r.at,open:true,line:'第'+r.version+'版　'+time(r.seconds)+'　'+sizeText(r.size),text:r.words,note:[r.fresh?'新着':'',words(r.piece)].filter(Boolean).join('　'),busy:status.busy.get(r.piece),link:link('on','この端末に保存　圏外でも聴ける'),row:r})),
   ...away.map(s=>{const ready=s.state==='ready';return {piece:s.piece,title:s.title,at:s.at??'',line:'第'+s.version+'版　'+time(s.seconds??0),busy:status.busy.get(s.piece),row:s,
     link:ready?link('wait','クラウドにあります　未受信'):s.state==='open'?link('wait','PC が送信中'):link('off',wished(s.piece)?'PC に頼みました':'この端末にない'),act:ready?b('pieceGet:'+s.piece,'受け取る',false,'','prime'):wished(s.piece)?'':b('pieceAsk:'+s.piece,'PC に頼む')}})]};
}
/** Draws the tab and keeps it up to date while it is on the screen. */
export function composeShelf({page,db,shown,find,onfind}){
 page.innerHTML='<div class="shelf-head"><div class="row shelf-tools"><input type="search" id="findPiece" placeholder="曲名で探す" aria-label="作曲した曲を探す" value="'+esc(find)+'">'+(desktop()?b('newPiece','＋ 新しい曲',false,'','prime'):'')+'</div><div class="sift"></div></div><p class="shelf-note" role="status">読み込んでいます…</p><div class="collection pieces"></div>';
 const list=page.querySelector('.pieces'),note=page.querySelector('.shelf-note'),box=page.querySelector('#findPiece');let rows=[],last='',busy=false,again=false;
 const card=p=>'<article class="album panel piece" data-piece="'+p.piece+'"><button type="button" class="piece-open" '+(p.open?'data-do="piece:'+p.piece+'"':'disabled')+'><b>'+esc(p.title)+'</b><small>'+esc(p.line)+'</small>'+(p.text?'<small>'+esc(p.text)+'</small>':'')+(p.note?'<small class="mark">'+esc(p.note)+'</small>':'')+'</button>'+(p.busy!=null?'<progress max="1" value="'+p.busy+'" aria-label="受け取り中"></progress>':'')+'<div class="row between">'+p.link+(p.act??'')+b('pieceMenu:'+p.piece,'⋯',false,p.title+'の整理')+'</div></article>';
 function draw(){
   const word=box.value.trim().toLowerCase(),all=rows.map(p=>Object.assign(p,{id:p.piece,state:/class="link (\w+)/.exec(p.link)[1]})),bar=siftBar(all),head=page.querySelector('.sift');if(head.last!==bar){const at=[...head.children].map(e=>e.scrollLeft);head.innerHTML=head.last=bar;[...head.children].forEach((e,i)=>e.scrollLeft=at[i]??0)}
   const seen=all.filter(sifted).filter(p=>p.title.toLowerCase().includes(word)).sort((a,z)=>z.at.localeCompare(a.at)),html=seen.map(card).join('');
   if(html!==last){last=html;list.innerHTML=html}
   const text=!rows.length?desktop()?'まだ曲がありません。「＋ 新しい曲」から始めます。':'まだ曲がありません。PC の奏の「作曲」で曲を開き、「スマホへ」で送ると届きます。':!seen.length?'当てはまる曲はありません。':'';
   if(!note.dataset.error){note.textContent=text;note.hidden=!text}
 }
 async function refresh(){
   if(!shown()||!list.isConnected)return stop();if(busy){again=true;return}busy=true;
   try{const got=await gather(db);if(!list.isConnected)return;rows=got.rows;note.toggleAttribute('data-error',!!got.error);if(got.error){note.hidden=false;note.textContent=got.error}draw()}
   catch(e){if(list.isConnected){note.hidden=false;note.dataset.error='';note.textContent=e.message}}
   finally{busy=false;if(again){again=false;refresh()}}
 }
 box.oninput=()=>{onfind(box.value);draw()};
 let off=[],timer=setInterval(refresh,8000);function stop(){clearInterval(timer);for(const f of off)f();off=[]}
 (desktop()?import('./sound-send.mjs').then(m=>m.onWork(refresh)):import('./listen-store.mjs').then(m=>{m.sync(db);return m.onChange(refresh)})).then(f=>off.push(f)).catch(()=>{});
 refresh();return refresh;
}
/** The rest of what can be done with one piece. */
export async function pieceMenu({db,piece,dialog}){
 const p=(await gather(db)).rows.find(p=>p.piece===piece);if(!p)throw Error('この曲が見つかりません');
 if(desktop())return dialog(p.title,'<p>'+p.link+'</p><p>スマホへ送る・やめる設定は、曲を開いて「スマホへ」から変えられます。</p><div class="row">'+b('piece:'+piece,'曲を開く',false,'','prime')+b('pieceTrash:'+piece,'片付ける')+'</div>'+folderPick(piece));
 const {sizeText}=await import('./listen-store.mjs'),older=p.row?.older;
 return dialog(p.title,'<p>'+p.link+'</p>'+(p.open?'<div class="row">'+b('piece:'+piece,'曲を開く',false,'','prime')+b('pieceAsk:'+piece,'最新の版を PC に頼む')+'</div><h3>この端末</h3><div class="row">'+(older?b('pieceOlder:'+piece,'前の版（第'+older.version+'版・'+sizeText(older.size)+'）を消す'):'')+b('pieceForget:'+piece,'端末から消す',false,'','danger')+'</div><p class="hint">PC にある曲は消えません。</p>':'<div class="row">'+(p.act??'')+'</div>')+folderPick(piece));
}
export async function pieceAct({op,piece,db,dialog,dlg,notice}){
 if(op==='pieceMenu')return pieceMenu({db,piece,dialog});
 if(op==='pieceTrash'){
   const {compose}=await import('./sound-send.mjs'),p=(await gather(db)).rows.find(p=>p.piece===piece);
   if(!confirm('「'+p.title+'」を片付けますか？　一覧から外し、保存先の trash フォルダーへ移します。'))return;
   await compose('trash',{piece});if(localStorage.getItem('kanade-compose')===piece)localStorage.removeItem('kanade-compose');dlg.close();return notice('片付けました');
 }
 const m=await import('./listen-store.mjs'),rows=[...await m.pieces(db),...m.status.cloud?.sounds??[]],row=rows.find(r=>r.piece===piece);
 if(op==='pieceGet')return m.sync(db,piece);
 if(op==='pieceAsk'){await m.askAgain(db,row);if(dlg.open)dlg.close();return notice('PC に頼みました。PC の奏が開くと送られます。')}
 if(op==='pieceOlder'){await m.forgetOlder(db,piece);dlg.close();return notice('前の版を消しました')}
 if(op==='pieceForget'){if(!confirm('「'+row.title+'」をこの端末から消しますか？　PC の曲は消えません。'))return;await m.forget(db,piece);dlg.close()}
}
/** 作曲した曲の同期と保存 */
export async function soundsDialog({db,dialog,dlg}){
 const {status,pieces,sizeText}=desktop()?{status:null}:await import('./listen-store.mjs'),send=await import('./sound-send.mjs');
 let cloud=status?.cloud,error=status?.error??'';if(desktop()&&signedIn())try{cloud=await send.cloudSounds()}catch(e){error=e.message}
 const used=pieces?(await pieces(db)).filter(r=>!r.gone).reduce((n,r)=>n+r.size+(r.older?.size??0),0):0;
 dialog('同期と保存　作曲','<p>PC で仕上げた音を、クラウドを通してスマホへ渡します。スマホが受け取るか14日たつと、クラウドから消えます。PC の曲は消えません。</p>'+(!signedIn()?'<p class="link bad">ログインしていません</p>'+b('pref:1','ログインする'):'')+(error?'<p role="alert">'+esc(error)+'</p>':'')+
   (cloud?'<h3>クラウドの置き場　'+send.sizeText(cloud.used)+' / '+send.sizeText(cloud.limits.total)+'</h3><progress max="'+cloud.limits.total+'" value="'+cloud.used+'"></progress>'+(cloud.sounds.filter(s=>s.state!=='taken').map(s=>'<p>'+esc(s.title)+'　第'+s.version+'版　'+send.sizeText(s.size)+'　'+(s.state==='open'?'送信の途中':'スマホの受け取り待ち')+'</p>').join('')||'<p class="hint">いまは何も置いていません。</p>'):'')+
   (pieces?'<h3>この端末　'+sizeText(used)+'</h3><label class="row"><input type="checkbox" id="autoTake"'+(localStorage.getItem('kanade-listen-auto')==='off'?'':' checked')+'>届いた曲を自動で受け取る（1分あたり約1.2MB）</label>':'')+
   (desktop()?'<h3>自動で送る</h3><label class="row"><input type="checkbox" id="autoSend"'+(send.autoSend.on?' checked':'')+'>AI が完成の印を付けた版を、自動でスマホへ送る</label><p class="hint">途中の版と自分の編集は送りません。連携をやめた曲も送りません。奏を開いてログインしている間に動き、置き場が足りないときは空くのを待って送り直します。</p>':'')+
   '<h3>譜面</h3><p>原譜と編集の同期は別に扱います。</p>'+b('syncList','譜面の同期の一覧'));
 const sends=dlg.querySelector('#autoSend');if(sends)sends.onchange=()=>{send.autoSend.on=sends.checked;if(sends.checked)send.relay()};
 const auto=dlg.querySelector('#autoTake');if(auto)auto.onchange=async()=>{localStorage.setItem('kanade-listen-auto',auto.checked?'on':'off');if(auto.checked)(await import('./listen-store.mjs')).sync(db)};
}
