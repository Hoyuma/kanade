import {onNews,paceState} from './pace.mjs';
import * as paper from './paper.mjs';
import {openRecognition} from './recognition-ui.mjs';
import {showReview,confirmCoverage} from './result-review.mjs';
import {isMusic} from './asset.mjs';
import {host,signedIn,onLogout,post} from './sync.mjs';
import {io,transferKey} from './storage.mjs';
import {draftKey,index as editionList,fetchEdition,localHistory} from './editions.mjs';
import {esc,parse} from './score.mjs';
import {uid,digest,hydrate} from './document.mjs';
import {download} from './transfer.mjs';
import {staff} from './staff.mjs';
import {firstReadable,indexMusic} from './exchange.mjs';
import {answer,ranges,topics,jobName,mergeRows,jobBase,ensure,requestSpec,resultData,checkHead,retarget} from './jobs.mjs';
import {changedAt,jobApi,listen,listening,retryRemote,receivingStatus} from './job-client.mjs';
import {confirmedOnly,resumeInfo,withoutReceipt,retainedReason} from './partial-review.mjs';
import {prepareReview,recordReview,includeEarlierReview,openReview,pitchChoices,adoptedPitch} from './rehearsal.mjs';
import {draftsFor,batchEditors} from './job-drafts.mjs';
import {judgeResult} from './prove.mjs';

const by=id=>document.getElementById(id);
const judged=new Map(),infos=new Map(),watchers=new Map();
let asked=null;
export const lastAsked=()=>asked;
onLogout(()=>{for(const t of watchers.values())clearTimeout(t);watchers.clear();infos.clear()});
const taken=(x,{id,op})=>op==='transcribe'?x.measures.some(m=>m.recognition?.id===id):
 x.measures.some(m=>m.review?.job===id&&!openReview(m))&&!x.measures.some(m=>m.review?.job===id&&openReview(m));
/** The latest request of a song on any device, or undefined. */
export function jobInfo(x){const info=infos.get(x.id);return info&&{...info,adopted:info.state==='done'&&taken(x,info)}}
export const jobText=info=>info.adopted?'採用済み':jobName[info.state];
export const jobLabel=x=>{const info=jobInfo(x);return info?'結 ・ '+jobText(info):'結へ'};
/** The next song without a request, in the order of the shelf. */
export function nextSong(items,x){
 const free=y=>y!==x&&y.file&&(!infos.has(y.id)||['cancelled','removed'].includes(infos.get(y.id).state))&&!y.measures.some(m=>m.recognition);
 const at=items.indexOf(x);
 return items.slice(at+1).find(free)??items.slice(0,Math.max(0,at)).find(free)??null;
}
const tell=()=>dispatchEvent(new Event('kanade-jobs'));
const note=(x,row,count=1)=>{infos.set(x.id,{id:row.spec.id,op:row.spec.op,state:row.state,at:row.at,count});tell()};
// Restore just the latest state per song. Results and instructions are read only
// when the player opens the request. A PC knows its own requests as well.
let checking=false;
let cloudRows=null;onNews(['jobs'],()=>{cloudRows=null});
/** fresh: someone has just opened the list, so the cloud is asked in any case. */
let looking=null;
export async function refreshJobLabels(items,originals,fresh=false){
 if(fresh){await looking?.catch(()=>{});cloudRows=null}
 return looking=labelJobs(items,originals);
}
async function labelJobs(items,originals){
 if(checking||!host()&&!signedIn()||document.hidden)return;
 checking=true;
 try{
   const latest=new Map(),put=row=>{const old=latest.get(row.version);if(!old||(row.at??0)>(old.at??0)||row.id===old.id&&!old.own)latest.set(row.version,row)};
   if(host())for(const row of (await jobApi(false,'summary')).toReversed())latest.set(row.spec.version,{version:row.spec.version,id:row.spec.id,op:row.spec.op,state:row.state,at:row.at,own:true});
   if(signedIn())try{if(!cloudRows||cloudRows.at<=changedAt||Date.now()-cloudRows.at>(paceState.old||!paceState.last?60000:1800000))cloudRows={at:Date.now(),rows:await jobApi(true,'summary')};for(const row of cloudRows.rows)put(row)}catch(e){if(!host())throw e}
   if(!host()&&!signedIn())return;
   for(const x of items){
     const version=originals.list(x).find(m=>x.sourceId?m.version===x.sourceId:isMusic(m.kind));
     if(!version||!host()&&!version.allowed)continue;
     const row=latest.get(version.version);
     if(row&&jobName[row.state])infos.set(x.id,row);else infos.delete(x.id);
     for(const b of document.querySelectorAll('.album [data-do="request:'+x.id+'"],.mini [data-do="request:'+x.id+'"]'))b.textContent=jobLabel(x);
   }
   tell();
 }catch{/* offline: preserve the last visible state */}
 finally{checking=false}
}
const description=row=>{
 const progress=row.total?' ・ '+row.count+' / '+row.total+(row.spec.op==='batch'?' 小節':' ページ'):'';
 const name=!row.remote&&host()&&row.state==='waiting'?'PC 受付済み・未着手':jobName[row.state];
 return [name+progress,row.stage,row.span,row.reason].filter(Boolean).join('　');
};
const range=spec=>spec.op==='transcribe'?'打ち込み ・ '+(spec.pages?spec.pages+' ページ':'全ページ'):
 '校訂 ・ 第 '+spec.targets.map(t=>t.index+1).join('、')+' 小節';

