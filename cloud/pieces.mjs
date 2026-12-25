// Composed pieces between the host and the computers taken along. A passage,
// not a store: what every travelling PC has taken is emptied here, and what one
// of them handed in is emptied when the host has written it down. Only the sums
// stay, so that the host knows what it need not send again.
import {hex} from '../app/asset.mjs';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
const fail=status=>new Response(null,{status,headers}),json=data=>Response.json(data,{headers});
export const pieceLimits={file:4*1024*1024,offer:12*1024*1024,head:1024*1024,offers:400};
const idOk=s=>/^p-[0-9a-f]{8}$/.test(s),fileOk=s=>/^p-[0-9a-f]{8}_\d{1,6}$/.test(s),offerOk=s=>/^o-[0-9a-f-]{8,40}$/.test(s);
export function setupPieces(sql){
 sql.exec('CREATE TABLE IF NOT EXISTS piece_heads (piece TEXT PRIMARY KEY, sum TEXT NOT NULL, epoch TEXT NOT NULL, version INTEGER, body TEXT)');
 sql.exec('CREATE TABLE IF NOT EXISTS piece_waits (piece TEXT, device TEXT, PRIMARY KEY(piece,device))');
 sql.exec('CREATE TABLE IF NOT EXISTS piece_files (file TEXT PRIMARY KEY, sum TEXT NOT NULL, size INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS piece_wants (file TEXT, device TEXT, PRIMARY KEY(file,device))');
 sql.exec('CREATE TABLE IF NOT EXISTS piece_offers (id TEXT PRIMARY KEY, device TEXT NOT NULL, piece TEXT NOT NULL, sum TEXT NOT NULL, state TEXT NOT NULL, answer TEXT)');
 sql.exec('CREATE TABLE IF NOT EXISTS piece_trash (object TEXT PRIMARY KEY)');
}
export async function pieces(lib,{req,pc,travel,device,denied,op,id,travels}){
 const {sql}=lib,all=(q,...a)=>sql.exec(q,...a).toArray(),one=(q,...a)=>all(q,...a)[0],run=(q,...a)=>sql.exec(q,...a);
 if(!pc&&!travel)return fail(403);
 const object=(file,sum)=>lib.prefix+'piece/'+file+'/'+sum,epoch=[...travels].sort().join().slice(0,2000);
 const read=async max=>{const n=Number(req.headers.get('content-length')||0);if(!Number.isSafeInteger(n)||n>max)return null;const b=await req.arrayBuffer();return b.byteLength>max?null:b};
 const parsed=async max=>{const b=await read(max);try{return b&&JSON.parse(new TextDecoder().decode(b)||'{}')}catch{return null}};
 const digest=async b=>hex(await crypto.subtle.digest('SHA-256',b));
 // Rows go first. An object that could not be deleted is tried again next time.
 const drop=objects=>{for(const o of objects)run('INSERT OR IGNORE INTO piece_trash VALUES (?)',o)};
 const sweep=async()=>{const l=all('SELECT object FROM piece_trash LIMIT 200').map(r=>r.object);if(!l.length)return;try{await lib.bucket.delete(l)}catch{return}for(const o of l)run('DELETE FROM piece_trash WHERE object=?',o)};
 const tidy=()=>lib.storage.transactionSync(()=>{
   // A PC that was cut off is not waited for, and what it had handed in but the
   // host had not taken yet is not taken any more.
   for(const table of ['piece_waits','piece_wants'])for(const {device:d} of all('SELECT DISTINCT device FROM '+table))if(!travels.includes(d))run('DELETE FROM '+table+' WHERE device=?',d);
   for(const o of all('SELECT * FROM piece_offers'))if(!travels.includes(o.device)){drop([object(o.id,o.sum)]);run('DELETE FROM piece_offers WHERE id=?',o.id)}
   run('UPDATE piece_heads SET body=NULL WHERE body IS NOT NULL AND NOT EXISTS (SELECT 1 FROM piece_waits w WHERE w.piece=piece_heads.piece)');
   for(const f of all('SELECT file,sum FROM piece_files f WHERE NOT EXISTS (SELECT 1 FROM piece_wants w WHERE w.file=f.file)')){drop([object(f.file,f.sum)]);run('DELETE FROM piece_files WHERE file=?',f.file)}
 });
 if(op==='state'){
   tidy();await sweep();if(denied())return fail(403);
   if(pc)return json({travels:travels.length,epoch,heads:Object.fromEntries(all('SELECT piece,sum,epoch FROM piece_heads').map(r=>[r.piece,{sum:r.sum,same:r.epoch===epoch}])),
     wants:all('SELECT DISTINCT file FROM piece_wants w WHERE NOT EXISTS (SELECT 1 FROM piece_files f WHERE f.file=w.file) ORDER BY rowid DESC').map(r=>r.file),
     offers:all("SELECT id,piece FROM piece_offers WHERE state='cloud' ORDER BY rowid")});
   return json({heads:all('SELECT h.piece,h.sum,h.version FROM piece_heads h JOIN piece_waits w ON w.piece=h.piece WHERE w.device=? AND h.body IS NOT NULL ORDER BY h.rowid',device),
     files:all('SELECT f.file,f.sum FROM piece_files f JOIN piece_wants w ON w.file=f.file WHERE w.device=?',device),
     offers:all('SELECT id,piece,state,answer FROM piece_offers WHERE device=? ORDER BY rowid',device).map(r=>({...r,answer:r.answer?JSON.parse(r.answer):null}))});
 }
 if(!id)return fail(404);
 // ---- The host speaks
 if(op==='head'){
   if(!pc)return fail(403);if(!idOk(id))return fail(400);
   const x=await parsed(pieceLimits.head);if(denied())return fail(403);
   if(!x||!/^[0-9a-f]{64}$/.test(x.sum)||!x.head||x.head.piece!==id||!x.head.gone&&!Number.isInteger(x.head.version))return fail(400);
   const file=id+'_'+x.head.version;
   lib.storage.transactionSync(()=>{
     run('INSERT OR REPLACE INTO piece_heads VALUES (?,?,?,?,?)',id,x.sum,epoch,x.head.gone?null:x.head.version,travels.length?JSON.stringify(x.head):null);
     if(x.head.gone)run('DELETE FROM piece_wants WHERE substr(file,1,11)=?',id+'_');
     for(const d of travels){run('INSERT OR IGNORE INTO piece_waits VALUES (?,?)',id,d);if(!x.head.gone)run('INSERT OR IGNORE INTO piece_wants VALUES (?,?)',file,d)}
   });
   return json({need:!x.head.gone&&travels.length>0&&!one('SELECT 1 FROM piece_files WHERE file=?',file)});
 }
 if(op==='file'){
   if(!pc)return fail(403);if(!fileOk(id))return fail(400);
   const b=await read(pieceLimits.file);if(!b?.byteLength)return fail(413);const sum=await digest(b);if(denied())return fail(403);
   if(!one('SELECT 1 FROM piece_wants WHERE file=?',id))return json({kept:false});
   await lib.bucket.put(object(id,sum),b,{sha256:sum});if(denied())return fail(403);
   const old=one('SELECT sum FROM piece_files WHERE file=?',id);if(old&&old.sum!==sum)drop([object(id,old.sum)]);
   run('INSERT OR REPLACE INTO piece_files VALUES (?,?,?)',id,sum,b.byteLength);return json({kept:true,sum});
 }
 if(op==='offered'||op==='answer'){
   if(!pc)return fail(403);const o=one('SELECT * FROM piece_offers WHERE id=?',id);if(!o)return fail(404);
   if(op==='offered'){
     const part=await lib.bucket.get(object(id,o.sum));if(denied())return fail(403);if(!part)return fail(503);
     const b=await part.arrayBuffer();return await digest(b)===o.sum?new Response(b,{headers}):fail(503);
   }
   const x=await parsed(65536);if(denied())return fail(403);if(!x||typeof x.state!=='string')return fail(400);
   run("UPDATE piece_offers SET state='done',answer=? WHERE id=?",JSON.stringify(x),id);drop([object(id,o.sum)]);await sweep();return json({ok:true});
 }
 // ---- A PC taken along speaks
 if(!travel)return fail(403);
 if(op==='take'){const h=one('SELECT body,sum FROM piece_heads WHERE piece=?',id);return h?.body?json({head:JSON.parse(h.body),sum:h.sum}):fail(404)}
 if(op==='got'){const x=await parsed(1024);if(denied())return fail(403);
   if(one('SELECT sum FROM piece_heads WHERE piece=?',id)?.sum===x?.sum)run('DELETE FROM piece_waits WHERE piece=? AND device=?',id,device);tidy();return json({ok:true})}
 if(op==='fetch'){const f=one('SELECT sum FROM piece_files WHERE file=?',id);if(!f)return fail(404);const part=await lib.bucket.get(object(id,f.sum));if(denied())return fail(403);return part?new Response(await part.arrayBuffer(),{headers}):fail(503)}
 if(op==='have'){run('DELETE FROM piece_wants WHERE file=? AND device=?',id,device);tidy();await sweep();return json({ok:true})}
 if(op==='want'){
   const x=await parsed(65536);if(denied())return fail(403);if(!idOk(id)||!Array.isArray(x?.versions)||x.versions.length>400||!x.versions.every(v=>Number.isInteger(v)&&v>0&&v<=900000))return fail(400);
   for(const v of x.versions)run('INSERT OR IGNORE INTO piece_wants VALUES (?,?)',id+'_'+v,device);return json({ok:true});
 }
 if(op==='offer'){
   if(!offerOk(id))return fail(400);const b=await read(pieceLimits.offer);if(!b?.byteLength)return fail(413);const sum=await digest(b);
   let x;try{x=JSON.parse(new TextDecoder().decode(b))}catch{return fail(400)}if(denied())return fail(403);if(!idOk(x.piece))return fail(400);
   const known=one('SELECT * FROM piece_offers WHERE id=?',id);
   if(known)return known.device===device&&known.sum===sum?json({state:known.state}):fail(409);
   if(one('SELECT count(*) AS n FROM piece_offers WHERE device=?',device).n>=pieceLimits.offers)return fail(429);
   await lib.bucket.put(object(id,sum),b,{sha256:sum});if(denied())return fail(403);
   run("INSERT OR IGNORE INTO piece_offers VALUES (?,?,?,?,'cloud',NULL)",id,device,x.piece,sum);return json({state:'cloud'});
 }
 if(op==='read'){const o=one('SELECT * FROM piece_offers WHERE id=?',id);if(o&&o.device!==device)return fail(403);if(o?.state==='done')run('DELETE FROM piece_offers WHERE id=?',id);return json({ok:true})}
 return fail(404);
}
