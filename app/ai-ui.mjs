// Open one score to Claude Code or Codex, then compare what it proposes with
// the source system by system and accept or decline in one go.
import {desktop,post} from './sync.mjs';
import {record} from './document.mjs';
import {touched,handWork,markOf,stack,stages,coverage,comparedChecks,rowsOf} from './ai-edits.mjs';
import {settleCheck} from './checks.mjs';
import {printedFrames} from './ai-bars.mjs';
import {layout,system} from './system.mjs';
import {esc} from './score.mjs';
import * as paper from './paper.mjs';

const ask=async data=>(await post('/vault/ai',JSON.stringify(data))).json();
const states={open:'確認待ち',applied:'採用済み',declined:'見送り',withdrawn:'AI が取り下げ'};
const apps={claude:'Claude Code',codex:'Codex'};
const sender=name=>/codex/i.test(name)?'Codex':/claude/i.test(name)?'Claude Code':name||'AI アプリ';
const sent=new Map();
const fingerprint=c=>markOf(JSON.stringify(c));
async function follow(c,settled=[]){
 const mark=fingerprint(c);
 await ask({action:'refresh',song:c.id,record:record(c),settled});
 sent.set(c.id,mark);
}

// ---- Hand over one score ---------------------------------------------------
async function pack(canvas){
 const {width:w,height:h}=canvas,rgba=canvas.getContext('2d').getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
 for(let i=0;i<gray.length;i++){
   const k=i*4,a=rgba[k+3]/255;
   gray[i]=255-a*(255-(.299*rgba[k]+.587*rgba[k+1]+.114*rgba[k+2]));
 }
 const body=await new Response(new Blob([gray]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
 const head=new DataView(new ArrayBuffer(12));head.setUint32(0,0x4b4e5047);head.setUint32(4,w);head.setUint32(8,h);
 return new Blob([head,body]);
}
async function sendPages(c,file,progress){
 const doc=file?await paper.openDocument(file):null,count=doc?.pages??1;
 try{
   for(let p=1;p<=count;p++){
     progress(p,count);
     const canvas=doc?await doc.render(p,3000):await paper.load(1);
     const head=new TextEncoder().encode(JSON.stringify({song:c.id,page:p})),size=new DataView(new ArrayBuffer(4));
     size.setUint32(0,head.length);
     await post('/vault/ai-page',new Blob([size,head,await pack(canvas)]));
     if(doc)canvas.width=canvas.height=1;
   }
 }finally{doc?.close()}
}
export async function shareScore(c,{pages,file,progress}){
 const mark=fingerprint(c);
 await ask({action:'share',song:c.id,record:record(c),pages});
 sent.set(c.id,mark);
 if(pages)await sendPages(c,file,progress);
}

// ---- A request that arrives from the chat ----------------------------------
let waiting=[];
export async function watchAI({items,ready}){
 if(!desktop())return;
 const bar=document.createElement('div');bar.id='aiAsk';bar.setAttribute('role','status');bar.hidden=true;document.body.append(bar);
 for(;;)try{
   const reply=await ask({action:'poll',seen:waiting.map(r=>r.id)});
   waiting=reply.waiting;bar.hidden=!waiting.length;
   if(waiting.length)bar.innerHTML='<span><b>'+esc(sender(waiting[0].client))+'</b> から校訂の依頼　「'+esc(waiting[0].query)+'」</span><button class="prime" data-do="aiAsk">確認する</button>';
   // Follow edits made here, so that the AI never works on an old copy.
   for(const s of reply.songs){
     const x=items().find(x=>x.id===s.song);
     if(x&&sent.get(x.id)!==fingerprint(x))await follow(x).catch(()=>{});
   }
 }catch{await new Promise(ok=>setTimeout(ok,5000))}
}
const plainTitle=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
const consent='<p class="hint">開くと、この曲の譜面と原譜の画像が、頼んだ AI アプリを通して Anthropic（Claude Code）または OpenAI（Codex）に送られます。ほかの曲、録音、練習記録、ログイン情報は渡しません。奏から自動で送ることもありません。</p>';
export function requestDialog({items,dialog,dlg,activate,fileOf,notice,openPanel}){
 const r=waiting[0];
 if(!r)return notice('依頼はありません。');
 const wanted=plainTitle(r.query),list=items(),hit=x=>plainTitle(x.title).includes(wanted)||wanted.includes(plainTitle(x.title));
 const ordered=[...list.filter(hit),...list.filter(x=>!hit(x))],found=list.some(hit);
 dialog('校訂の依頼','<form id="aiRequest"><p><b>'+esc(sender(r.client))+'</b> から「'+esc(r.query)+'」の校訂を頼まれています。開く曲を確かめてください。</p>'+
   (found?'':'<p class="review-hint">曲名の合う楽譜がありません。下から選ぶか、断ってください。</p>')+
   '<label class="field">開く曲<select name="song" required>'+(found?'':'<option value="">選んでください</option>')+ordered.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title+'　'+x.part)+'</option>').join('')+'</select></label>'+
   '<label><input type="checkbox" name="pages" checked> 原譜のページも渡す（小節割りの確認に必要）</label>'+consent+
   '<div class="row"><button class="prime" value="open">この曲を開く</button><button type="button" id="aiDecline">断る</button></div><p role="status"></p></form>');
 const form=dlg.querySelector('#aiRequest'),status=form.querySelector('[role=status]');
 const close=()=>{waiting=waiting.filter(x=>x!==r);document.getElementById('aiAsk').hidden=!waiting.length};
 form.querySelector('#aiDecline').onclick=async()=>{try{await ask({action:'reply',request:r.id,status:'declined'});close();dlg.close()}catch(e){status.textContent=e.message}};
 form.onsubmit=async e=>{
   e.preventDefault();
   const x=list.find(x=>x.id===form.elements.song.value),button=e.submitter;
   if(!x)return;
   button.disabled=true;
   try{
     const has=x.file||x.ref,pages=form.elements.pages.checked&&!!has;
     if(!await activate(x))throw Error('曲を開けませんでした。');
     await shareScore(x,{pages,file:pages&&x.file?await fileOf(x):null,progress:(i,n)=>{status.textContent='原譜を渡しています… '+i+' / '+n}});
     await ask({action:'reply',request:r.id,status:'opened',song:x.id});
     close();if(form.isConnected){dlg.close();notice('開きました。'+sender(r.client)+' が校訂を始めます。提案は「この楽譜」→「AI と校訂」に届きます。');openPanel?.()}
   }catch(error){status.textContent=error.message;button.disabled=false}
 };
}

