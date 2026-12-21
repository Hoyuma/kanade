import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {mkdir,open,readFile,mkdtemp,rename,access,stat,rm,rmdir} from 'node:fs/promises';
import {verifyEdition,describe,editId,editionLimit} from '../app/edition.mjs';
import {readRecord} from '../app/document.mjs';
import {annotatedSvg} from '../app/transfer.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const asRow=row=>({...JSON.parse(row.metadata),head:!!row.head,local:!!row.local});
let lastOrder=0;
export const sourceId=m=>'source-'+hash(JSON.stringify([m.song,m.version]));
function generation(id,local,files,order){
 const sums=Object.fromEntries(Object.keys(files).sort().map(name=>[name,hash(files[name])]));
 const info={schema:1,id,local,order,files:sums};
 return JSON.stringify({...info,checksum:hash(JSON.stringify(info))});
}
export function backupInfo(data,id){
 const {checksum,...info}=JSON.parse(data);
 if(info.schema!==1||info.id!==id||!Number.isSafeInteger(info.order)||info.order<0||
    (editId(id)?typeof info.local!=='boolean':info.local!==null)||
    checksum!==hash(JSON.stringify(info)))throw Error('バックアップの世代情報が一致しません。');
 return info;
}
async function durable(path,bytes){
 const f=await open(path,'wx',0o600);
 try{await f.writeFile(bytes);await f.sync()}finally{await f.close()}
}
async function commit(parent,name,files,local){
 await mkdir(parent,{recursive:true,mode:0o700});
 const folder=join(parent,name);
 const check=async dir=>{
   if(local!==undefined){
     const data=await readFile(join(dir,'generation.json'),'utf8');
     const {order}=backupInfo(data,name);
     if(data!==generation(name,local,files,order))throw Error('バックアップの保存内容が一致しません。');
   }
   for(const [path,bytes] of Object.entries(files)){
     if(hash(await readFile(join(dir,path)))!==hash(bytes))throw Error('保管庫の編集版が一致しません。');
   }
 };
 try{await access(folder)}catch(e){
   if(e.code!=='ENOENT')throw e;
   const temp=await mkdtemp(join(parent,'.incoming-'));
   try{
     for(const [path,bytes] of Object.entries(files))await durable(join(temp,path),bytes);
     if(local!==undefined){
       lastOrder=Math.max(lastOrder+1,Date.now());
       await durable(join(temp,'generation.json'),generation(name,local,files,lastOrder));
     }
     await check(temp);
     try{await rename(temp,folder)}catch(err){if(!['EEXIST','ENOTEMPTY','EPERM'].includes(err.code))throw err}
   }finally{await rm(temp,{recursive:true,force:true}).catch(()=>{})}
 }
 await check(folder);
}

