// 音楽棚の「作曲」。PC では保管してある曲、スマホでは受け取った曲を同じ形で並べる。
// 譜面の棚は main.mjs にあり、上の「作曲／譜面」と下のタブを共有する。
import {esc} from './score.mjs';
import {button as b} from './ui.mjs';
import {desktop,signedIn,travelling} from './sync.mjs';
import {book} from './tags.mjs';
import {jobInfo} from './job-ui.mjs';
import {untouched} from './preview.mjs';
import {pendingChecks} from './checks.mjs';
import {afterDraw,drawBar,emptyNote,pickButton,sifted,siftWords,tagLine,tagPick,tagWords} from './tag-ui.mjs';
import {ic} from './icons.mjs';
import {aboutAct,aboutCells,aboutForm,aboutLine,aboutWords,bindAbout,coverBox,fillCovers,flipCandidate,listHead,look,lookBar,putTags,setLook,sortPieces,sourcePdf,tagReview,tellNames,waitingNote,watchYui,yuiAct,yuiButton,yuiNote} from './piece-about.mjs';
const kinds=[['compose','作曲'],['score','譜面']],time=t=>(t/60|0)+':'+String(Math.floor(t%60)).padStart(2,'0');
export const kindTabs=now=>'<div class="segment kinds" role="group" aria-label="棚の種類">'+kinds.map(([k,t])=>b('shelf:'+k,t,k===now)).join('')+'</div>';
export const shelfNav=tab=>'<nav class="bottom shelf-nav" aria-label="画面">'+b('library','音楽棚',tab==='shelf')+b('player','プレイヤー',tab==='player')+b('syncAll','同期と保存',tab==='sync')+b('preferences','設定')+'</nav>';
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
export async function gather(db){
 if(travelling()){
   const [{compose},{pieceState,versionText}]=await Promise.all([import('./sound-send.mjs'),import('./piece-sync.mjs')]),home=await compose('home');
   return {error:pieceState.error,rows:home.pieces.map(p=>{const q=p.pair??{},held=pieceState.held.has(p.piece);
     return {piece:p.piece,title:p.title,at:p.changed,created:p.created,about:p.about,version:p.version,open:true,line:versionText(p.version)+(q.own&&q.official&&!q.clash?'（第'+q.official+'版から）':'')+'　'+day(p.changed),note:p.requests.length?'依頼 '+p.requests.length+'件':'',act:q.clash?b('pieceClash:'+p.piece,'選ぶ',false,'','prime'):'',
       link:q.clash?link('bad','両方で直しました'):q.closed?link('off','この PC の奏を更新すると直せます'):q.hostOld?link('wait','ホストの奏の更新待ち'):q.own||q.wishes?held?link('wait','クラウドが受付　ホストの受け取り待ち'):link('wait','この PC に '+(q.own+q.wishes)+' 件　未送信'):q.official?link('on','ホストに保存済み'):link('wait','この PC だけ　未送信')}})};
 }
 if(desktop()){
   const send=await import('./sound-send.mjs'),{compose,cloudSounds,work}=send,[home,phones]=await Promise.all([compose('home'),compose('phones')]);let cloud=null;
   if(signedIn())cloud=await cloudSounds().catch(()=>null);
   return {error:'',rows:home.pieces.map(p=>{
     const f=phones.pieces.find(q=>q.piece===p.piece),w=work.get(p.piece),there=cloud?.sounds.find(s=>s.piece===p.piece),sent=f?.sent?.version;
     return {piece:p.piece,title:p.title,at:p.changed,created:p.created,about:p.about,version:p.version,open:true,line:'第'+p.version+'版　'+day(p.changed),note:p.requests.length?'依頼 '+p.requests.length+'件':'',
       link:w?.error?link('bad','送れていない　'+w.error):!f?.on?f?.finished&&send.autoSend.on&&signedIn()?link('wait','完成した第'+f.finished+'版を送ります'):link('off','スマホと連携していない'):w?link('wait',w.text):there?.state==='ready'?link('wait','クラウドが受付　スマホは未受信'):sent===p.version?link('on','スマホへ渡した　第'+sent+'版'):sent?link('wait','スマホは第'+sent+'版のまま'):link('wait','まだ送っていない')};
   })};
 }
 const {pieces,notes,status,sizeText}=await import('./listen-store.mjs'),[rows,asks]=await Promise.all([pieces(db),notes(db)]),there=status.cloud?.sounds??[];
 const here=rows.filter(r=>!r.gone),away=[...there,...rows.filter(r=>r.gone&&!there.some(s=>s.piece===r.piece))].filter(s=>!here.some(r=>r.piece===s.piece));
 const wished=p=>asks.some(n=>n.piece===p&&n.kind==='send'),words=p=>{const l=asks.filter(n=>n.piece===p&&n.kind!=='send'),w=l.filter(n=>!['done','cancelled'].includes(n.state)).length,d=l.filter(n=>n.state==='done'&&!n.read).length;return [d?'返事 '+d+'件':'',w?'指示 '+w+'件':''].filter(Boolean).join('　')};
 return {error:status.error,rows:[
   ...here.map(r=>({piece:r.piece,title:r.title,at:r.at,about:r.about??null,svg:r.svg,art:r.art,version:r.version,open:true,line:'第'+r.version+'版　'+time(r.seconds)+'　'+sizeText(r.size),text:r.words,note:[r.fresh?'新着':'',words(r.piece)].filter(Boolean).join('　'),busy:status.busy.get(r.piece),link:link('on','この端末に保存　圏外でも聴ける'),row:r})),
   ...away.map(s=>{const ready=s.state==='ready';return {piece:s.piece,title:s.title,at:s.at??'',line:'第'+s.version+'版　'+time(s.seconds??0),busy:status.busy.get(s.piece),row:s,
     link:ready?link('wait','クラウドにあります　未受信'):s.state==='open'?link('wait','PC が送信中'):link('off',wished(s.piece)?'PC に頼みました':'この端末にない'),act:ready?b('pieceGet:'+s.piece,'受け取る',false,'','prime'):wished(s.piece)?'':b('pieceAsk:'+s.piece,'PC に頼む')}})]};
}
/** Draws the tab and keeps it up to date while it is on the screen. */
export function composeShelf({page,db,shown,find,onfind,onlist=()=>{}}){
 page.innerHTML='<div class="shelf-head"><div class="row shelf-tools"><input type="search" id="findPiece" placeholder="曲名・タグで探す" aria-label="作曲した曲を探す" value="'+esc(find)+'">'+pickButton()+(desktop()?b('newPiece','＋ 新しい曲',false,'','prime'):'')+'</div><div class="row shelf-look"></div><div class="sift"></div></div><p class="shelf-note" role="status">読み込んでいます…</p><div class="piece-list"></div>';
 const list=page.querySelector('.piece-list'),note=page.querySelector('.shelf-note'),box=page.querySelector('#findPiece');let rows=[],last='',busy=false,again=false;
 const card=p=>'<article class="album panel piece" data-piece="'+p.piece+'"><button type="button" class="piece-open" '+(p.open?'data-do="piece:'+p.piece+'"':'disabled')+'>'+coverBox(p)+'<span class="piece-text"><b>'+esc(p.title)+'</b>'+aboutLine(p)+'<small>'+esc(p.line)+'</small>'+(p.text?'<small>'+esc(p.text)+'</small>':'')+(p.note?'<small class="mark">'+esc(p.note)+'</small>':'')+'</span></button>'+(p.busy!=null?'<progress max="1" value="'+p.busy+'" aria-label="受け取り中"></progress>':'')+tagLine(p.piece)+'<div class="row between">'+p.link+(p.act??'')+(p.open?'<button type="button" class="piece-play" data-do="streamFrom:'+p.piece+'" aria-label="'+esc(p.title)+'から流す" title="この曲から流す">'+ic.play+'</button>':'')+b('pieceMenu:'+p.piece,'⋯',false,p.title+'の整理')+'</div></article>';
 // One song, one line. On a phone the cells after the name fold into a second line.
 const line=p=>{const {who,band}=aboutCells(p),tags=book.of(p.piece);return '<article class="album panel piece prow" data-piece="'+p.piece+'"><button type="button" class="piece-open" '+(p.open?'data-do="piece:'+p.piece+'"':'disabled')+'>'+coverBox(p)+'<span class="r-title"><b>'+esc(p.title)+'</b>'+(p.note?'<small class="mark">'+esc(p.note)+'</small>':'')+'<small class="r-more">'+[who,band&&band.replace(/<span class="stars.*/,''),esc(p.line),...tags.map(t=>'#'+esc(t))].filter(Boolean).join('　')+'</small></span><span class="r-who">'+who+'</span><span class="r-band">'+band+'</span><span class="r-ver">'+esc(p.line)+'</span></button>'+tagLine(p.piece)+'<div class="r-link">'+p.link+(p.act??'')+'</div>'+'<span class="r-keys">'+(p.open?'<button type="button" class="piece-play" data-do="streamFrom:'+p.piece+'" aria-label="'+esc(p.title)+'から流す" title="この曲から流す">'+ic.play+'</button>':'')+b('pieceMenu:'+p.piece,'⋯',false,p.title+'の整理')+'</span>'+(p.busy!=null?'<progress max="1" value="'+p.busy+'" aria-label="受け取り中"></progress>':'')+'</article>'};
 function draw(){
   const word=box.value.trim().toLowerCase(),all=rows.map(p=>Object.assign(p,{id:p.piece,state:/class="link (\w+)/.exec(p.link)[1]})),head=page.querySelector('.sift');drawBar(head,all);
   const seen=all.filter(sifted).filter(p=>(p.title.toLowerCase()+' '+aboutWords(p)+' '+tagWords(p.piece)).includes(word)),ready=seen.filter(p=>p.open).length,flow=cls=>ready?'<span class="shelf-flow '+cls+'"><button type="button" class="prime" data-do="streamAll">'+ic.play+'この '+ready+' 曲を流す</button><button type="button" data-do="streamMix" aria-label="この '+ready+' 曲をシャッフルで流す">'+ic.shuffle+'シャッフル</button></span>':'',html=(word?'':yuiNote()+waitingNote(rows))+flow('in-list')+'<div class="collection pieces as-'+look.view+'">'+(look.view==='rows'&&seen.length?listHead():'')+sortPieces(seen).map(look.view==='rows'?line:card).join('')+'</div>'+(seen.length?'':emptyNote()),bar=page.querySelector('.shelf-look'),lb=flow('')+lookBar()+(rows.length?yuiButton():'');if(bar.last!==lb)bar.innerHTML=bar.last=lb;tellNames();
   if(html!==last){last=html;list.innerHTML=html}
   fillCovers(list,rows,db);
   afterDraw(list);onlist({rows,ids:sortPieces(seen).map(p=>p.piece),label:[siftWords(),word?'「'+box.value.trim()+'」':''].filter(Boolean).join('・')||'すべての曲'});
   const text=seen.length||emptyNote()?'':!rows.length?desktop()?'まだ曲がありません。「＋ 新しい曲」から始めます。':'まだ曲がありません。PC の奏の「作曲」で曲を開き、「スマホへ」で送ると届きます。':!seen.length?'当てはまる曲はありません。':'';
   if(!note.dataset.error){note.textContent=text;note.hidden=!text}
 }
 async function refresh(){
   if(!shown()||!list.isConnected)return stop();if(busy){again=true;return}busy=true;
   try{const got=await gather(db);if(!list.isConnected)return;rows=got.rows;note.toggleAttribute('data-error',!!got.error);if(got.error){note.hidden=false;note.textContent=got.error}draw()}
   catch(e){if(list.isConnected){note.hidden=false;note.dataset.error='';note.textContent=e.message}}
   finally{busy=false;if(again){again=false;refresh()}}
 }
 box.oninput=()=>{onfind(box.value);draw()};
 const bar=page.querySelector('.shelf-look');const pressed=e=>{const el=e.target.closest('[data-shelf]');if(el){setLook(el.dataset.shelf);draw()}};bar.onclick=list.onclick=pressed;bar.onchange=e=>{if(e.target.id==='pieceSort'){setLook('sort',e.target.value);draw()}};
 let off=[],timer=setInterval(refresh,8000);function stop(){clearInterval(timer);for(const f of off)f();off=[]}
 (desktop()?import('./sound-send.mjs').then(m=>m.onWork(refresh)):import('./listen-store.mjs').then(m=>{m.sync(db);return m.onChange(refresh)})).then(f=>off.push(f)).catch(()=>{});
 if(travelling())import('./piece-sync.mjs').then(m=>off.push(m.onPieces(refresh)));
 watchYui(refresh);
 refresh.draw=()=>{if(shown()&&list.isConnected)draw()};refresh();return refresh;
}
/** The rest of what can be done with one piece. */
export async function pieceMenu({db,piece,dialog,dlg,again=()=>{}}){
 const p=(await gather(db)).rows.find(p=>p.piece===piece);if(!p)throw Error('この曲が見つかりません');
 const flow=p.open?'<h3>プレイヤー</h3><div class="row">'+b('streamFrom:'+piece,'この曲から流す',false,'','prime')+b('streamNext:'+piece,'次に流す')+b('streamLast:'+piece,'最後に足す')+'</div>':'';
 if(desktop()){dialog(p.title,flow+'<p>'+p.link+'</p><p>スマホへ送る・やめる設定は、曲を開いて「スマホへ」から変えられます。'+(travelling()?'送るのはホストです。片付けると、ホストでも片付きます。':'')+'</p><div class="row">'+b('piece:'+piece,'曲を開く',false,'','prime')+b('pieceTrash:'+piece,'片付ける')+'</div>'+tagPick(piece,p.title)+aboutForm(p));return bindAbout(dlg,p,db,again)}
 const {sizeText}=await import('./listen-store.mjs'),older=p.row?.older;
 return dialog(p.title,flow+'<p>'+p.link+'</p>'+(p.open?'<div class="row">'+b('piece:'+piece,'曲を開く',false,'','prime')+b('pieceAsk:'+piece,'最新の版を PC に頼む')+(p.row?.hasPdf?b('piecePdf:'+piece,'元の PDF を見る'):'')+'</div><h3>この端末</h3><div class="row">'+(older?b('pieceOlder:'+piece,'前の版（第'+older.version+'版・'+sizeText(older.size)+'）を消す'):'')+b('pieceForget:'+piece,'端末から消す',false,'','danger')+'</div><p class="hint">PC にある曲は消えません。</p>':'<div class="row">'+(p.act??'')+'</div>')+tagPick(piece,p.title)+aboutForm(p));
}
export async function pieceAct({op,piece,rest=[],db,dialog,dlg,notice,again}){
 if(op==='pieceMenu')return pieceMenu({db,piece,dialog,dlg,again});
 // In the window of a piece a press changes one thing and stays there (menus.mjs).
 if(['pieceIdea','pieceCover','pieceCoverAsk'].includes(op)){const own=op==='pieceIdea'?dlg.querySelector('.about-form').dataset.piece:piece;await aboutAct({op,piece:own,v:op==='pieceIdea'?[piece,...rest]:rest,notice});return again?.()}
 if(op.startsWith('yui'))return yuiAct({op,rows:async()=>(await gather(db)).rows,dialog,dlg,again});
 if(op==='pieceFile'){await aboutAct({op,piece,v:rest,notice});return again?.()}
 if(op==='piecePdf'){
   const [{previewDialog},file]=await Promise.all([import('./preview.mjs'),desktop()?sourcePdf(piece):(await import('./listen-store.mjs')).pdfOf(db,piece)]),p=(await gather(db)).rows.find(p=>p.piece===piece);
   return previewDialog({title:p?.title??'元の PDF',part:'元の PDF',score:null,file,dialog,dlg});
 }
 if(op==='pieceTags'){const {rows}=await gather(db);if(tagReview(rows,dialog)){fillCovers(dlg,rows,db);dlg.onclick=e=>{const el=e.target.closest('[data-shelf=cand]');if(el)flipCandidate(el)}}return}
 if(op==='pieceTagsPut'||op==='pieceTagsNone'){const n=await putTags(op==='pieceTagsPut');dlg.close();notice(op==='pieceTagsPut'?n+' 個のタグを付けました':'付けずに閉じました');return again?.()}
 if(op==='pieceClash')return (await import('./piece-clash.mjs')).clashDialog({piece,dialog,dlg,notice});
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
