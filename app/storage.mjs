import {isMusic} from './asset.mjs';
import {migrate,record,readRecord} from './document.mjs';

export function openLibrary() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('kanade-01',2);
    req.onupgradeneeded=()=>{
      for (const key of ['items','files','scores','state'])
        if (!req.result.objectStoreNames.contains(key)) req.result.createObjectStore(key);
    };
    req.onerror=req.onblocked=()=>reject(Error('他の奏を閉じて、もう一度開いてください。'));
    req.onsuccess=()=>{
      req.result.onversionchange=()=>req.result.close();
      resolve(req.result);
    };
  });
}

function transaction(db,keys,mode,action) {
  return new Promise((resolve,reject)=>{
    if (!db) return reject(Error('端末に保存できません。編集譜を書き出してください。'));
    const tx=db.transaction(keys,mode);
    let req;
    tx.oncomplete=()=>resolve(req?.result);
    tx.onabort=()=>reject(Error('保存できません。端末の空き容量をご確認ください。'));
    try { req=action(...keys.map(k=>tx.objectStore(k))); }
    catch (e) { tx.abort(); reject(e); }
  });
}

export const io=(db,action)=>transaction(db,['scores','files','state'],'readwrite',action);
const read=(db,key,action)=>transaction(db,[key],'readonly',action);

// Keep the original items untouched. Hash outside the IDB transaction, then
// commit the scores and the completion flag together, even for an empty shelf.
// A legacy item or record that cannot be read is skipped, never the whole
// shelf: the rest stays usable, and the original item is kept for a retry.
export async function loadLibrary(db,onSkip=()=>{}) {
  let skipped=0;
  if (!await read(db,'state',s=>s.get('migrated'))) {
    const legacy=await read(db,'items',s=>s.getAll()), records=[];
    const done=new Set(await read(db,'scores',s=>s.getAllKeys()));
    for (const old of legacy) {
      if (done.has(old?.id)) continue;
      try {
        const file=old.file ? await read(db,'files',s=>s.get(old.id)) : null;
        records.push(record(await migrate(old,file)));
      } catch { skipped++; }
    }
    await transaction(db,['scores','state'],'readwrite',(scores,state)=>{
      const check=state.get('migrated');
      check.onsuccess=()=>{
        if (check.result) return;
        for (const row of records) {
          const exists=scores.getKey(row.id);
          exists.onsuccess=()=>{ if (exists.result===undefined) scores.add(row,row.id); };
        }
        // Retry the skipped items on the next start instead of dropping them.
        if (!skipped) state.put(true,'migrated');
      };
    });
  }
  const items=[];
  for (const row of await read(db,'scores',s=>s.getAll())) {
    try { items.push(readRecord(row)); } catch { skipped++; }
  }
  if (skipped) onSkip(skipped);
  return items;
}

// Explicit grants are kept outside scores and portable copies.
export const transfers=db=>read(db,'state',s=>s.getAll(IDBKeyRange.bound(['original'],['original',[]])));
export const transferKey=m=>['original',m.song,m.version];
export const fileKey=m=>isMusic(m.kind)?['xml',m.song,m.version]:m.song;
