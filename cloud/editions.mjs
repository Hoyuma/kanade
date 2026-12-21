import {asset,hex} from '../app/asset.mjs';
import {describe,editId,editionLimit,verifyEdition} from '../app/edition.mjs';

const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
const json=x=>Response.json(x,{headers});
const fail=status=>new Response(null,{status,headers});
const hash=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes));

export function setup(sql){
 sql.exec(`CREATE TABLE IF NOT EXISTS edits (
   id TEXT PRIMARY KEY, song TEXT NOT NULL, version TEXT NOT NULL, hash TEXT NOT NULL,
   metadata TEXT NOT NULL, checksum TEXT NOT NULL, deleted INTEGER NOT NULL,
   head INTEGER NOT NULL DEFAULT 1, saved INTEGER NOT NULL DEFAULT 0)`);
 sql.exec('CREATE INDEX IF NOT EXISTS edits_song ON edits(song,head)');
}
function row(r){return {...JSON.parse(r.metadata),head:!!r.head,saved:!!r.saved}}
export async function readEdition({sql,bucket,prefix},id){
 const [current]=sql.exec('SELECT checksum FROM edits WHERE id=?',id);
 if(!current)return null;
 const data=await bucket.get(prefix+'edits/'+id+'/'+current.checksum);
 if(!data)throw Error('Missing edition');
 const bytes=await data.arrayBuffer();
 if(await hash(bytes)!==current.checksum)throw Error('Damaged edition');
 return JSON.parse(new TextDecoder().decode(bytes));
}
export async function editions(lib,req,pc,denied,op,key){
 const {sql,bucket,prefix}=lib;
 const one=(q,...a)=>lib.one(q,...a);
 const object=(id,sum)=>prefix+'edits/'+id+'/'+sum;
 const find=id=>one('SELECT * FROM edits WHERE id=?',id);
 if(op==='shelf')return json([...sql.exec('SELECT * FROM edits WHERE head=1 ORDER BY rowid')].map(row));
 if(op==='editions'){
   const song=one('SELECT song FROM uploads WHERE version=? AND accepted=1',key)?.song;
   if(!song)return json([]);
   return json([...sql.exec(`SELECT e.*,u.metadata AS original FROM edits e
     JOIN uploads u ON u.version=e.version AND u.song=e.song WHERE e.song=? ORDER BY e.rowid`,song)]
     .map(r=>({...row(r),source:asset(JSON.parse(r.original))})));
 }
 const length=Number(req.headers.get('content-length')||0);
 if(op==='publish'){
   const file=one('SELECT * FROM uploads WHERE version=? AND accepted=1',key);
   if(!file)return fail(409);
   if(!length||length>editionLimit)return fail(413);
   let e;
   try{e=verifyEdition(JSON.parse(file.metadata),await req.json())}catch{return fail(422)}
   if(denied())return fail(403);
   const bytes=new TextEncoder().encode(JSON.stringify(e)),sum=await hash(bytes);
   const valid=id=>find(id)?.song===e.song;
   if(!e.parents.every(valid))return fail(409);
   if(!find(e.id))await bucket.put(object(e.id,sum),bytes,{sha256:sum});
   if(denied())return fail(403);
   // There is no await between checking the ID and committing the new heads.
   // Concurrent siblings remain reachable. Replays never move the heads back.
   lib.storage.transactionSync(()=>{
     if(find(e.id))return;
     const meta=describe(e,sum,bytes.length);
     sql.exec('INSERT INTO edits(id,song,version,hash,metadata,checksum,deleted) VALUES (?,?,?,?,?,?,?)',
       e.id,e.song,key,e.hash,JSON.stringify(meta),sum,+e.deleted);
     for(const parent of e.parents)sql.exec('UPDATE edits SET head=0 WHERE id=?',parent);
   });
   const current=find(e.id);
   return current.checksum===sum?json(row(current)):fail(409);
 }
 if(!editId(key))return fail(404);
 const current=find(key);
 if(!current)return fail(404);
 if(op==='edition'){
   const data=await bucket.get(object(key,current.checksum));
   if(!data)return fail(503);
   const bytes=await data.arrayBuffer();
   if(await hash(bytes)!==current.checksum)return fail(503);
   if(denied())return fail(403);
   return new Response(bytes,{headers});
 }
 if(op==='confirm'){
   if(!pc)return fail(403);
   if(length!==64||await req.text()!==current.checksum||!one('SELECT saved FROM uploads WHERE version=?',current.version)?.saved)return fail(409);
   if(denied())return fail(403);
   sql.exec('UPDATE edits SET saved=1 WHERE id=?',key);
   return json({id:key,saved:true});
 }
 return fail(404);
}
