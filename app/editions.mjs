import {asset,isMusic,same} from './asset.mjs';
import {cloud,post,desktop,host,travelling,signedIn,retrieve,savePC as saveOriginal,acknowledge,localList} from './sync.mjs';
import {edition,verifyEdition,combineInk} from './edition.mjs';
import {digest,record,readRecord,schemaVersion,notationVersion} from './document.mjs';
import {io,transferKey,openLibrary} from './storage.mjs';

const json=async response=>(await response).json();
const packed=x=>JSON.stringify(x);
const sum=x=>digest(new Blob([packed(x)]));
const mismatch=()=>Error('編集版が一致しません。保存と同期をやり直してください。');
export const localHistory=options=>json(post('/vault/history',packed({...options,related:true})));
export const index=m=>json(cloud('editions/'+m.version));
export const shelf=()=>json(cloud('shelf'));
export async function fetchEdition(m,row,local=false,backup=false){
 const e=local?await localHistory({id:row.id,backup}):await json(cloud('edition/'+row.id));
 if(e.id!==row.id||await sum(e)!==row.checksum)throw mismatch();
 const source=row.source?asset(row.source):m;
 if(source.song!==m.song||source.version!==row.version)throw mismatch();
 return verifyEdition(source,e);
}
export const rescuePC=revision=>savePC(revision,{local:true,rescue:true});
async function savePC(revision,{local=false,automatic=false,permit,rescue=false}={}){
 if(!desktop())throw Error('PC 通常版で開いてください。');
 const send=recognized=>json(post(rescue?'/vault/rescue':'/vault/edition',packed({revision,local,automatic,recognized})));
 let r;
 try{r=await send()}
 catch(error){
   const ref=revision.score?.measures.find(m=>m.recognition)?.recognition;
   if(error.status!==424||!ref)throw error;
   // Only a PC without its original job or an archived copy needs this.
   // Local-only checkpoints must never contact the cloud.
   const db=await openLibrary();
   let blob;
   try{blob=await io(db,(s,f)=>f.get(['job-xml',revision.song,ref.hash]))}
   finally{db.close()}
   if(!blob&&!local&&ref.remote&&permit){
     await permit();
     const result=await json(cloud('jobresult/'+ref.id,packed({attempt:ref.attempt,readerVersion:2})));
     blob=new Blob([result.xml]);
   }
   if(!blob||await digest(blob)!==ref.hash)throw Error('認識原文が見つかりません。依頼元の PC またはバックアップを確認してください。');
   r=await send(await blob.text());
 }
 if(r.id!==revision.id||r.checksum!==await sum(revision))throw mismatch();
 return r;
}
async function confirmPC(row){
 const r=await json(cloud('confirm/'+row.id,row.checksum));
 if(r.id!==row.id||r.saved!==true)throw mismatch();
 row.saved=true;
}
// Accept the oldest generations first, including all competing branches.
// Acknowledgements are per immutable ID, never a moving high-water mark.
export async function mirror(m,permit=async()=>{}){
 await permit();
 const rows=await index(m),known=new Map((await localHistory({version:m.version})).map(r=>[r.id,r]));
 const checked=new Set([m.version]);
 for(const row of rows){
   if(!checked.has(row.version)){
     const other=asset(row.source);
     if(other.song!==m.song||other.version!==row.version)throw mismatch();
     await permit();
     const present=(await localList()).versions.some(item=>same(item,other));
     if(!present||!row.saved&&host()){
       await saveOriginal(other,await retrieve(other,present));
       await permit();
       if(host())await acknowledge({...other,pc:true,allowed:true,accepted:true});
     }
     checked.add(row.version);
   }
   if(known.get(row.id)?.checksum===row.checksum&&(row.saved||!host())){
     if(row.head)await fetchEdition(m,row,true);
     continue;
   }
   await permit();
   await savePC(await fetchEdition(m,row),{permit});
   if(!row.saved&&host()){await permit();await confirmPC(row)}
 }
 return rows;
}
// An XML-only branch can be adopted on the attached PDF. Never transplant
// page coordinates between different images, or strip an existing attachment.
// Restoring a pre-ensemble edition must also remove the previous
// optional field from the in-memory object retained by the reader.
export function applyEdition(target,score){
 if(!Object.hasOwn(score,'ensemble'))delete target.ensemble;
 if(!Object.hasOwn(score,'info'))delete target.info;
 if(!Object.hasOwn(score,'skips'))delete target.skips;
 return Object.assign(target,score);
}
export function boundScore(m,x,e){
 if(m.song!==e.song)throw mismatch();
 const c=readRecord(e.score);
 if(e.version===m.version){
   if(!x.file&&x.sourceId===c.sourceId)c.file=null;
   return c;
 }
 if(c.sourceId||isMusic(m.kind)||!x.file||x.sourceId!==m.version||x.sourceHash!==m.hash)throw mismatch();
 Object.assign(c,{file:x.file,sourceId:x.sourceId,sourceHash:x.sourceHash});
 return readRecord(record(c));
}
export const draftKey=m=>['draft',m.song,m.version];
const blank=()=>({dirty:false,grant:false,serial:0});
export function changed(d){
 return {...d,serial:d.serial+1,dirty:true,pc:null,conflict:!!(d.conflict||d.deleted)};
}
export function delivered(d,row){
 if(d.pending?.revision.id!==row.id)return d;
 // A resolution/merge has not yet replaced the visible score. An edit
 // made while waiting still descends from the old base, not that resolution.
 const base=d.pending.replacing?d.base:row.id;
 return {...d,rejected:false,backupFailed:!!d.backupFailed&&d.serial!==d.pending.serial,base,dirty:d.serial!==d.pending.serial,pending:null,
   deleted:row.deleted,saved:row.saved,conflict:false};
}
export function summary(d){
 if(travelling()&&!d.backupFailed&&!d.conflict&&!d.deleted)return d.pending||d.dirty&&d.grant?'この PC に保存・送信待ち':d.dirty||!d.base?'この PC に保存・限定':d.saved?'ホストに保存済み':'クラウド受付済み・ホスト未反映';
 if(d.backupFailed)return 'バックアップ失敗・端末に保持。「保存と同期」で PC 内に退避できます';
 if(d.conflict)return '競合・両版を保管';
 if(d.deleted)return '同期先で削除・端末に保持';
 if(d.pending||d.dirty&&d.grant)return '端末に保存・送信待ち';
 if(d.dirty)return d.pc?'PC 保存済み・限定':'端末に保存・限定';
 if(d.base)return d.saved?'PC 保存済み':'クラウド受付済み・PC 未反映';
 return d.pc?'PC 保存済み・限定':'この端末のみ';
}
export function journal(db,notice,refreshed=()=>{}){
 const timers=new Map(),writes=new Map(),observed=new Map(),failures=new Map();
 // Compare supported versions in the same model as readRecord. An old
 // v2 three-pass repeat will be written as v3 only on its next save.
 // Unknown versions remain distinct and cannot pass this guard.
 const contents=x=>packed({...x,schemaVersion:x.schemaVersion===notationVersion
   ?schemaVersion:x.schemaVersion,musicxml:undefined});
 const remember=x=>observed.set(x.id,contents(x));
 const stale=()=>Error('別タブの変更または端末への保存失敗があります。今の編集を持ち出してから開き直してください。');
 async function current(x){
   await writes.get(x.id);
   const value=await io(db(),s=>s.get(x.id));
   if(!value||contents(value)!==contents(x))throw stale();
 }
 function guard(store,id,expected,onError){
   if(expected===undefined)return;
   const before=store.get(id);
   before.onsuccess=()=>{
     if(!before.result||contents(before.result)!==expected){
       onError(stale());
       store.transaction.abort();
     }
   };
 }
 const state=async m=>(await io(db(),(s,f,t)=>t.get(draftKey(m))))||blank();
 // Compare the revision counters in the same transaction as the score write.
 // Never hold a transaction across a network request.
 function guardEnsemble(t,snapshot,fail){
   if(!snapshot)return;
   const req=t.get(snapshot.key);
   req.onsuccess=()=>{
     if((req.result?.revision??null)!==snapshot.revision){
       fail(Error('別の画面で端末版の合奏譜が変更されました。開き直してください'));
       t.transaction.abort();
     }
   };
 }
 async function update(m,fn,expected,snapshot){
   let result,error;
   await io(db(),(s,f,t)=>{
     guard(s,m.song,expected,e=>error=e);
     guardEnsemble(t,snapshot,e=>error=e);
     const request=t.get(draftKey(m));
     request.onsuccess=()=>{
       try{
         const d=request.result||blank();
         result={...fn(d,s),version:m.version};
         t.put(result,draftKey(m));
       }catch(e){error=e;t.transaction.abort()}
     };
   }).catch(e=>{throw error||e});
   refreshed(m,result);
   return result;
 }
 const exclusive=(m,fn)=>navigator.locks?navigator.locks.request('kanade-edit-'+m.song,fn):fn();
 async function permit(m){
   const current=await io(db(),(s,f,t)=>t.get(transferKey(m)));
   if(!current?.allowed||!current.accepted||current.hash!==m.hash||!(await state(m)).grant)
     throw Error('原本と編集の同期を許可してください。');
   if(!signedIn())throw Error('ログインして再試行してください。');
 }
 async function checkpoint(m,x,automatic=false){
   const d=await state(m);
   await current(x);
   const rows=await localHistory({version:m.version});
   // A PC-only snapshot remembers its actual sync ancestor. Never guess the
   // latest head when a different device has advanced the branch.
   const parents=d.base&&rows.some(r=>r.id===d.base&&!r.local)?[d.base]:[];
   let revision=edition(m,x,parents);
   const latest=rows.filter(r=>r.version===m.version&&r.local).at(-1);
   let reuse;
   for(const row of new Map([d.pc,latest].filter(Boolean).map(r=>[r.id,r])).values()){
     if(packed(row.parents)!==packed(parents))continue;
     // Deduplication is optional. A damaged old generation stays untouched.
     let prior;
     try{
       prior=await fetchEdition(m,row,true);
       if(packed(prior.score)!==packed(revision.score))continue;
       await fetchEdition(m,row,true,true);
     }
     catch{notice('以前の PC 保存を読み取れません。別の世代に保存します。');continue}
     revision=prior;reuse=row;break;
   }
   const row=reuse&&(automatic||!reuse.automatic)?reuse:await savePC(revision,{local:true,automatic});
   await update(m,now=>now.serial===d.serial?{...now,pc:row,backupFailed:false}:now);
   return revision;
 }
 function write(m,x,replacing=x,snapshot){
   const score=structuredClone(record(x));
   // Compare with the last successful write. One failed transaction must not
   // invalidate the next queued edit, nor allow a concurrent tab to be lost.
   const save=async()=>{
     const expected=observed.get(replacing.id);
     try{
       if(m)await update(m,(d,s)=>{s.put(score,x.id);return changed(d)},expected,snapshot);
       else{
         let error;
         await io(db(),(s,f,t)=>{
           guard(s,x.id,expected,e=>error=e);
           guardEnsemble(t,snapshot,e=>error=e);
           s.put(score,x.id);
         }).catch(e=>{throw error||e});
       }
       remember(score);
       failures.delete(x.id);
     }catch(e){
       failures.set(x.id,e);
       throw e;
     }
     if(m?.pc&&desktop()&&!timers.has(m.song)){
       // Throttle continuously edited songs as well as isolated strokes.
       timers.set(m.song,setTimeout(()=>{
         timers.delete(m.song);
         exclusive(m,async()=>{
           const d=await state(m);
           if(!d.pc&&d.dirty)await checkpoint(m,x,true);
         }).catch(async e=>{
           if(e.status===507){
             await update(m,d=>({...d,backupFailed:true})).catch(()=>{});
             notice('バックアップ失敗。編集は端末に保存。「保存と同期」で PC 内に退避できます。');
           }else notice('編集は端末に保存。'+e.message);
         });
       },60000));
     }
   };
   const task=(writes.get(x.id)||Promise.resolve()).then(save,save);
   writes.set(x.id,task);
   const done=()=>{if(writes.get(x.id)===task)writes.delete(x.id)};
   task.then(done,done);
   return task;
 }
 function guardSong(s,id){
   guard(s,id,observed.get(id),()=>{});
 }
 async function accept(m,x,e,d,saved,localCopy=null){
   if(e.deleted){
     await update(m,now=>({...now,deleted:true,conflict:now.dirty||!!now.pending}));
     return;
   }
   const score=readRecord(e.score);
   if(!x.file&&score.file){
     if(score.sourceId!==x.sourceId||score.sourceHash!==x.sourceHash)throw mismatch();
     score.file=null;
   }
   const prior=contents(x);
   await update(m,(now,s)=>{
     if(now.serial!==d.serial||now.pending||now.dirty||now.base!==d.base||prior!==contents(x))throw mismatch();
     s.put(record(score),m.song);
     return {...now,base:localCopy?(e.parents[0]??null):e.id,dirty:!!localCopy,serial:now.serial+1,saved,conflict:false,deleted:false,
       received:!localCopy,pc:localCopy};
   },prior);
   applyEdition(x,score);remember(x);
 }
 async function publish(m,pending){
   const {revision}=pending;
   await permit(m);
   if(desktop())await savePC(revision,{permit:()=>permit(m)});
   await permit(m);
   let row;
   try{row=await json(cloud('publish/'+m.version,packed(revision)))}
   catch(error){
     if(error.status===409)await update(m,d=>d.pending?.revision.id===revision.id?{...d,rejected:true}:d);
     throw error;
   }
   if(row.id!==revision.id||row.checksum!==await sum(revision))throw mismatch();
   if(host()&&!row.saved){await permit(m);await confirmPC(row)}
   return update(m,d=>delivered(d,row));
 }
 async function queue(m,revision,d,replacing=false){
   const next=await update(m,now=>{
     if(now.pending||now.serial!==d.serial||now.base!==d.base||!now.grant)throw mismatch();
     return {...now,pending:{revision,serial:now.serial,replacing}};
   });
   return publish(m,next.pending);
 }
 const rowsFor=m=>desktop()?mirror(m,()=>permit(m)):index(m);
 async function synchronize(m,x,{forJob=false}={}){
   await permit(m);
   let d=await state(m);
   await current(x);
   if(d.pending){
     d=await publish(m,d.pending);
     // If another tab edited the score during the retry, its contents are
     // already in IndexedDB. Never turn this tab's stale copy into a child.
     await current(x);
   }
   let rows=await rowsFor(m);
   // No base means an unversioned local score (including K02). Never
   // silently replace it with a pre-existing remote copy.
   if(d.dirty||(!d.base&&!d.conflict&&!d.deleted&&(!d.received||!rows.length))){
     const parent=rows.find(r=>r.id===d.base);
     if(d.base&&!parent)throw Error('同期先に基準版がありません。PC の世代別バックアップから再構築してください。');
     const parents=parent?.deleted?[]:d.base?[d.base]:[];
     d=await queue(m,edition(m,x,parents),d);
     rows=await rowsFor(m);
   }
   let heads=rows.filter(r=>r.head);
   const get=row=>fetchEdition(m,row);
   if(heads.length===2&&heads.every(r=>r.version===m.version&&!r.deleted&&r.parents.length===1&&r.parents[0]===heads[0].parents[0])){
     const parent=rows.find(r=>r.id===heads[0].parents[0]);
     const merged=parent&&combineInk(...await Promise.all([parent,...heads].map(get)));
     if(merged){
       d=await queue(m,edition(m,merged,heads.map(r=>r.id)),d,true);
       rows=await rowsFor(m);
       heads=rows.filter(r=>r.head);
     }
   }
   if(heads.length!==1){
     await update(m,now=>({...now,conflict:true}));
     throw Error('競合しています。両版を保管しました。履歴で採用する版を選んでください。');
   }
   const row=heads[0];
   if(row.version!==m.version)throw Error('この曲の別の原本に編集があります。原譜を取得して両版を確認してください。');
   const e=await get(row);
   const differs=!e.deleted&&packed(e.score)!==packed(edition(m,x).score);
   // A submit dialog is still bound to the visible score and its selection.
   if(forJob&&differs)throw Error('同期先に別の編集があります。「保存と同期」で取得して依頼対象を確認してください。');
   if(e.deleted||e.id!==d.base||differs)await accept(m,x,e,d,row.saved);
   else await update(m,now=>now.base===row.id?{...now,saved:row.saved,conflict:false}:now);
   if(e.deleted)throw Error('同期先で削除されました。端末の内容は保持しています。');
   return e;
 }
 async function resolve(m,x,chosen,heads){
   const d=await state(m);
   await current(x);
   if(d.pending||d.dirty)throw Error('端末の未送信分を先に同期してください。');
   if(heads.some(r=>r.version!==m.version&&!isMusic(r.source?.kind)))
     throw Error('この曲の原譜を先に取得し、原譜側で競合を解決してください。');
   const revision=edition(m,chosen?.score?boundScore(m,x,chosen):null,heads.map(r=>r.id),!chosen?.score);
   const next=await queue(m,revision,d,true);
   await accept(m,x,revision,next,next.saved);
   const actual=await index(m);
   if(actual.filter(r=>r.head).length>1)await update(m,now=>({...now,conflict:true}));
 }
 async function receive(m,x,local,fresh){
   if(fresh)await update(m,d=>({...d,received:true}));
   const rows=local?await localHistory({version:m.version}):desktop()?await mirror(m):await index(m);
   const d=await state(m);
   if(!rows.length||d.dirty||d.pending||!fresh&&!d.base&&!d.received)return;
   const heads=rows.filter(r=>r.head);
   const last=rows.at(-1);
   if(local&&last.local&&last.version===m.version&&(fresh||!d.base)&&heads.length<2){
     const e=await fetchEdition(m,last,true);
     if(e.score)await accept(m,x,e,d,true,last);
   }else if(heads.length===1){
     const row=heads[0];
     if(row.version!==m.version){
       if(!isMusic(m.kind)&&isMusic(row.source?.kind)&&!row.deleted){
         const e=await fetchEdition(m,row,local);
         const c=boundScore(m,x,e);
         await accept(m,x,{...e,score:record(c)},d,local||row.saved);
         await update(m,now=>({...now,dirty:true}));
       }else if(isMusic(m.kind))notice('この曲の編集を開くには原譜も取得してください。');
       return;
     }
     if(local&&!fresh&&d.base!==row.id)return;
     await accept(m,x,await fetchEdition(m,row,local),d,local||row.saved);
   }else if(heads.length>1)await update(m,now=>({...now,conflict:true}));
 }
 async function rebuild(m,upload){
   if(!host())throw Error('同期先の再構築は、ホストの PC で行ってください。');
   const cloudRows=await mirror(m,()=>permit(m));
   const ids=new Set(cloudRows.map(r=>r.id)),sent=new Set([m.version]);
   const rows=await localHistory({version:m.version});
   for(const row of rows){
     if(row.local||ids.has(row.id))continue;
     await permit(m);
     const revision=await fetchEdition(m,row,true,true);
     await permit(m);
     if(!sent.has(row.version)){
       await upload(row.source);sent.add(row.version);
     }
     const reply=await json(cloud('publish/'+row.version,packed(revision)));
     if(reply.checksum!==row.checksum)throw mismatch();
     await permit(m);await confirmPC(row);
   }
   return mirror(m,()=>permit(m));
 }
 async function beforeUpgrade(){
   await Promise.all(writes.values());
   if(writes.size||failures.size)throw Error('端末への編集の保存を確認してから更新してください。');
 }
 return {beforeUpgrade,guardSong,state,update,write,receive,exclusive,checkpoint,synchronize,resolve,permit,rebuild,remember,current,failures};
}