// ---- Compare and decide ----------------------------------------------------
const near=(row,r)=>r.page===row.page&&Math.abs(r.staffTop+2*r.staffSpace-row.y)<3*r.staffSpace;
const inRow=(c,row)=>c.measures.flatMap((m,i)=>m.regions.some(r=>near(row,r))?[i]:[]);
function groupsOf(c,after,open){
 const rows=[...rowsOf(c)];
 for(const r of rowsOf(after))if(!rows.some(t=>t.page===r.page&&Math.abs(t.y-r.y)<3*r.space))rows.push(r);
 const groups=new Map(),now=new Map(c.measures.map((m,i)=>[m.id,[c,i]])),next=new Map(after.measures.map((m,i)=>[m.id,[after,i]]));
 for(const p of open){
   const ids=[...Object.keys(p.base),...after.measures.filter(m=>m.id.includes(p.id)).map(m=>m.id)];
   const spot=ids.map(id=>now.get(id)??next.get(id)).find(Boolean),m=spot&&spot[0].measures[spot[1]],row=m?.regions.length&&rows.find(t=>near(t,m.regions[0]));
   const at=spot?.[1]??p.measures[0]-1,key=row?'row'+rows.indexOf(row):'bars'+Math.floor(at/8);
   if(!groups.has(key))groups.set(key,{key,row,at,list:[]});
   const g=groups.get(key);g.list.push(p);g.at=Math.min(g.at,at);
 }
 return [...groups.values()].sort((a,b)=>a.row&&b.row?a.row.page-b.row.page||a.row.y-b.row.y:a.at-b.at);
}
/** Earlier proposals that these ones build upon. */
export function withNeeded(chosen,open){
 const need=new Set(chosen);
 for(let grown=true;grown;){
   grown=false;
   for(const p of open)if(need.has(p.id))for(const q of open)if(q.seq<p.seq&&!need.has(q.id)&&Object.keys(p.base).some(id=>Object.hasOwn(q.base,id)||id.includes(q.id))){need.add(q.id);grown=true}
 }
 return need;
}
function engraved(score,ids,changed){
 const out=[];
 for(let k=0;k<ids.length;k+=6){
   const part=ids.slice(k,k+6),g=layout(score,part,part.length,{prefix:true});g.print=true;
   const marks=g.bars.filter(b=>changed.has(score.measures[b.i].id)).map(b=>'<rect x="'+b.x+'" y="0" width="'+b.w+'" height="'+g.h+'" fill="#fff0cf"/>').join('');
   out.push(system(score,g,-1,-1,true).replace(/^<svg[^>]*>/,s=>s+marks));
 }
 return out.join('');
}
const spanText=list=>{const s=[...new Set(list)].sort((a,b)=>a-b),out=[];for(const n of s)if(out.at(-1)?.[1]===n-1)out.at(-1)[1]=n;else out.push([n,n]);return out.map(([a,b])=>a===b?a:a+'〜'+b).join('、')};