// Files are immutable. SQLite publishes a generation only after both copies
// have been flushed and read back. A replay can complete an interrupted save.
export function history(root,store,backup=process.env.KANADE_BACKUP||join(root,'Backup')){
 let db;
 const verified=new Map();
 const library=join(root,'Editions');
 async function connect(){
   if(db)return db;
   await mkdir(library,{recursive:true,mode:0o700});
   if(db)return db;
   const opened=new DatabaseSync(join(library,'index.sqlite'));
   opened.exec(`PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS generations(
     id TEXT PRIMARY KEY, version TEXT NOT NULL, checksum TEXT NOT NULL,
     metadata TEXT NOT NULL, head INTEGER NOT NULL, local INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS by_version ON generations(version,head);`);
   db=opened;
   return db;
 }
 async function assetFor(e){
   const m=(await store.list()).versions.find(x=>x.version===e.version&&x.song===e.song);
   if(!m)throw Error('PC に原本がありません。');
   return m;
 }
 async function get(id,fromBackup=false){
   if(!editId(id))throw Error('版 ID を確認してください。');
   const row=(await connect()).prepare('SELECT * FROM generations WHERE id=?').get(id);
   if(!row)throw Error('版がありません。');
   const dir=join(fromBackup?backup:library,id);
   const bytes=await readFile(join(dir,'edition.json'));
   if(hash(bytes)!==row.checksum)throw Error('履歴が一致しません。');
   const e=JSON.parse(bytes);
   if(e.id!==id)throw Error();
   const m=await assetFor(e);
   verifyEdition(m,e);
   if(e.score&&hash(await readFile(join(dir,'edited.musicxml')))!==hash(e.score.musicxml))throw Error('編集譜が一致しません。');
   return e;
 }
 async function list(version,related=false){
   const sql=await connect();
   if(!related)return sql.prepare('SELECT * FROM generations WHERE version=? ORDER BY rowid').all(version).map(asRow);
   const sources=(await store.list()).versions;
   const song=sources.find(m=>m.version===version)?.song;
   if(!song)return [];
   const byVersion=new Map(sources.filter(m=>m.song===song).map(m=>[m.version,m]));
   return sql.prepare("SELECT * FROM generations WHERE json_extract(metadata,'$.song')=? ORDER BY rowid")
     .all(song).map(r=>({...asRow(r),source:byVersion.get(r.version)}));
 }
 async function stamp(m){
   if(!store.stamp)return;
   const marks=[await store.stamp(m)];
   for(const name of ['original.'+m.kind,'generation.json','version.json']){
     const s=await stat(join(backup,sourceId(m),name),{bigint:true});
     marks.push(s.ino,s.size,s.ctimeNs,s.mtimeNs);
   }
   return marks.join(':');
 }
 async function backupOriginal(m){
   const key=sourceId(m);
   if(verified.has(key)&&verified.get(key)===await stamp(m).catch(()=>null))return;
   const bytes=await store.read(m);
   try{
     await commit(backup,key,{
       ['original.'+m.kind]:bytes,'version.json':JSON.stringify(m,null,2)
     },null);
     const mark=await stamp(m);
     if(mark)verified.set(key,mark);
   }catch(error){throw Object.assign(error,{backupFailed:true})}
 }
 // Only disposable autosaves are eligible. A manual save / Yui request pins
 // its generation before use. Never remove originals, synced or legacy files.
 async function trim(version){
   const sql=await connect();
   const autos=(await list(version)).filter(r=>r.local&&r.automatic).reverse();
   const days=new Set(),today=Math.floor(Date.now()/86400000);
   for(const [i,r] of autos.entries()){
     const day=Math.floor(r.automatic/86400000);
     if(i<12||day>=today-13&&!days.has(day)){days.add(day);continue}
     if(!editId(r.id))continue;
     const retired=sql.prepare("DELETE FROM generations WHERE id=? AND local=1 AND json_extract(metadata,'$.automatic')=?").run(r.id,r.automatic);
     if(!retired.changes)continue;
     for(const parent of [library,backup]){
       const dir=join(parent,r.id);
       if(hash(await readFile(join(dir,'edition.json')))!==r.checksum)continue;
       for(const name of ['edited.musicxml','annotated.svg','title.txt','edition.json','generation.json'])
         await rm(join(dir,name),{force:true});
       await rmdir(dir).catch(()=>{});
     }
   }
 }
 async function save(input,local=false,automatic=false){
   const m=await assetFor(input);
   const e=verifyEdition(m,input),data=JSON.stringify(e);
   if(Buffer.byteLength(data)>editionLimit)throw Error('編集版の容量を確認してください。');
   const checksum=hash(data);
   const sql=await connect();
   const one=sql.prepare('SELECT * FROM generations WHERE id=?');
   const previous=one.get(e.id);
   if(previous&&(previous.checksum!==checksum||!!previous.local!==local))throw Error('同じ ID の別版です。');
   for(const id of e.parents){
     const p=one.get(id);
     if(!p||asRow(p).song!==e.song||p.local)throw Error('先に変更元を保存してください。');
   }
   const files={'edition.json':data};
   if(e.score){
     files['edited.musicxml']=e.score.musicxml;
     files['annotated.svg']=annotatedSvg(readRecord(e.score));
     files['title.txt']=[e.score.title,e.score.part,e.score.concert].join('\n');
   }
   await backupOriginal(m);
   try{await commit(backup,e.id,files,local)}
   catch(error){throw Object.assign(error,{backupFailed:true})}
   await commit(library,e.id,files);
   const meta=describe(e,checksum,Buffer.byteLength(data));
   if(local&&automatic)meta.automatic=Date.now();
   sql.exec('BEGIN IMMEDIATE');
   try{
     const exists=one.get(e.id);
     if(!exists){
       sql.prepare('INSERT INTO generations VALUES(?,?,?,?,?,?)').run(e.id,e.version,checksum,JSON.stringify(meta),+!local,+local);
       if(!local)for(const p of e.parents)sql.prepare('UPDATE generations SET head=0 WHERE id=?').run(p);
     }else if(exists.checksum!==checksum||!!exists.local!==local)throw Error();
     else if(local&&!automatic&&asRow(exists).automatic)
       sql.prepare('UPDATE generations SET metadata=? WHERE id=?').run(JSON.stringify(meta),e.id);
     sql.exec('COMMIT');
   }catch(error){sql.exec('ROLLBACK');throw error}
   if(local&&automatic)await trim(e.version).catch(()=>{});
   return asRow(one.get(e.id));
 }
 return {get,save,list,backupOriginal,close:()=>{db?.close();db=null}};
}
