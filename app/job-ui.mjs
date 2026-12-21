import {isMusic} from './asset.mjs';
import {desktop,signedIn} from './sync.mjs';
import {io,transferKey} from './storage.mjs';
import {draftKey,index as editionList} from './editions.mjs';
import {esc,parse} from './score.mjs';
import {uid} from './document.mjs';
import {download} from './transfer.mjs';
import {staff} from './staff.mjs';
import {firstReadable,indexMusic} from './exchange.mjs';
import {topics,jobName,jobBase,ensure,requestSpec,resultData} from './jobs.mjs';
import {jobApi,listen,listening} from './job-client.mjs';
import {prepareReview,openReview} from './rehearsal.mjs';

const by=id=>document.getElementById(id);
const statuses=new Map(),watchers=new Map();
export const jobLabel=x=>statuses.get(x.id)||'結へ';
const description=row=>{
 const progress=row.total?' ・ '+row.count+' / '+row.total+(row.spec.op==='batch'?' 小節':' ページ'):'';
 return [jobName[row.state]+progress,row.stage,row.span,row.reason].filter(Boolean).join('　');
};
const range=spec=>spec.op==='transcribe'?'打ち込み ・ '+(spec.pages?spec.pages+' ページ':'全ページ'):
 '校訂 ・ 第 '+spec.targets.map(t=>t.index+1).join('、')+' 小節';