export async function aiDialog(o,view={}){
 const {c,dialog,dlg,edit,notice,show,current,fileOf,items}=o;
 if(!desktop())return dialog('AI と校訂','<p>Windows 版の奏で使えます。譜面はこの PC の中だけで Claude Code や Codex に渡します。</p>');
 const [state,setup]=await Promise.all([ask({action:'state',song:c.id}),ask({action:'setup'})]);
 if(current()!==c)return;
 const open=state.proposals.filter(p=>p.status==='open'),done=state.proposals.filter(p=>p.status!=='open').reverse();
 const {after,problems}=stack(c,open),usable=open.filter(p=>!problems.has(p.id)),groups=groupsOf(c,after,usable),broken=open.filter(p=>problems.has(p.id));
 const cover=state.progress&&coverage(after,state.progress),unsure=(state.progress?.unsure??[]).map(u=>({...u,at:after.measures.findIndex(m=>m.id===u.id)+1})).filter(u=>u.at);
 const compared=state.progress?comparedChecks(c,state.progress,open):{done:[],left:0};
 const kind=view.kind??'all',ready=o.ready,others=state.songs.filter(s=>s.song!==c.id),any=['claude','codex'].some(k=>setup[k]==='ready');
 const label={ready:'設定済み',none:'未設定',other:'別の場所の奏を指しています',off:'Codex 側でオフになっています',absent:'このアプリの設定が見つかりません'};
 const intro='<details class="panel"'+(state.shared?'':' open')+'><summary><b>この楽譜を開く</b>　'+(state.shared?'開いています':'まだ開いていません')+'</summary><p>Claude Code か Codex のチャットで「奏の'+esc('「'+c.title+'」')+'を校訂して」と頼むと、ここに確認が出ます。先に開いておくこともできます。AI は提案を送るだけで、採用するまで譜面は変わりません。</p>'+consent+
   (c.file||c.ref?'<label><input type="checkbox" id="aiPages" checked> 原譜のページも渡す（小節割りの確認に必要）</label>':'<p class="hint">原譜がないため、編集譜だけを渡します。</p>')+
   '<div class="row"><button id="aiShare"'+(state.shared?'':' class="prime"')+'>'+(state.shared?'原譜から渡し直す':'AI に開く')+'</button>'+(state.shared?'<button id="aiStop">閉じて、渡した内容を消す</button>':'')+'</div>'+
   '<p role="status" id="aiStatus">'+(state.shared?'開いています'+(state.pages?'（原譜つき）':'（編集譜のみ）')+'。奏で直した内容は自動で伝わります。':'開いていません')+'</p>'+
   (others.length?'<p class="hint">ほかに開いている曲　'+others.map(s=>esc(s.title)+' <button class="quiet" data-close="'+esc(s.song)+'">消す</button>').join('　')+'</p>':'')+'</details>',
  covered=(cover?'<section class="panel"><h3>AI が見た範囲</h3><div class="ai-cover">'+Object.entries(stages).map(([k,t])=>'<div><b>'+t+'</b><progress max="'+cover[k].total+'" value="'+cover[k].done+'"></progress><small>'+(cover[k].done===cover[k].total?'全 '+cover[k].total+' 小節':cover[k].done+' / '+cover[k].total+'　まだ　第'+esc(cover[k].left.slice(0,60))+(cover[k].left.length>60?'…':'')+'小節')+'</small></div>').join('')+'</div>'+
     (unsure.length?'<p class="review-hint">AI が判断できなかった所　'+unsure.length+' 件</p><ul class="ai-unsure">'+unsure.map(u=>'<li><button class="quiet" data-go="'+(u.at-1)+'">第'+u.at+'小節</button> '+stages[u.stage]+'　'+esc(u.note)+'</li>').join('')+'</ul>':'')+(compared.done.length?'<div class="ai-settle"><button id="aiSettle">AI が見比べた '+compared.done.length+' 件を確認済みにする</button><p class="hint">確認リストから外します。音は変わりません。'+(compared.left?'AI が判断できなかった小節、提案やメモの残る小節など '+compared.left+' 件は残ります。':'')+'</p></div>':'')+'<p class="hint">「見た」は AI の記録です。誤りが残っていないことの保証ではありません。</p></section>':''),
  proposed='<section><h3>提案　'+open.length+' 件</h3>'+(view.message?'<p class="ai-done" role="status">'+esc(view.message)+(view.undo?' <button id="aiUndo">この採用を取り消す</button>':'')+'</p>':'')+
   '<div class="ai-tools"><div class="row">'+[['all','すべて'],...Object.entries(stages)].map(([k,t])=>{const n=k==='all'?usable.length:usable.filter(p=>p.kind===k).length;return '<button data-kind="'+k+'" aria-pressed="'+(k===kind)+'" class="'+(k===kind?'on':'')+'"'+(n?'':' disabled')+'>'+t+' '+n+'</button>'}).join('')+'<button id="aiRefresh">更新</button></div>'+
   (usable.length?'<div class="row"><label><input type="checkbox" id="aiAll" checked> 表示中をすべて選ぶ</label><span class="push"></span><button class="prime" id="aiTake"></button><button id="aiSkip"></button></div><label class="check-memo">見送る理由・正しい直し方（任意。AI に頼み直すと伝わります）<input id="aiWhy" maxlength="240" placeholder="例　2拍目はミ♭ではなくミ"></label>':'')+'<p class="check-note ai-fault" role="alert"></p></div><div class="ai-list"></div>'+
   (broken.length?'<details open><summary>今の譜面に使えない提案　'+broken.length+' 件</summary><p class="hint">提案の後で対象の小節が変わったか、土台の提案を見送ったためです。必要なら AI にもう一度頼んでください。</p>'+broken.map(p=>'<p>第'+spanText(p.measures)+'小節　'+esc(p.summary.slice(0,160))+'<br><small>'+esc(problems.get(p.id))+'</small></p>').join('')+'<button id="aiDrop">まとめて見送る</button></details>':'')+
   (done.length?'<details><summary>処理済み　'+done.length+' 件</summary>'+done.slice(0,80).map(p=>'<p><b>'+states[p.status]+'</b>　第'+spanText(p.measures)+'小節　'+esc(p.summary.slice(0,160))+(p.declineNote?'<br><small>理由　'+esc(p.declineNote)+'</small>':'')+(p.status==='withdrawn'?'':' <button class="quiet" data-reopen="'+p.id+'">もう一度確認する</button>')+'</p>').join('')+'</details>':'')+'</section>';
 dialog('AI と校訂','<div id="aiPane">'+(open.length||view.message?proposed+covered+intro:intro+covered+proposed)+
   '<details class="ai-setup"'+(any?'':' open')+'><summary>AI アプリの設定</summary><p>使うアプリの「追加」を押し、そのアプリを終了して開き直します。設定ファイルの控えを同じ場所に残し、「kanade」の項目だけを足します。</p>'+
   ['claude','codex'].map(k=>'<div class="ai-app"><b>'+apps[k]+'</b><span>'+label[setup[k]]+'</span>'+(setup[k]==='ready'?'':'<button data-app="'+k+'"'+(setup[k]==='absent'?' disabled':'')+'>'+(setup[k]==='none'||setup[k]==='absent'?'追加':'この奏に直す')+'</button>')+'</div>').join('')+
   '<p role="status" id="aiSetup"></p><details><summary>自分で設定するとき</summary><p>Codex は「Settings」→「MCP servers」→「Add server」で、名前 kanade、STDIO、次のコマンドと引数を入れます。Claude Code は次の内容を MCP サーバー「kanade」として加えます。</p><pre class="ai-command">'+esc('command  '+setup.server.command+'\nargs     '+setup.server.args.join(' '))+'</pre></details>'+
   '<p class="hint">各社での学習への利用は、アプリ側の設定で決まります。貸譜など外に出せない資料は開かないでください。手順と確認する設定は、付属の説明「AI に校訂を頼む」にあります。</p></details></div>');
 const root=dlg.querySelector('#aiPane'),get=id=>root.querySelector('#'+id),status=get('aiStatus'),list=root.querySelector('.ai-list');
 const reload=next=>{const y=dlg.scrollTop;return aiDialog({...o,ready:o.isReady?.()??ready},{kind,...next}).then(()=>{if(dlg.open)dlg.scrollTop=y})};
 const run=(button,fn)=>{if(button)button.onclick=async()=>{button.disabled=true;try{await fn(button)}catch(e){if(status.isConnected)status.textContent=e.message;notice(e.message)}finally{button.disabled=false}}};
 run(get('aiShare'),async()=>{
   const pages=!!get('aiPages')?.checked;
   await shareScore(c,{pages,file:pages&&c.file?await fileOf(c):null,progress:(i,n)=>{if(!root.isConnected)throw Error('原譜の受け渡しを中断しました。');status.textContent='原譜を渡しています… '+i+' / '+n}});
   if(root.isConnected)await reload();
 });
 const wipe=async song=>{await ask({action:'stop',song});sent.delete(song);await reload({message:'渡した内容を PC から消しました。AI アプリの履歴に残った分は、各アプリで消してください。'})};
 run(get('aiStop'),async()=>{if(open.length&&!confirm('確認待ちの提案 '+open.length+' 件も消えます。閉じますか？'))return;await wipe(c.id)});
 for(const b of root.querySelectorAll('[data-close]'))run(b,async()=>{if(confirm('この曲に届いた提案も消えます。消しますか？'))await wipe(b.dataset.close)});
 run(get('aiRefresh'),()=>reload());
 for(const b of root.querySelectorAll('[data-kind]'))b.onclick=()=>reload({kind:b.dataset.kind});
 for(const b of root.querySelectorAll('[data-go]'))b.onclick=()=>{dlg.close();show(+b.dataset.go)};
 for(const b of root.querySelectorAll('[data-reopen]'))run(b,async()=>{await ask({action:'decide',song:c.id,list:[{id:b.dataset.reopen,status:'open'}]});await reload()});
 for(const b of root.querySelectorAll('[data-app]'))run(b,async()=>{
   const r=await ask({action:'register',app:b.dataset.app});
   if(r.error){get('aiSetup').textContent=r.error;return}
   await reload();const el=dlg.querySelector('.ai-setup');el.open=true;
   el.querySelector('#aiSetup').textContent=apps[b.dataset.app]+' に追加しました。'+apps[b.dataset.app]+' を終了して開き直してください。'+(r.done.backup?'　元の設定の控え　'+r.done.backup:'');
 });
 run(get('aiDrop'),async()=>{await ask({action:'decide',song:c.id,list:broken.map(p=>({id:p.id,status:'declined'}))});await reload()});
 run(get('aiSettle'),async()=>{
   if(current()!==c)throw Error('曲が切り替わりました。');
   const {done,left}=comparedChecks(c,state.progress,open);
   if(!done.length)return reload();
   if(!o.settle(()=>{for(const p of done)settleCheck(c,p.i)}))throw Error('確認済みにできませんでした。');
   await follow(c);await reload({message:done.length+' 件を確認済みにしました。'+(left?'残りは '+left+' 件です。':'')+'「取消」で一度に戻せます。'});
 });
 run(get('aiUndo'),async()=>{
   if(!view.undo.revert())throw Error('採用の後に別の編集をしています。「取消」で順に戻してください。');
   await follow(c,view.undo.ids.map(id=>({id,status:'open'})));await reload({message:'採用を取り消し、確認待ちに戻しました。'});
 });

 const shown=groups.map(g=>({...g,list:g.list.filter(p=>kind==='all'||p.kind===kind)})).filter(g=>g.list.length);
 if(!shown.length)list.innerHTML='<p class="hint">'+(state.shared?'確認待ちの提案はありません。':'開いてから AI に頼むと、ここに提案が届きます。')+'</p>';
 const picked=()=>[...list.querySelectorAll('[data-pick]:checked')].map(x=>x.dataset.pick);
 const count=()=>{
   const n=picked().length;
   if(get('aiTake')){get('aiTake').textContent='選んだ '+n+' 件を採用';get('aiSkip').textContent='選んだ '+n+' 件を見送る';get('aiTake').disabled=get('aiSkip').disabled=!n;const all=list.querySelectorAll('[data-pick]').length;get('aiAll').checked=n===all;get('aiAll').indeterminate=n>0&&n<all}
   for(const el of list.querySelectorAll('.ai-row')){const boxes=[...el.querySelectorAll('[data-pick]')],on=boxes.filter(x=>x.checked).length,all=el.querySelector('[data-group]');all.checked=on===boxes.length;all.indeterminate=on>0&&on<boxes.length}
 };
 async function take(ids){
   if(!ids.length)return;
   if(current()!==c)throw Error('曲が切り替わりました。');
   const need=withNeeded(ids,open),chosen=open.filter(p=>need.has(p.id)),extra=chosen.length-ids.length,{after:next,problems}=stack(c,chosen);
   if(problems.size)throw Error('選んだ提案の一部が今の譜面に使えません。「更新」を押して確かめてください。');
   const hand=handWork(c,next);
   if((hand||extra)&&!confirm((extra?'土台になる提案 '+extra+' 件も一緒に採用します。\n':'')+(hand?'手で直した音 '+hand+' 個も、提案の内容に変わります。\n':'')+'採用しますか？'))return;
   const at=touched(c,next)[0]?.i??0;
   // One edit, so one 取消 returns all of it. stack() has checked every step.
   try{edit(()=>{c.measures=next.measures;c.notes=next.notes},at)}
   catch(e){throw Error('採用できませんでした。譜面は変わっていません。理由　'+e.message)}
   const revert=o.undoLast(),taken=chosen.map(p=>p.id);
   await follow(c,taken.map(id=>({id,status:'applied'})));
   await reload({message:taken.length+' 件を採用しました。「取消」でも一度に戻せます。',undo:{ids:taken,revert}});
 }
 const skip=async ids=>{if(!ids.length)return;await ask({action:'decide',song:c.id,list:ids.map(id=>({id,status:'declined',note:get('aiWhy')?.value??''}))});await reload({message:ids.length+' 件を見送りました。'})};
 run(get('aiTake'),()=>take(picked()));run(get('aiSkip'),()=>skip(picked()));
 if(get('aiAll'))get('aiAll').onchange=e=>{for(const x of list.querySelectorAll('[data-pick]'))x.checked=e.target.checked;count()};
 const changed=new Set(touched(c,after).filter(x=>!x.removed).map(x=>x.id)),gone=new Set(touched(c,after).filter(x=>x.removed).map(x=>x.id));
 const draw=el=>{
   const g=shown[+el.dataset.g],ids=new Set(g.list.flatMap(p=>[...Object.keys(p.base),...after.measures.filter(m=>m.id.includes(p.id)).map(m=>m.id)]));
   const bars=(score,extra)=>g.row?inRow(score,g.row):score.measures.flatMap((m,i)=>ids.has(m.id)||extra?.has(m.id)?[i]:[]);
   const old=bars(c,gone),next=bars(after),body=el.querySelector('.ai-compare');
   const before=new Set([...changed,...gone]);
   body.innerHTML=(g.row&&ready?'<div class="ai-source"><small>原譜　灰色の点線は今の枠、紫は提案後の枠</small><div><canvas></canvas><svg viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg><div class="ai-numbers"></div></div></div>':'')+
     '<div><small>今</small><div class="ai-line">'+(old.length?engraved(c,old,before):'（小節なし）')+'</div></div><div><small>提案をすべて採用した後</small><div class="ai-line">'+(next.length?engraved(after,next,changed):'（小節なし）')+'</div></div>';
   const canvas=body.querySelector('canvas');
   if(canvas){
     const r=g.row,pad=2*r.space,x=Math.max(0,r.x-.01),y=Math.max(0,r.top-6*r.space),w=Math.min(1,r.end+.01)-x,h=Math.min(1,r.top+10*r.space)-y;
     paper.crop(canvas,{page:r.page,x,y,w,h}).catch(()=>canvas.replaceWith('原譜を表示できません'));
     const edges=(score,style)=>printedFrames(score,{...r,measures:inRow(score,r)}).map(f=>[(f.r.x-x)/w*1000,(f.r.x+f.r.w-x)/w*1000,f]).map(([a,b])=>'<path d="M'+a+' 0V1000M'+b+' 0V1000" '+style+'/>').join('');
     const same=JSON.stringify(inRow(c,r).map(i=>c.measures[i].regions))===JSON.stringify(inRow(after,r).map(i=>after.measures[i].regions));
     body.querySelector('svg').innerHTML=edges(c,'stroke="#77736b" stroke-width="2" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"')+(same?'':edges(after,'stroke="#6040c8" stroke-width="3" vector-effect="non-scaling-stroke"'));
     body.querySelector('.ai-numbers').innerHTML=printedFrames(after,{...r,measures:inRow(after,r)}).map(f=>'<i style="left:'+(f.r.x-x)/w*100+'%">'+(f.first+1)+(f.last>f.first?'〜'+(f.last+1):'')+'</i>').join('');
   }
 };
 shown.forEach((g,k)=>{
   const el=document.createElement('article'),touchedAt=g.list.flatMap(p=>p.measures);
   el.className='panel ai-row';el.dataset.g=k;
   el.innerHTML='<div class="row between"><label><input type="checkbox" data-group checked> <b>'+(g.row?g.row.page+'ページ　'+g.row.row+'段目':'小節ごと')+'</b>　第'+spanText(touchedAt)+'小節</label><div class="row"><button class="take">この段の '+g.list.length+' 件を採用</button><button class="skip">見送る</button></div></div>'+
     '<div class="ai-compare"></div><ul>'+g.list.map(p=>'<li><label><input type="checkbox" data-pick="'+p.id+'" checked> <span class="ai-kind ai-'+p.kind+'">'+stages[p.kind]+'</span> 第'+spanText(p.measures)+'小節　'+esc(p.summary)+(p.handCorrected?' <b class="review-hint">手で直した音 '+p.handCorrected+' 個が変わります</b>':'')+'</label></li>').join('')+'</ul>';
   el.querySelector('[data-group]').onchange=e=>{for(const x of el.querySelectorAll('[data-pick]'))x.checked=e.target.checked;count()};
   for(const x of el.querySelectorAll('[data-pick]'))x.onchange=count;
   run(el.querySelector('.take'),()=>take(g.list.map(p=>p.id)));run(el.querySelector('.skip'),()=>skip(g.list.map(p=>p.id)));
   list.append(el);
 });
 count();
 // Draw only what comes into view. A whole score may hold a hundred systems.
 const seen=new IntersectionObserver(rows=>{for(const r of rows)if(r.isIntersecting){seen.unobserve(r.target);if(root.isConnected)draw(r.target)}},{root:dlg,rootMargin:'400px'});
 for(const el of list.querySelectorAll('.ai-row'))seen.observe(el);
}