export async function jobDialog({x,index,next:following=()=>null,originals,dialog,db,notice,legacy,adopt,source=false,batch=false,redraw,reader:openReader=null,straighten=null}){
 const remote=!host();
 const {state,save:saveValue}=await draftsFor(db,x);
 const version=originals.list(x).find(m=>x.sourceId?m.version===x.sourceId:isMusic(m.kind));
 const grant=async(force=false)=>{
   if(!remote&&!force)return;
   const original=await io(db,(s,f,t)=>t.get(transferKey(version)));
   const draft=await io(db,(s,f,t)=>t.get(draftKey(version)));
   if(!original?.allowed||remote&&!draft?.grant||!signedIn())throw Error('「保存と同期」でログインし、原本と編集の同期を許可してください。');
 };
 batch=!!(batch&&version&&!state.pending);
 if(batch){
   dialog('結にまとめて依頼','<strong>'+esc(x.title)+'</strong> ・ '+esc(x.part)+
     '<p role="status" id="jobMessage"></p><div id="pendingJobs"></div><div id="jobList"></div>'+
     '<section id="jobForm" class="batch-layout"><div id="drafts"></div><aside><h3>依頼内容の確認</h3>'+
     '<p>'+esc(version.kind.toUpperCase())+' ・ 原本 '+esc(version.hash.slice(0,10))+'…</p>'+
     '<p>'+(remote?'クラウド経由で自宅 PC に送ります。原本と編集の同期が必要です。':'この PC だけで実行します。')+'</p>'+
     '<p class="hint">現在の編集譜と指示を使います。定型の音高修正以外は確定した枠と画像対応モデルが必要です。切り抜き画像は保存・送信しません。</p>'+
     '<label>全体への一言<textarea id="context" maxlength="240" rows="3" placeholder="例　特に臨時記号を確認">'+esc(state.context)+'</textarea></label>'+
     '<button id="sendBatch" class="prime"></button><p class="hint">下書きはこの端末に自動保存します。送信前にもう一度確認します。</p></aside></section>');
   by('modal').className='batch-dialog';
 }else dialog('結に依頼','<strong>'+esc(x.title)+'</strong> ・ '+esc(x.part)+
   '<p class="hint">'+(remote?'送信先はクラウド経由で自宅 PC の結です。同期済みの原本と編集版、対象と指示を使います。画像の切り抜きは送りません。':
   'この PC の保管庫から直接、結へ渡します。遠隔依頼の受信は下から別に開始できます。')+'</p>'+
   '<div class="row"><button type="button" data-do="jobs">依頼の一覧</button><button id="refreshJobs">依頼を更新</button>'+
   (!remote?'<button id="listenJobs"></button>':'')+'</div>'+
   (!remote?'<p class="hint">受信中はこのタブで認証を更新し、スマホの依頼を取得します。原本と編集版を PC に保存して結を実行し、結果の XML・位置・指摘を返します。ログアウトやタブ終了で受信を停止します。</p>':'')+
   '<div id="recognized"></div>'+(!remote?'<p id="receivingStatus" role="status"></p>':'')+
   '<p role="status" id="jobMessage"></p><p class="hint" id="homeHealth"></p><div id="pendingJobs"></div><div id="jobList"></div>'+
   (version?'<section id="jobForm">'+(x.file?'<h3>原譜から打ち込み</h3><div class="row"><input id="requestPages" aria-label="対象ページ" placeholder="全ページ または 2-4"><button id="sendScore">打ち込みを依頼</button></div>':'')+
   '<h3>第 '+(index+1)+' 小節の校訂</h3><div class="row" id="topics">'+topics.map((t,i)=>'<label><input type="checkbox" value="'+i+'" '+(!i?'checked':'')+'>'+t+'</label>').join('')+'</div>'+
   '<p class="hint">定型の音高修正は「1音目はファ♯」。その他の相談は確定した枠と画像対応モデルが必要です。音高以外は指摘として返ります。</p>'+
   '<div class="row"><input id="targetText" maxlength="240" aria-label="依頼文" placeholder="1音目はファ♯"><button id="addTarget">下書きに追加</button></div>'+
   '<div id="drafts"></div><label class="field">全体への一言<input id="context" maxlength="240" value="'+esc(state.context)+'"></label><button class="prime" id="sendBatch">まとめて依頼</button></section>':
   '<p>この譜面には登録済みの原本がありません。PDF・画像または MusicXML を取り込んでください。</p>')+
   '<p><button id="manualJob">手元の XML・依頼文のコピー</button></p>');
 const msg=by('jobMessage'),list=by('jobList'),pending=by('pendingJobs');
 const active=()=>msg.isConnected&&by('modal').open;
 const modal=by('modal');
 const closed=()=>{
   if(active())return;
   modal.removeEventListener('close',closed);redraw();
 };
 modal.addEventListener('close',closed);
 const button=(parent,text,fn)=>{
   const el=document.createElement('button');el.type='button';el.textContent=text;parent.append(el);action(el,fn);return el;
 };
 // Both histories, once each. A PC also shows what the other devices asked for.
 const fetchRows=async()=>{
   if(remote)return jobApi(true,'list',{version:version.version},version.version);
   const local=await jobApi(false,'list',{version:version.version},version.version);
   if(!signedIn())return local;
   const [asset,draft]=await Promise.all([transferKey(version),draftKey(version)].map(k=>io(db,(s,f,t)=>t.get(k))));
   if(!asset?.allowed||!draft?.grant)return local;
   return mergeRows(local,await jobApi(true,'list',{version:version.version},version.version).catch(()=>[]));
 };
 const saveDraft=()=>saveValue().catch(e=>msg.textContent=e.message);
 if(by('context'))by('context').oninput=e=>{state.context=e.target.value;saveDraft()};
 let busy=false;
 const action=(el,fn)=>{
   if(el)el.onclick=async()=>{
     if(busy)return;
     busy=true;el.disabled=true;msg.textContent='確認中…';
     try{await fn();if(msg.textContent==='確認中…')msg.textContent=''}
     catch(e){msg.textContent=e.message}
     finally{busy=false;el.disabled=false}
   };
 };
 // The generated MusicXML is a separate, immutable asset. Never replace the
 // user's K05/K08 reference file with the editable single-voice projection.
 const archiveKey=hash=>['job-xml',x.id,hash];
 const ref=x.measures.find(m=>m.recognition)?.recognition;
 if(ref&&by('recognized'))button(by('recognized'),'採用した認識原文を保存',async()=>{
   let blob=await io(db,(s,f)=>f.get(archiveKey(ref.hash)));
   if(!blob){
     if(remote&&!ref.remote)throw Error('この結果は依頼元の PC にあります。');
     if(!remote){
       try{
         const saved=await (await post('/vault/recognition',JSON.stringify({song:x.id,hash:ref.hash}))).blob();
         if(await digest(saved)===ref.hash)blob=saved;
       }catch{} // Older vaults may have only the original Yui task.
     }
     if(!blob){
       await grant();
       const body={id:ref.id,attempt:ref.attempt,remote:ref.remote};
       const data=resultData(await jobApi(remote,'result',body,ref.id));
       blob=new Blob([data.xml]);
     }
     ensure(await digest(blob)===ref.hash);
     await io(db,(s,f)=>f.put(blob,archiveKey(ref.hash)));
   }
   ensure(await digest(blob)===ref.hash);
   download(blob,x.title+'-recognition.musicxml');
 });
 if(ref?.audit&&by('recognized')){
   const note=document.createElement('p');
   note.textContent=(ref.audit.unverified?'採用済み ・ 未確認を残して採用':'採用済み')+'　'+ref.audit.summary;
   by('recognized').prepend(note);
 }
 const targetName=item=>{
   const at=x.measures.findIndex(m=>m.id===item.measure);
   return at<0?'小節がありません':at===item.index?'第 '+(at+1)+' 小節':'第 '+(item.index+1)+' → '+(at+1)+' 小節';
 };
 function drafts(){
   if(!by('drafts')||!active())return;
   const target=by('drafts');target.replaceChildren();
   if(batch){
     const send=by('sendBatch');
     const count=()=>{
       send.disabled=!state.targets.length;
       send.textContent=state.targets.length+' 小節を結に送る';
     };
     batchEditors(target,x,state,()=>{count();saveDraft()});
     count();return;
   }
   state.targets.forEach((item,i)=>button(target,targetName(item)+' ・ '+item.kinds.join('、')+'　'+item.text+'　×',async()=>{
     state.targets.splice(i,1);await saveValue(state);drafts();
   }));
 }
 // Only follow requests that this tab has already opened. Recheck the grant
 // before polling. Never fetch the result or import it in the background.
 function watch(rows){
   const key=version.version;
   clearTimeout(watchers.get(key));watchers.delete(key);
   if(rows[0])note(x,rows[0],rows.length);
   const pending=rows.filter(r=>['running','waiting'].includes(r.state));
   if(!pending.length)return;
   const timer=setTimeout(async()=>{
     try{
       await grant();
       const latest=await fetchRows();
       if(watchers.get(key)!==timer)return;
       const done=latest.filter(r=>pending.some(p=>r.spec.id===p.spec.id&&p.attempt===r.attempt)&&['done','failed'].includes(r.state));
       if(done.length)notice('結 ・ '+x.title+'　'+jobName[done[0].state]);
       watch(latest);
     }catch{if(watchers.get(key)===timer)watchers.delete(key)}
   },9000);
   watchers.set(key,timer);
 }
 async function refresh(){
   if(!version)return;
   if(remote&&!signedIn())throw Error('保存と同期でログインしてください。');
   await grant();
   const rows=await fetchRows();
   watch(rows);
   if(!active())return;
   // A lost submit response must not invite a second send. Compare the
   // immutable request before dropping a pending copy or any batch draft.
   if(state.pending?.revision&&rows.some(r=>r.spec.id===state.pending.id&&
       JSON.stringify(requestSpec(r.spec))===JSON.stringify(requestSpec(state.pending)))){
     if(state.pending.op==='batch'){state.targets=[];state.context=''}
     delete state.pending;
     await saveValue(state);
     if(!active())return;
     showPending();drafts();
   }
   const wasOpen=list.querySelector('.older-jobs')?.open;
   list.replaceChildren();
   list.dataset.running=String(rows.some(r=>r.state==='waiting'||r.state==='running'));
   msg.textContent=rows.length?'最新の状態です':state.pending?'クラウドの受付をまだ確認できていません。':'この版への依頼はありません。';
   const health=by('homeHealth');
   if(health)health.textContent='';
   if(remote&&health&&rows.some(r=>r.state==='waiting')){
     health.textContent='受付済みです。再送は不要です。PC の「設定」→「保存と同期」→「この PC の設定・接続診断」でログインと受信を確認してください。';
     jobApi(true,'health').then(({last,now})=>{
       if(!active()||!health.isConnected||!health.textContent)return;
       const elapsed=last?Math.max(0,Math.floor((now-last)/1000)):null;
       health.textContent=elapsed===null?'PC の受信確認はまだ届いていません。'+health.textContent:
         elapsed<60?'PC が '+elapsed+' 秒前に依頼を確認しました。処理が始まらない場合は PC 側の原本の同期許可を確認してください。':
           'PC の最終受信確認は '+Math.floor(elapsed/60)+' 分前です。'+health.textContent;
     }).catch(()=>{});
   }
   // One request is in question at a time. What came before is folded away.
   let older=null;
   if(rows.length>1){
     older=document.createElement('details');older.className='older-jobs';older.open=!!wasOpen;
     older.innerHTML='<summary>以前の依頼　'+(rows.length-1)+' 件</summary><p class="hint">新しい依頼の結果を採用すると、前の結果の未確認は新しい指摘に置き換わります。確認済み・手で直した小節は残ります。</p>';
   }
   for(const row of rows){
     const {spec,attempt}=row,away=remote||!!row.far;
     const body={id:spec.id,attempt,remote:!!row.remote};
     const section=document.createElement('section');section.className='panel';(row===rows[0]?list:older).append(section);
     if(row===rows[1])list.append(older);
     const made=[row.at?new Date(row.at).toLocaleString('ja-JP',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'',
       row.shared?'PC で依頼':row.remote||away?'クラウド経由で依頼':'この PC で依頼'].filter(Boolean).join('　');
     const stamp=document.createElement('small');stamp.className='job-when';stamp.textContent=made;section.append(stamp);
     const line=document.createElement('p');
     line.textContent=range(spec)+'　'+(adoptedPitch(x,row)?'採用済み':description(row));section.append(line);
     if(spec.targets.length){
       const texts=document.createElement('small');texts.className='job-when';
       texts.textContent=spec.targets.map(t=>'第 '+(t.index+1)+' 小節　'+t.text).join(' ／ ')+(spec.context?' ／ '+spec.context:'');section.append(texts);
     }
     const run=async op=>{
       await grant(away);
       await jobApi(away,op,body,spec.id);
       await refresh();
     };
     if(!away&&row.remote){
       section.append('遠隔依頼 ・ 取消はスマホから');
       if(row.state==='failed')button(section,'PC から再試行',async()=>{
         await grant(true);
         if(!listening()&&!confirm('再試行し、このタブでスマホからの遠隔依頼を受信しますか？'))return;
         await retryRemote(row);
         if(!active())return;
         if(!listening())listen(true,notice,db);
         if(by('listenJobs'))by('listenJobs').textContent='遠隔受信を停止';
         msg.textContent='再試行を受け付けました。このタブで遠隔受信を続けます。';
       });
       if(row.state!=='done')continue;
     }
     const checkCurrent=async resume=>{
       if(resume)ensure(await jobBase(x)===resume.base);
       if(!away&&!row.remote){
         await originals.current(x);
         return;
       }
       if(!away){
         const original=await io(db,(s,f,t)=>t.get(transferKey(version)));
         if(!original?.allowed||!signedIn())throw Error('「保存と同期」でログインし、同期を許可してください。');
         const tasks=await jobApi(true,'list',{},version.version);
         ensure(tasks.some(r=>r.spec.id===spec.id&&r.attempt===attempt&&r.state==='done'));
       }else await grant(true);
       if(resume){
         const draft=await io(db,(s,f,t)=>t.get(draftKey(version)));
         ensure(!draft?.pending&&!draft?.deleted&&!draft?.conflict);
       }
       await checkHead(resume?{...spec,base:resume.base,revision:null}:spec,await editionList(version),r=>fetchEdition(version,r));
     };
     if(!row.shared&&['waiting','running'].includes(row.state))button(section,'取り消す',()=>run('cancel'));
     if(!row.shared&&row.state==='failed')button(section,'再試行',()=>run('retry'));
     if(away&&row.state==='done')button(section,'クラウドの結果を削除',async()=>{
       if(confirm('クラウドの結果 XML・位置・指摘と共有した校訂用の下書きを削除しますか？ 未採用の下書きはこの結果から再開できなくなります。採用時に保存した原文と確認記録は残ります。'))await run('discard');
     });
     if(row.state==='done')button(section,row.remote||row.far?'クラウドの状態と結果を確認':'結果を確認',async()=>{
       await grant(away);
       let resume=null;
       const current=()=>checkCurrent(resume);
       const result=resultData(await jobApi(away,'result',body,spec.id));
       const reader=openReader?await openReader():paper;
       const readable=source&&!!reader&&x.sourceId===spec.version&&x.sourceHash===spec.hash;
       if(!active()||!section.isConnected)return;
       section.querySelector('.job-result')?.remove();
       const view=document.createElement('div');view.className='job-result';section.append(view);
       const stateLine=document.createElement('p');stateLine.setAttribute('role','status');view.append(stateLine);
       const model=result.report.filter(t=>/Qwen|画像校正|起動済みの画像モデル/.test(t)).slice(0,2).join(' ・ ');
       if(model){const note=document.createElement('small');note.textContent=model;view.append(note)}
       const details=document.createElement('details'),summary=document.createElement('summary');
       summary.textContent='処理報告（'+result.report.length+' 件）';
       details.append(summary);
       const report=document.createElement('p');report.style.whiteSpace='pre-wrap';
       report.textContent=result.report.join('\n')+(result.skipped.length?'\n除外ページ '+result.skipped.join('、'):'');
       details.append(report);
       const preview=document.createElement('div');view.append(preview,details);
       if(result.skipped.length)view.append('除外ページ '+result.skipped.join('、'));
       button(view,'結果の XML を保存',()=>download(new Blob([result.xml]),x.title+'-yui.musicxml'));
       const full=spec.op==='transcribe';
       let display,projection='';
       const fingerprint=data=>digest(new Blob([JSON.stringify(data)]));
       const accept=async(next,alive=()=>true,draft=undefined,summary='',held=[])=>{
           await current();
           if(full){
             const blob=new Blob([result.xml]),hash=await digest(blob);
             const repairKey=['recognition-draft',x.id,spec.id,attempt,hash];
             const getDraft=()=>io(db,(s,f,t)=>t.get(repairKey));
             const saved=await getDraft();
             if(draft===undefined&&view.querySelector('.repair'))throw Error('下書きを閉じるか、下書き内で採用してください。');
             if(draft===undefined&&saved?.history?.length){
               const edits=[...new Set(saved.history.map(h=>h[0]+1))].join('、');
               if(!confirm('第 '+edits+' 小節の下書きを反映せず、認識時の版を採用しますか？'))return;
             }
             const coverage=structuredClone(display.coverage);
             for(const i of held){
               if(!coverage.local.has(i))coverage.local.set(i,new Set());
               coverage.local.get(i).add(retainedReason);
             }
             includeEarlierReview(coverage,x,next,resume?retainedReason:null,held);
             if(summary||projection)coverage.global.push('編集用コピーへの変換　'+(summary||projection));
             if(draft!==undefined&&saved?.history?.length){
               for(const [i] of saved.history){
                 if(!coverage.local.has(i))coverage.local.set(i,new Set());
                 coverage.local.get(i).add('下書きで編集したため再照合が必要です');
               }
             }
             const resultHash=await fingerprint(result),editionHash=await withoutReceipt(next),beforeConsent=await jobBase(next);
             const consent=await confirmCoverage(coverage);
             if(!consent)return;
             await current();
             const fresh=resultData(await jobApi(away,'result',body,spec.id));
             ensure(await fingerprint(fresh)===resultHash&&await jobBase(next)===beforeConsent);
             ensure((await getDraft())?.version===saved?.version&&await alive());
             await io(db,(s,f)=>f.put(blob,archiveKey(hash)));
             ensure(hash===await digest(await io(db,(s,f)=>f.get(archiveKey(hash)))));
             const candidate=hydrate(structuredClone(next));
             recordReview(candidate,spec,{id:spec.id,attempt,remote:away||!!row.remote,hash,resultHash,editionHash,draft:draft??null},coverage,consent);
             next=candidate;
             await current();
             await originals.current(x);
             ensure((await getDraft())?.version===saved?.version);
           }
           ensure(await alive()&&await jobBase(x)===(resume?.base??spec.base)&&active()&&view.isConnected);
           const first=display?.coverage.first;
           adopt(next,full&&Number.isFinite(first)?first:Math.max(0,next.measures.findIndex(openReview)));
       };
       const repair=document.createElement('button');
       repair.type='button';repair.className='prime';repair.textContent='下書きで開く';
       const offer=()=>{
         if(resume||!full||result.xml.length>4194304)return;
         stateLine.after(repair);
         repair.onclick=async()=>{
           if(busy||view.querySelector('.repair'))return;
           busy=true;repair.disabled=true;
           const root=document.createElement('div');view.append(root);
           try{
             const transfer=(away||row.remote)&&!row.shared&&!resume?async(op,data={})=>{
               await grant(true);
               ensure(active()&&root.isConnected&&await jobBase(x)===spec.base);
               const resultHash=await fingerprint(result);
               await originals.current(x);
               let sourceState,editState;
               await io(db,(s,f,t)=>{
                 sourceState=t.get(transferKey(version));editState=t.get(draftKey(version));
               });
               const state=editState.result;
               if(!sourceState.result?.allowed||!state?.grant||state.pending||state.deleted||state.conflict)
                 throw Error('編集版の同期を許可し、未送信の変更と競合を確認してください。');
               ensure(active()&&root.isConnected&&signedIn());
               return jobApi(true,op,{...data,attempt,reader:1,base:spec.base,resultHash},spec.id);
             }:null;
             await openRecognition(root,{result,spec,transfer,preview:display,song:x.id,attempt,db,source:readable,reader:reader??undefined,
               commit:async(score,alive,draft,summary,memos={})=>{
                 await current();
                 const next=await prepareReview(x,row,score,result);
                 for(const [k,text] of Object.entries(memos))if(next.measures[k])next.measures[k].request=text;
                 const kept=next.measures.flatMap((m,k)=>x.measures.some(n=>n.id===m.id&&JSON.stringify({...n,request:0})===JSON.stringify({...m,request:0}))?[k+1]:[]);
                 if(kept.length&&!confirm('手修正・確認履歴を残す小節　'+kept.join('、')+'。これらの小節の下書きは反映しません。続けますか？'))return;
                 await accept(next,alive,draft,summary);
               }});
             if(root.isConnected)root.scrollIntoView({block:'start'});
           }catch(e){root.remove();stateLine.textContent='下書きを開けません。'+e.message}
           finally{busy=false;repair.disabled=false}
         };
       };
       try{
         if(result.xml.length>4194304)throw Error('譜面の表示上限を超えています。');
         if(full&&readable&&reader.load){
           const key=spec.id+'/'+attempt;
           let found=judged.get(key);
           if(!found){
             // A long score takes a while on a phone, and the result is usable without it.
             let wait=true;const go=document.createElement('button');go.textContent='照合を待たずに表示';go.onclick=()=>{wait=false};stateLine.after(go);
             try{
               found=await judgeResult(result,reader,{alive:()=>wait&&active()&&view.isConnected,progress:(n,all)=>stateLine.textContent='原譜と照合しています… '+n+' / '+all+' 小節'});
               if(found)judged.set(key,found);
             }catch{/* the questions stay as 結 asked them */}
             go.remove();
             if(!active()||!view.isConnected)return;
             stateLine.textContent='';
           }
           if(found)answer(result,found);
         }
         display=showReview(preview,result,readable,spec.targets[0]?.index||0,full,reader??undefined);
         if(display.coverage.cleared?.length||display.coverage.hinted?.length){
           const {cleared,hinted}=display.coverage,box=document.createElement('details');box.className='print-answers';
           box.innerHTML='<summary>原譜と照合しました　確認を省いた小節 '+cleared.length+(hinted.length?'　・　長さの手がかり '+hinted.length:'')+'</summary>'+
             (cleared.length?'<p>第 '+ranges(cleared)+'</p><p class="hint">音の数・高さ・長さ・臨時記号・休符が、印刷とすべて一致した小節です。結は確認を求めていましたが、確認リストには入れません。採用した後も、いつでも直せます。</p>':'')+
             (hinted.length?'<p>第 '+ranges(hinted)+'　印刷から読んだ長さを、確認の理由に添えました。</p>':'');
           stateLine.after(box);
         }
         if(full&&ref?.audit&&ref.id===spec.id&&ref.attempt===attempt&&ref.audit.source===spec.version&&ref.audit.base===spec.base){
           ensure(ref.resultHash===await fingerprint(result)&&ref.hash===await digest(new Blob([result.xml])));
           const left=new Set(ref.audit.groups.filter(g=>g.reason==='部分採用で元の小節を維持').flatMap(g=>g.ids));
           const kept=x.measures.flatMap((m,i)=>left.has(m.id)&&!ref.audit.seen.includes(m.id)?[i+1]:[]);
           stateLine.textContent=kept.length?'部分採用済み　元の内容を維持した小節　'+kept.join('、')+'。校訂で確認し、必要な小節を再依頼できます。':'採用記録あり　この結果は重複して反映しません。';
           if(!kept.length)return;
           resume=await resumeInfo(x,row,await fingerprint(result),await digest(new Blob([result.xml])));
           if(!resume)return;
         }
         if(adoptedPitch(x,row)){
           stateLine.textContent='採用済み ・ この結果は編集譜に反映されています。';
           if(active()&&view.isConnected)view.scrollIntoView({block:'nearest'});
           return;
         }
         stateLine.textContent='採用できるか確認中…';
         if(full)await current();
         if(!active()||!view.isConnected)return;
         let parsed;
         try{
           try{parsed=parse(result.xml)}
           catch(error){
             if(!full)throw error;
             const projected=firstReadable(indexMusic(result.xml));
             ensure(projected.parts.length===1);
             // A chord held in full is not a conversion loss.
             if(projected.lost.size){
               view.append('採用対象は最初に読める声部です。'+projected.summary+'。他声部と未対応記号は認識原文に残ります。');
               projection=projected.summary;
             }
             parsed=projected.music;
           }
         }catch(e){
           if(full){
             offer();
             stateLine.textContent='そのままでは採用できません。'+e.message+' 下書きで該当小節を確認できます。';
             repair.scrollIntoView({block:'nearest'});return;
           }
           throw e;
         }
         if(!full&&spec.targets.some(t=>t.kinds.some(k=>k==='音高'||k==='臨時記号'))){
           const online=away||!!row.remote;
           const verify=async()=>{
             if(!online)return [];
             await grant(true);
             const rows=await editionList(version),heads=rows.filter(r=>r.head&&!r.local);
             const head=heads[0];
             if(heads.length!==1||head.deleted||head.version!==spec.version||head.hash!==spec.hash)
               throw Error('原本の変更、削除または編集の競合があります。保存と同期を確認してください。');
             const localDraft=await io(db,(s,f,t)=>t.get(draftKey(version)));
             if(localDraft?.conflict||localDraft?.pending||localDraft?.deleted)
               throw Error('同期中または競合中の編集があります。保存と同期を確認してください。');
             if(head.id!==spec.revision&&head.id!==localDraft?.base){
               const latest=await jobBase((await fetchEdition(version,head)).score);
               if(latest!==spec.base&&latest!==await jobBase(x))
                 throw Error('別の端末で編集されました。最新の編集譜を取得してください。');
             }
             return rows;
           };
           const rows=await verify();
           const choices=await pitchChoices(x,row,parsed,async()=>{
             if(!online)return localHistory({id:spec.revision});
             const original=rows.find(r=>r.id===spec.revision);
             return original&&fetchEdition(version,original);
           });
           if(!active()||!view.isConnected)return;
           for(const choice of choices){
             const box=document.createElement('section');box.className='panel pitch-compare';
             if(choice.matched){
               box.textContent='第 '+(choice.index+1)+' 小節　'+choice.pitch+' ・ '+(choice.accepted?'採用済み':'現在の音高と一致しています。');
               preview.before(box);
               continue;
             }
             const title=document.createElement('strong');title.textContent=choice.label;
             box.append(title);
             if(choice.pending)box.append('　確認リストにある同じ候補です。ここで採用できます。');
             else if(choice.changed)box.append('　依頼後に譜面が変わっています。');
             const next=choice.apply(),i=choice.index;
             const pane=document.createElement('div');pane.className='compare';
             pane.innerHTML='<div>現在'+staff(x.bars[i],x.clefs[i],i,-1,true)+'</div><div>結の音高を反映した場合'+staff(next.bars[i],x.clefs[i],i,-1,true)+'</div>';
             box.append(pane);
             button(box,choice.identical?'同じ音なので採用済みにする':'この音だけ上書き',async()=>{
               const question=choice.identical?'音高はすでに一致しています。採用済みにしますか？':
                 '手入力を含め、この音の音高だけを上書きしますか？';
               if(!confirm(choice.label+'\n'+question))return;
               try{
                 const latest=await fetchRows();
                 if(!latest.some(r=>r.spec.id===spec.id&&r.attempt===attempt&&r.state==='done'&&r.spec.revision===spec.revision))
                   throw Error('依頼の状態が変わりました。依頼を更新してください。');
                 const now=await verify();
                 if(online&&now.find(r=>r.head).id!==rows.find(r=>r.head).id)
                   throw Error('比較中に編集版が変わりました。結果を開き直してください。');
                 await originals.current(x);
                 if(active()&&view.isConnected)adopt(choice.apply(),i,choice.event);
               }catch(e){stateLine.textContent=e.message;throw e}
             });
             preview.before(box);
           }
           if(choices.length){
             stateLine.textContent='現在の譜面と比べて、変更する音を選んでください。ほかの音や書き込みは残ります。';
             if(choices.every(c=>c.matched))stateLine.textContent='現在の音高は結の結果と一致しています。';
             if(choices.some(c=>c.matched||c.changed||c.pending)){
               view.scrollIntoView({block:'nearest'});
               return;
             }
           }
         }
         if(!full)await current();
         const next=await prepareReview(x,resume?{...row,spec:{...spec,base:resume.base}}:row,parsed,result);
         if(!active()||!view.isConnected)return;
         stateLine.textContent=result.xml.includes('<multiple-rest')?'長休符はまとめて表示し、再生は実際の小節数で進みます。':'採用するまで編集譜は変わりません。';
         const i=spec.targets[0]?.index||0;
         if(!resume)offer();
         else stateLine.textContent='部分採用済み ・ 同じ結果から残りの確定小節だけを追加できます。';
         if(!full&&spec.targets.some(t=>next.measures[t.index].review.changes[0]?.manualBefore))
           view.append('手修正した音は「採用」を押して音高の変更を確認した場合だけ変わります。');
         const candidate=full?next:parsed;
         const pane=document.createElement('div');pane.className='compare';
         pane.innerHTML='<div>現在'+staff(x.bars[i],x.clefs[i],i,-1,true,x.meters[i])+'</div><div>候補'+staff(candidate.bars[i],candidate.clefs[i],i,-1,true,candidate.meters[i])+'</div>';
         view.append(pane);
         if(!resume)view.append(full?'全 '+next.measures.length+' 小節で編集譜を置き換えます。手修正済みの音と枠は保持します。採用時に認識原文をこの端末に保存します。':'まだ音符は変更されません。確認リストから採否を決めてください。');
         if(full){
           const kept=next.measures.flatMap((m,j)=>x.measures.some(n=>n.id===m.id&&JSON.stringify(n)===JSON.stringify(m))?[j+1]:[]);
           if(kept.length)view.append(' 変更しない小節　'+kept.join('、'));
         }
         if(full&&!resume)view.append('下書きの修正を使う場合は、下書き内の採用ボタンを押してください。');
         if(full&&!projection){
           const coverage=structuredClone(display.coverage);
           includeEarlierReview(coverage,x,next,resume?retainedReason:null);
           const partial=confirmedOnly(x,next,coverage,null,resume?.pending);
           if(resume&&!partial)stateLine.textContent='追加できる確定小節はありません。未確認や手修正のある小節は個別に再依頼してください。';
           if(!coverage.global.length&&next.measures.length===x.measures.length&&x.measures.length>1){
             const label=document.createElement('label'),input=document.createElement('input'),summary=document.createElement('p');
             input.type='number';input.min='1';input.max=String(x.measures.length);input.value=String(index+1);
             label.append('小節番号（曲の先頭から） ',input);view.append(label,summary);
             button(view,'関連する小節を確認',()=>{
               const group=confirmedOnly(x,next,coverage,new Set([input.valueAsNumber-1]),resume?.pending);
               summary.replaceChildren();
               if(!group){summary.textContent='対応する小節・手修正・未確認・依存範囲を確認してください。全曲が一組の場合は一括採用を使用します。';return}
               summary.append('採用する小節　'+group.adopted.join('、')+'。残りは元の内容を維持します。');
               button(summary,'この範囲を採用',()=>accept(group.next,()=>true,undefined,'',group.held));
             });
             input.oninput=()=>summary.replaceChildren();
           }
           if(partial){
             const note=document.createElement('p');
             note.textContent='採用候補　第'+partial.adopted.join('、')+'小節　保留・手修正を維持　第'+partial.held.map(i=>i+1).join('、')+'小節';
             view.append(note);
             button(view,'確定した'+partial.adopted.length+'小節を採用',()=>accept(partial.next,()=>true,undefined,'',partial.held));
           }
         }
         if(!resume)button(view,full?'全小節を採用':'確認リストに追加',()=>accept(next));
       }catch(error){
         stateLine.textContent=view.querySelector('.pitch-compare')?'確認リストへの一括追加はできません。音高は個別に確認して上書きできます。':
           (preview.childElementCount?'閲覧のみ ・ 採用できません。':'結の指摘を表示します。')+error.message;
         if(!preview.childElementCount)details.open=true;
       }
       if(active()&&view.isConnected)view.scrollIntoView({block:'nearest'});
     });
   }
 }
 function showPending(){
   pending.replaceChildren();
   if(active()&&by('jobForm'))by('jobForm').hidden=!!state.pending;
   if(!state.pending)return;
   pending.textContent='端末に保存・送信待ち　'+range(state.pending)+'　';
   button(pending,'同じ依頼を再送',submit);
   button(pending,'送信待ちを解除',async()=>{
     if(!confirm('送信済みの場合は「依頼を更新」から別途取り消してください。送信待ちを解除しますか？'))return;
     delete state.pending;await saveValue(state);showPending();
   });
 }
 async function submit(){
   const p=state.pending;
   const base=await jobBase(x);
   if(base!==p.base){
     const targets=retarget(x,p.targets);
     const changed={...p,base,targets};
     delete changed.revision;
     if(!confirm('保存後に編集がありました。現在の編集版と以下の対象で送り直しますか？\n'+range(changed)+'\n'+targets.map(t=>targetName(t)+'　'+t.text).join('\n')))return;
     await grant();
     if(p.revision){
       const rows=await jobApi(remote,'list',{version:p.version},p.version);
       if(rows.some(r=>r.spec.id===p.id))throw Error('変更前の依頼は受付済みです。「送信待ちを解除」し、必要ならその依頼を取り消してください。');
     }
     state.pending=changed;await saveValue(state);showPending();return submit();
   }
   await grant();
   if(!p.revision){
     const {revision,m}=await originals.prepare(x,remote,{forJob:true});
     ensure(m.version===p.version&&await jobBase(revision.score)===p.base);
     p.revision=revision.id;await saveValue(state);
   }
   const spec=requestSpec(p);
   await grant();
   const row=await jobApi(remote,'submit',remote?spec:{id:spec.id,spec},spec.id);
   ensure(row.spec.id===spec.id);
   delete state.pending;
   if(spec.op==='batch'){state.targets=[];state.context=''}
   await saveValue(state);
   note(x,row);asked=x.id;
   if(!active())return;
   showPending();drafts();
   if(spec.op==='batch')by('context').value='';
   if(batch)by('jobForm').hidden=true;
   await refresh();
   msg.textContent=remote?'クラウド受付済み。閉じて構いません。':'PC で受け付けました。画面を閉じても処理を続けます。';
   onward();
 }
 // Asking for several songs in a row: the way on is right where the last one ended.
 function onward(){
   by('jobNext')?.remove();
   const box=document.createElement('div'),y=following();box.id='jobNext';box.className='job-next';
   box.innerHTML='<p>「'+esc(x.title)+'」を依頼しました</p><button type="button" data-do="jobs" class="prime">依頼の一覧に戻る</button>'+
     (y?'<button type="button" data-do="request:'+esc(y.id)+'">次の未依頼　'+esc(y.title)+'</button>':'');
   msg.before(box);
 }
 async function send(op){
   const full=op==='transcribe';
   if(full&&straighten&&!await straighten())return;
   if(!full&&x.bars.some(b=>b.some(n=>n.chord?.length)))throw Error('小節ごとの依頼は単旋律に対応しています。');
   const pages=full?by('requestPages').value.trim():'';
   if(!full&&!state.targets.length)throw Error('対象の小節を追加してください。');
   if(!full&&state.targets.some(t=>!t.text.trim()||!t.kinds.length))throw Error('すべての小節に種類と依頼文を入力してください。');
   state.context=by('context').value;
   const spec=requestSpec({id:uid('job'),song:x.id,version:version.version,hash:version.hash,revision:'pending',
     base:await jobBase(x),op,pages,targets:full?[]:retarget(x,state.targets),context:full?'':state.context});
   if(!confirm(range(spec)+'\n'+(remote?'クラウド経由で自宅 PC へ送信':'この PC だけで実行')+'\n'+
     (full?'選んだ原譜を渡します。':'編集譜と依頼文、画像相談は対象小節の原譜を使います。')+'\n依頼しますか？'))return;
   if(remote){
     if(!signedIn())throw Error('「設定」→「保存と同期」でログインしてください。');
     const d=await io(db,(s,f,t)=>t.get(draftKey(version)));
     if(!version.allowed||!version.accepted||!d?.grant){
       if(!confirm('この曲の受領原本・編集譜・書き込みのクラウド同期を許可し、自宅 PC に依頼しますか？ 貸譜など外部保管できない曲ではキャンセルしてください。'))return;
       await originals.enableJob(x);
     }
   }
   delete spec.revision;state.pending=spec;
   await saveValue(state);
   showPending();
   await submit();
 }
 action(by('addTarget'),async()=>{
   const kinds=Array.from(document.querySelectorAll('#topics input:checked'),i=>topics[+i.value]);
   const text=by('targetText').value.trim();
   if(!kinds.length||!text)throw Error('種類と依頼文を入力してください。');
   const targets=state.targets.filter(t=>t.measure!==x.measures[index].id);
   if(targets.length>=32)throw Error('一括依頼は 32 小節までです。');
   state.targets=[...targets,{index,measure:x.measures[index].id,kinds,text}];
   state.context=by('context').value;
   await saveValue(state);drafts();
 });
 action(by('sendBatch'),()=>send('batch'));
 action(by('sendScore'),()=>send('transcribe'));
 action(by('manualJob'),legacy);
 action(by('refreshJobs'),refresh);
 if(!remote&&!batch){
   const button=by('listenJobs');
   const update=()=>button.textContent=listening()?'遠隔受信を停止':'遠隔依頼を受信';
   action(button,async()=>{
     if(!listening()&&!signedIn())throw Error('「保存と同期」からログインしてください。');
     listen(!listening(),notice,db);update();
     msg.textContent=listening()?'定期的に受信します。PC のこのタブを開いておいてください。':'受信を止めました。';
   });
   update();
 }
 drafts();showPending();
 if(!remote&&!batch)by('receivingStatus').textContent=receivingStatus;
 if(!batch&&version&&(!remote||signedIn()))await refresh().catch(e=>msg.textContent=e.message);
 if(!active())return;
 const resume=()=>{
   if(active()&&!busy&&!list.querySelector('.job-result')&&(!remote||signedIn()))refresh().catch(e=>msg.textContent=e.message);
 };
 addEventListener('online',resume);
 const visible=()=>{if(!document.hidden)resume()};
 document.addEventListener('visibilitychange',visible);
 const stop=setInterval(()=>{
   if(!active()){clearInterval(stop);removeEventListener('online',resume);document.removeEventListener('visibilitychange',visible);return}
   if(!remote&&!batch){
     by('receivingStatus').textContent=receivingStatus;
     by('listenJobs').textContent=listening()?'遠隔受信を停止':'遠隔依頼を受信';
   }
   if(!busy&&!list.querySelector('.job-result')&&(list.dataset.running==='true'||!remote&&listening()))
     refresh().catch(e=>msg.textContent=e.message);
 },5000);
}
