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

export const io=(db,action)=>transaction(db,['scores','files'],'readwrite',action);
const read=(db,key,action)=>transaction(db,[key],'readonly',action);

// Keep the original items untouched. Hash outside the IDB transaction, then
// commit all scores and the completion flag together, even for an empty shelf.
export async function loadLibrary(db) {
  if (!await read(db,'state',s=>s.get('migrated'))) {
    const legacy=await read(db,'items',s=>s.getAll()), records=[];
    for (const old of legacy) {
      const file=old.file ? await read(db,'files',s=>s.get(old.id)) : null;
      records.push(record(await migrate(old,file)));
    }
    await transaction(db,['scores','state'],'readwrite',(scores,state)=>{
      const check=state.get('migrated');
      check.onsuccess=()=>{
        if (check.result) return;
        for (const row of records) scores.add(row,row.id);
        state.put(true,'migrated');
      };
    });
  }
  return (await read(db,'scores',s=>s.getAll())).map(readRecord);
}
