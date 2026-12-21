import {io} from './storage.mjs';
import {digest} from './document.mjs';
import {desktop,post} from './sync.mjs';
import {validEntry} from './journal.mjs';

const key=e=>['journal',e.song,e.id];
const file=e=>['take',e.song,e.id];
const pending=e=>['journal-pending',e.song,e.id];
export const pendingCount=(db,song)=>io(db,(s,f,t)=>t.count(
 IDBKeyRange.bound(['journal-pending',song],['journal-pending',song,[]])));
const range=song=>IDBKeyRange.bound(['journal',song],['journal',song,[]]);
export async function journal(db,song){
 const rows=await io(db,(s,f,t)=>t.getAll(range(song)));
 if(!rows.every(e=>validEntry(e)&&e.song===song))throw Error('練習履歴に読み取れない記録があります。');
 return rows.sort((a,b)=>b.date-a.date);
}
async function verify(e,blob){
 if(!validEntry(e)||!!e.audio!==!!blob||blob&&await digest(blob)!==e.audio.hash)
   throw Error('練習記録または録音を照合できません。');
}
export async function getTake(db,e){
 const blob=await io(db,(s,f)=>f.get(file(e)));
 await verify(e,blob);
 return blob;
}
export async function append(db,e,blob,fromPC=false){
 await verify(e,blob);
 await io(db,(s,f,t)=>{
   const check=s.getKey(e.song);
   check.onsuccess=()=>{
     if(!check.result)return t.transaction.abort();
     if(blob)f.add(blob,file(e));
     t.add(e,key(e));
     if(!fromPC&&desktop())t.put(true,pending(e));
   };
 });
}
export async function archive(db,e,blob){
 if(!desktop())throw Error('PC 版で開いてください。');
 const json=new TextEncoder().encode(JSON.stringify(e));
 const length=new DataView(new ArrayBuffer(4));length.setUint32(0,json.length);
 const res=await post('/vault/practice',new Blob([length,json,blob||'']));
 if(await res.text()!==e.id)throw Error('PC 保存の確認に失敗しました。');
 await io(db,(s,f,t)=>t.delete(pending(e)));
 document.dispatchEvent(new Event('journal-archived'));
}

// Explicit retries only copy missing records. Never choose a winner by date.
export async function reconcile(db,song){
 if(!desktop())throw Error('PC 版で開いてください。');
 const local=await journal(db,song),known=new Map(local.map(e=>[e.id,e]));
 const rows=await (await post('/vault/practice-list',JSON.stringify({song}))).json();
 for(const e of rows){
   if(!validEntry(e)||e.song!==song)throw Error('PC の記録を確認してください。');
   const prior=known.get(e.id);
   if(prior){
     if(JSON.stringify(prior)!==JSON.stringify(e))throw Error('同じ ID の異なる練習記録があります。');
     known.delete(e.id);
     await io(db,(s,f,t)=>t.delete(pending(e)));
     if(!e.audio)continue;
     const localBlob=await io(db,(s,f)=>f.get(file(e)));
     if(localBlob){await verify(e,localBlob);continue}
   }
   let blob;
   if(e.audio){
     const res=await post('/vault/take',JSON.stringify({song,id:e.id}));
     blob=new Blob([await res.arrayBuffer()],{type:'audio/wav'});
   }
   if(prior){
     await verify(e,blob);
     await io(db,(s,f,t)=>{
       const check=t.getKey(key(e));
       check.onsuccess=()=>{if(check.result)f.add(blob,file(e))};
     });
   }else await append(db,e,blob,true);
 }
 for(const e of known.values())await archive(db,e,e.audio?await getTake(db,e):null);
}
