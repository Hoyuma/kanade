import {cloud,post,desktop,signedIn} from './sync.mjs';
import {edition,verifyEdition,combineInk} from './edition.mjs';
import {digest,record,readRecord} from './document.mjs';
import {io,transferKey} from './storage.mjs';

const json=async response=>(await response).json();
const packed=x=>JSON.stringify(x);
const sum=x=>digest(new Blob([packed(x)]));
const mismatch=()=>Error('編集版が一致しません。保存と同期をやり直してください。');
export const localHistory=options=>json(post('/vault/history',packed(options)));
export const index=m=>json(cloud('editions/'+m.version));
export const shelf=()=>json(cloud('shelf'));
export async function fetchEdition(m,row,local=false,backup=false){
 const e=local?await localHistory({id:row.id,backup}):await json(cloud('edition/'+row.id));
 if(e.id!==row.id||await sum(e)!==row.checksum)throw mismatch();
 return verifyEdition(m,e);
}
async function savePC(revision,local=false){
 if(!desktop())throw Error('PC 通常版で開いてください。');
 const r=await json(post('/vault/edition',packed({revision,local})));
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
 for(const row of rows){
   if(known.get(row.id)?.checksum===row.checksum&&row.saved){
     if(row.head)await fetchEdition(m,row,true);
     continue;
   }
   await permit();
   await savePC(await fetchEdition(m,row));
   if(!row.saved){await permit();await confirmPC(row)}
 }
 return rows;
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
 return {...d,base,dirty:d.serial!==d.pending.serial,pending:null,
   deleted:row.deleted,saved:row.saved,conflict:false};
}
export function summary(d){
 if(d.conflict)return '競合・両版を保管';
 if(d.deleted)return '同期先で削除・端末に保持';
 if(d.pending||d.dirty&&d.grant)return '端末に保存・送信待ち';
 if(d.dirty)return d.pc?'PC 保存済み・限定':'端末に保存・限定';
 if(d.base)return d.saved?'PC 保存済み':'クラウド受付済み・PC 未反映';
 return d.pc?'PC 保存済み・限定':'この端末のみ';
}
export function journal(db,notice,refreshed=()=>{}){
 const timers=new Map(),observed=new Map(),failures=new Map();
 const contents=x=>packed({...x,musicxml:undefined});
 const remember=x=>observed.set(x.id,contents(x));
 const stale=()=>Error('別タブの変更または端末への保存失敗があります。今の編集を持ち出してから開き直してください。');
 async function current(x){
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
 async function update(m,fn,expected){
   let result,error;
   await io(db(),(s,f,t)=>{
     guard(s,m.song,expected,e=>error=e);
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
 async function checkpoint(m,x){
   const d=await state(m);
   await current(x);
   if(d.pc)return fetchEdition(m,d.pc,true);
   const revision=edition(m,x);
   const row=await savePC(revision,true);
   await update(m,now=>now.serial===d.serial?{...now,pc:row}:now);
   return revision;
 }
 async function write(m,x,replacing=x){
   const score=structuredClone(record(x));
   const expected=observed.get(replacing.id);
   if(m)remember(x);
   if(!m)return io(db(),s=>s.put(score,x.id));
   try{
     await update(m,(d,s)=>{s.put(score,x.id);return changed(d)},expected);
     failures.delete(x.id);
   }catch(e){
     if(observed.get(x.id)===contents(score))observed.set(x.id,expected);
     failures.set(x.id,e);
     throw e;
   }
   if(desktop()&&m.pc){
     clearTimeout(timers.get(m.song));
     timers.set(m.song,setTimeout(()=>exclusive(m,async()=>{
       const d=await state(m);
       if(!d.pc&&d.dirty)await checkpoint(m,x);
     }).catch(()=>notice('編集は端末に保存。PC への保存を再試行してください。')),600));
   }
 }
 async function accept(m,x,e,d,saved,localCopy=null){
   if(e.deleted){
     await update(m,now=>({...now,deleted:true,conflict:now.dirty||!!now.pending}));
     return;
   }
   const score=readRecord(e.score);
   if(!x.file&&score.file)throw Error('先に原本を取得してください。');
   const prior=contents(x);
   await update(m,(now,s)=>{
     if(now.serial!==d.serial||now.pending||now.dirty||now.base!==d.base||prior!==contents(x))throw mismatch();
     s.put(record(score),m.song);
     return {...now,base:localCopy?null:e.id,serial:now.serial+1,saved,conflict:false,deleted:false,
       received:!localCopy,pc:localCopy};
   },prior);
   Object.assign(x,score);remember(x);
 }
 async function publish(m,pending){
   const {revision}=pending;
   await permit(m);
   if(desktop())await savePC(revision);
   await permit(m);
   const row=await json(cloud('publish/'+m.version,packed(revision)));
   if(row.id!==revision.id||row.checksum!==await sum(revision))throw mismatch();
   if(desktop()&&!row.saved){await permit(m);await confirmPC(row)}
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
   if(heads.length===2&&heads.every(r=>!r.deleted&&r.parents.length===1&&r.parents[0]===heads[0].parents[0])){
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
   const row=heads[0],e=await get(row);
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
   const revision=edition(m,chosen?.score?readRecord(chosen.score):null,heads.map(r=>r.id),!chosen?.score);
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
   if(!heads.length&&local&&(fresh||!d.base)){
     const last=rows.at(-1),e=await fetchEdition(m,last,true);
     if(e.score)await accept(m,x,e,d,true,last);
   }else if(heads.length===1){
     const row=heads[0];
     if(local&&!fresh&&d.base!==row.id)return;
     await accept(m,x,await fetchEdition(m,row,local),d,local||row.saved);
   }else if(heads.length>1)await update(m,now=>({...now,conflict:true}));
 }
 async function rebuild(m){
   const cloudRows=await mirror(m,()=>permit(m));
   const ids=new Set(cloudRows.map(r=>r.id));
   const rows=await localHistory({version:m.version});
   for(const row of rows){
     if(row.local||ids.has(row.id))continue;
     await permit(m);
     const revision=await fetchEdition(m,row,true,true);
     await permit(m);
     const reply=await json(cloud('publish/'+m.version,packed(revision)));
     if(reply.checksum!==row.checksum)throw mismatch();
     await permit(m);await confirmPC(row);
   }
   return mirror(m,()=>permit(m));
 }
 return {state,update,write,receive,exclusive,checkpoint,synchronize,resolve,permit,rebuild,remember,current,failures};
}