export async function jobDialog({x,index,originals,dialog,db,notice,legacy,adopt}){
 const remote=!desktop();
 const key=['jobs',x.id,x.sourceId||'xml'];
 const saveValue=v=>io(db,(s,f,t)=>t.put(v,key));
 const state=await io(db,(s,f,t)=>t.get(key))||{targets:[],context:''};
 const version=originals.list(x).find(m=>x.sourceId?m.version===x.sourceId:isMusic(m.kind));
 const grant=async()=>{
   if(!remote)return;
   const original=await io(db,(s,f,t)=>t.get(transferKey(version)));
   const draft=await io(db,(s,f,t)=>t.get(draftKey(version)));
   if(!original?.allowed||!draft?.grant||!signedIn())throw Error('「保存と同期」でログインし、原本と編集の同期を許可してください。');
 };
 dialog('結に依頼','<strong>'+esc(x.title)+'</strong> ・ '+esc(x.part)+
   '<p class="hint">'+(remote?'送信先はクラウド経由で自宅 PC の結です。同期済みの原本と編集版、対象と指示を使います。画像の切り抜きは送りません。':
   'この PC の保管庫から直接、結へ渡します。遠隔依頼の受信は下から別に開始できます。')+'</p>'+
   '<div class="row"><button id="refreshJobs">依頼を更新</button><button data-do="sync">保存と同期</button>'+
   (!remote?'<button id="listenJobs"></button>':'')+'</div>'+
   (!remote?'<p class="hint">受信中はログインしたこのタブでスマホからの依頼を取得し、対象の原本と編集版を PC に保存して結を実行します。結果の XML・位置・指摘を返します。</p>':'')+
   '<p role="status" id="jobMessage"></p><div id="pendingJobs"></div><div id="jobList"></div>'+
   (version?'<section id="jobForm">'+(x.file?'<h3>原譜から打ち込み</h3><div class="row"><input id="requestPages" aria-label="対象ページ" placeholder="全ページ または 2-4"><button id="sendScore">打ち込みを依頼</button></div>':'')+
   '<h3>第 '+(index+1)+' 小節の校訂</h3><div class="row" id="topics">'+topics.map((t,i)=>'<label><input type="checkbox" value="'+i+'" '+(!i?'checked':'')+'>'+t+'</label>').join('')+'</div>'+
   '<p class="hint">定型の音高修正は「1音目はファ♯」。その他の相談は確定した枠と画像対応モデルが必要です。音高以外は指摘として返ります。</p>'+
   '<div class="row"><input id="targetText" maxlength="240" aria-label="依頼文" placeholder="1音目はファ♯"><button id="addTarget">下書きに追加</button></div>'+
   '<div id="drafts"></div><label class="field">全体への一言<input id="context" maxlength="240" value="'+esc(state.context)+'"></label><button class="prime" id="sendBatch">まとめて依頼</button></section>':
   '<p>この譜面には登録済みの原本がありません。PDF・画像または MusicXML を取り込んでください。</p>')+
   '<p><button id="manualJob">手元の XML・依頼文のコピー</button></p>');
 const msg=by('jobMessage'),list=by('jobList'),pending=by('pendingJobs');
 const active=()=>msg.isConnected&&by('modal').open;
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
 const button=(parent,text,fn)=>{
   const el=document.createElement('button');el.textContent=text;parent.append(el);action(el,fn);
 };
 function drafts(){
   if(!by('drafts')||!active())return;
   const target=by('drafts');target.replaceChildren();
   state.targets.forEach((item,i)=>button(target,'第 '+(item.index+1)+' 小節 ・ '+item.kinds.join('、')+'　'+item.text+'　×',async()=>{
     state.targets.splice(i,1);await saveValue(state);drafts();
   }));
 }
 // Only follow requests that this tab has already opened. Recheck the grant
 // before polling. Never fetch the result or import it in the background.
 function watch(rows){
   const key=version.version;
   clearTimeout(watchers.get(key));watchers.delete(key);
   if(rows[0])statuses.set(x.id,'結 ・ '+jobName[rows[0].state]);
   const pending=rows.filter(r=>['running','waiting'].includes(r.state));
   if(!pending.length)return;
   const timer=setTimeout(async()=>{
     try{
       await grant();
       const latest=await jobApi(remote,'list',{version:key},key);
       if(watchers.get(key)!==timer)return;
       const done=latest.filter(r=>pending.some(p=>r.spec.id===p.spec.id&&p.attempt===r.attempt)&&['done','failed'].includes(r.state));
       if(done.length)notice('結 ・ '+x.title+'　'+jobName[done[0].state]);
       watch(latest);
     }catch{if(watchers.get(key)===timer)watchers.delete(key)}
   },15000);
   watchers.set(key,timer);
 }
 async function refresh(){
   if(!version)return;
   await grant();
   const rows=await jobApi(remote,'list',{version:version.version},version.version);
   watch(rows);
   if(!active())return;
   list.replaceChildren();
   msg.textContent=rows.length?'最新の状態です':'この版への依頼はありません。';
   for(const row of rows){
     const {spec,attempt}=row;
     const body={id:spec.id,attempt,remote:!!row.remote};
     const section=document.createElement('section');section.className='panel';list.append(section);
     const line=document.createElement('p');
     line.textContent=range(spec)+'　'+description(row);section.append(line);
     const run=async op=>{
       await grant();
       await jobApi(remote,op,body,spec.id);
       await refresh();
     };
     if(!remote&&row.remote){
       section.append('遠隔依頼 ・ 取消や再試行はスマホから');
       if(row.state!=='done')continue;
     }
     const current=async()=>{
       if(!remote&&!row.remote)return;
       if(!remote){
         const original=await io(db,(s,f,t)=>t.get(transferKey(version)));
         if(!original?.allowed||!signedIn())throw Error('「保存と同期」でログインし、同期を許可してください。');
         const tasks=await jobApi(true,'list',{},version.version);
         ensure(tasks.some(r=>r.spec.id===spec.id&&r.attempt===attempt&&r.state==='done'));
       }else await grant();
       const heads=(await editionList(version)).filter(e=>e.head);
       ensure(heads.length===1&&heads[0].id===spec.revision&&!heads[0].deleted);
     };
     if(['waiting','running'].includes(row.state))button(section,'取り消す',()=>run('cancel'));
     if(row.state==='failed')button(section,'再試行',()=>run('retry'));
     if(row.state==='done')button(section,row.remote?'クラウドの状態と結果を確認':'結果を確認',async()=>{
       await grant();
       const result=resultData(await jobApi(remote,'result',body,spec.id));
       if(!active())return;
       const report=document.createElement('p');report.style.whiteSpace='pre-wrap';
       report.textContent=result.report.join('\n')+(result.skipped.length?'\n除外ページ '+result.skipped.join('、'):'');
       section.append(report);
       button(section,'結果の XML を保存',()=>download(new Blob([result.xml]),x.title+'-yui.musicxml'));
       await current();
       if(result.xml.length>4194304)throw Error('奏の編集可能サイズを超えています。XML を保存してください。');
       let parsed;
       try{parsed=parse(result.xml)}
       catch(error){
         if(spec.op!=='transcribe')throw error;
         const projected=firstReadable(indexMusic(result.xml));
         ensure(projected.parts.length===1);
         section.append('最初に読める単旋律を表示します。'+projected.summary+'。他声部と未対応記号は結果の XML を保存して確認してください。');
         parsed=projected.music;
       }
       const next=await prepareReview(x,row,parsed,result);
       if(!active())return;
       const i=spec.targets[0]?.index||0;
       const pane=document.createElement('div');pane.className='compare';
       pane.innerHTML='<div>現在'+staff(x.bars[i],x.clefs[i],i,-1,true)+'</div><div>候補'+staff(parsed.bars[i],parsed.clefs[i],i,-1,true)+'</div>';
       section.append(pane);
       const full=spec.op==='transcribe';
       section.append(full?'全 '+next.measures.length+' 小節で編集譜を置き換えます。原文の細かな記号が省略されることがあります。':'まだ音符は変更されません。確認リストから採否を決めてください。');
       button(section,full?'全小節を採用':'確認リストに追加',async()=>{
         await current();
         ensure(await jobBase(x)===spec.base&&active());
         adopt(next,Math.max(0,next.measures.findIndex(openReview)));
       });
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
   ensure(await jobBase(x)===p.base);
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
   statuses.set(x.id,'結 ・ '+jobName[row.state]);
   if(!active())return;
   showPending();drafts();
   if(spec.op==='batch')by('context').value='';
   await refresh();
   msg.textContent=remote?'クラウド受付済み。閉じて構いません。':'PC で受け付けました。画面を閉じても処理を続けます。';
 }
 async function send(op){
   const full=op==='transcribe';
   if(!full&&x.bars.some(b=>b.some(n=>n.chord?.length)))throw Error('小節ごとの依頼は単旋律に対応しています。');
   const pages=full?by('requestPages').value.trim():'';
   if(!full&&!state.targets.length)throw Error('対象の小節を追加してください。');
   state.context=by('context').value;
   const spec=requestSpec({id:uid('job'),song:x.id,version:version.version,hash:version.hash,revision:'pending',
     base:await jobBase(x),op,pages,targets:full?[]:state.targets,context:full?'':state.context});
   if(!confirm(range(spec)+'\n'+(remote?'クラウド経由で自宅 PC へ送信':'この PC だけで実行')+'\n'+
     (full?'選んだ原譜を渡します。':'編集譜と依頼文、画像相談は対象小節の原譜を使います。')+'\n依頼しますか？'))return;
   delete spec.revision;state.pending=spec;
   await saveValue(state);
   showPending();
   await submit();
 }
 action(by('addTarget'),async()=>{
   const kinds=Array.from(document.querySelectorAll('#topics input:checked'),i=>topics[+i.value]);
   const text=by('targetText').value.trim();
   if(!kinds.length||!text)throw Error('種類と依頼文を入力してください。');
   const targets=state.targets.filter(t=>t.index!==index);
   if(targets.length>=32)throw Error('一括依頼は 32 小節までです。');
   state.targets=[...targets,{index,measure:x.measures[index].id,kinds,text}];
   state.context=by('context').value;
   await saveValue(state);drafts();
 });
 action(by('sendBatch'),()=>send('batch'));
 action(by('sendScore'),()=>send('transcribe'));
 action(by('manualJob'),legacy);
 action(by('refreshJobs'),refresh);
 if(!remote){
   const button=by('listenJobs');
   const update=()=>button.textContent=listening()?'遠隔受信を停止':'遠隔依頼を受信';
   action(button,async()=>{
     if(!listening()&&!signedIn())throw Error('「保存と同期」からログインしてください。');
     listen(!listening(),notice,db);update();
     msg.textContent=listening()?'15 秒ごとに受信します。PC のこのタブを開いておいてください。':'受信を止めました。';
   });
   update();
 }
 drafts();showPending();
 if(version&&(!remote||signedIn()))await refresh().catch(e=>msg.textContent=e.message);
 if(!active())return;
 const stop=setInterval(()=>{
   if(!active()){clearInterval(stop);return}
   if(!busy&&!list.querySelector('.compare')&&list.textContent.match(/処理中|待ち/))
     refresh().catch(e=>msg.textContent=e.message);
 },5000);
}
