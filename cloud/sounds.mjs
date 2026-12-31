// A relay, not a store. Finished sounds wait here until every phone of the user
// has them or their time is over; requests from a phone wait until the PC has
// written them down. Scores and their sync use other tables and are not touched.
import {chunkSize,noteBody,parcel,soundLimits as limits} from '../app/sound-parcel.mjs';
import {checksum,hex} from '../app/asset.mjs';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
const fail=status=>new Response(null,{status,headers}),json=data=>Response.json(data,{headers}),day=86400000;
export const soundTimes={now:()=>Date.now()};
export function setupSounds(sql){
 // state: open (arriving), ready, taken (every phone has it, bytes gone).
 sql.exec('CREATE TABLE IF NOT EXISTS sounds (id TEXT PRIMARY KEY, piece TEXT NOT NULL, label TEXT NOT NULL, size INTEGER NOT NULL, state TEXT NOT NULL, touched INTEGER NOT NULL, until INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS sound_parts (id TEXT, idx INTEGER, PRIMARY KEY(id,idx))');
 sql.exec('CREATE TABLE IF NOT EXISTS sound_got (id TEXT, device TEXT, PRIMARY KEY(id,device))');
 sql.exec('CREATE TABLE IF NOT EXISTS sound_trash (object TEXT PRIMARY KEY)');
 // body is emptied as soon as the PC has it. reply is emptied with the row.
 sql.exec('CREATE TABLE IF NOT EXISTS sound_notes (id TEXT PRIMARY KEY, device TEXT NOT NULL, piece TEXT NOT NULL, rev INTEGER NOT NULL, body TEXT, state TEXT NOT NULL, answer TEXT, touched INTEGER NOT NULL)');
 sql.exec('CREATE INDEX IF NOT EXISTS sound_notes_open ON sound_notes(piece) WHERE body IS NOT NULL');
}
const objectsOf=(lib,row)=>{const m=JSON.parse(row.label);return m.chunks.map((h,i)=>lib.prefix+'sound/'+row.id+'/'+i+'-'+h)};
function release(lib,row,keep){
 const {sql}=lib;
 lib.storage.transactionSync(()=>{
   for(const o of objectsOf(lib,row))sql.exec('INSERT OR IGNORE INTO sound_trash VALUES (?)',o);
   sql.exec('DELETE FROM sound_parts WHERE id=?',row.id);
   if(keep)sql.exec("UPDATE sounds SET state='taken',size=0,touched=? WHERE id=?",soundTimes.now(),row.id);
   else{sql.exec('DELETE FROM sounds WHERE id=?',row.id);sql.exec('DELETE FROM sound_got WHERE id=?',row.id)}
 });
}
async function sweep(lib){
 const list=lib.sql.exec('SELECT object FROM sound_trash LIMIT 200').toArray().map(r=>r.object);if(!list.length)return;
 try{await lib.bucket.delete(list)}catch{return} // The row stays, so the next turn tries again.
 for(const o of list)lib.sql.exec('DELETE FROM sound_trash WHERE object=?',o);
}
/** Whatever is over: abandoned transfers, expired sounds, sounds everyone has. */
export async function tidySounds(lib,mobiles){
 const {sql}=lib,now=soundTimes.now();
 for(const row of sql.exec("SELECT * FROM sounds WHERE state='open' AND touched<?",now-limits.open).toArray())release(lib,row);
 for(const row of sql.exec('SELECT * FROM sounds WHERE until<?',now).toArray())release(lib,row);
 if(mobiles?.length)for(const row of sql.exec("SELECT * FROM sounds WHERE state='ready'").toArray()){
   const got=new Set(sql.exec('SELECT device FROM sound_got WHERE id=?',row.id).toArray().map(r=>r.device));
   if(mobiles.every(d=>got.has(d)))release(lib,row,true);
 }
 // An answer nobody fetched, and a request no PC fetched, do not stay for ever.
 sql.exec('DELETE FROM sound_notes WHERE body IS NULL AND touched<?',now-60*day);sql.exec('DELETE FROM sound_notes WHERE touched<?',now-180*day);
 await sweep(lib);await wake(lib);
}
async function wake(lib){
 const {sql}=lib,one=q=>sql.exec(q).toArray()[0]?.t;
 const next=[one("SELECT min(touched)+"+limits.open+" AS t FROM sounds WHERE state='open'"),one('SELECT min(until) AS t FROM sounds'),one('SELECT 1 AS t FROM sound_trash LIMIT 1')?soundTimes.now()+3600000:null].filter(Boolean);
 const at=next.length?Math.max(soundTimes.now()+60000,Math.min(...next)+1000):null,set=await lib.storage.getAlarm();
 if(at==null){if(set)await lib.storage.deleteAlarm()}else if(!set||Math.abs(set-at)>600000)await lib.storage.setAlarm(at);
}
const labelOf=row=>{const {chunks,...m}=JSON.parse(row.label);return m};
/** op without its leading "sound". mobiles: the phones allowed to receive now. */
export async function sounds(lib,{req,pc,device,denied,op,id,num,mobiles}){
 const {sql}=lib,all=(q,...a)=>sql.exec(q,...a).toArray(),one=(q,...a)=>all(q,...a)[0],now=soundTimes.now();
 const length=Number(req.headers.get('content-length')||0),body=async max=>{if(length>max)return null;const t=await req.text();if(t.length>max)return null;try{return JSON.parse(t||'{}')}catch{return null}};
 const used=()=>one("SELECT coalesce(sum(size),0) AS n FROM sounds").n;
 const list=()=>({used:used(),limits,now,phones:mobiles.length,sounds:all('SELECT * FROM sounds ORDER BY touched DESC').map(r=>{
   const got=all('SELECT device FROM sound_got WHERE id=?',r.id).map(x=>x.device);
   return {...labelOf(r),state:r.state,until:r.until,at:r.touched,got:got.filter(d=>mobiles.includes(d)).length,mine:got.includes(device)}})});
 if(op==='list'){await tidySounds(lib,mobiles);return denied()?fail(403):json(list())}
 // ---- Requests from the phone, and answers to them
 if(op==='notes'){
   if(pc)return json(all('SELECT id,piece,rev,body,state FROM sound_notes INDEXED BY sound_notes_open WHERE body IS NOT NULL ORDER BY rowid').map(r=>({id:r.id,...JSON.parse(r.body)})));
   return json(all('SELECT id,piece,rev,state,answer FROM sound_notes WHERE device=? ORDER BY rowid',device).map(({answer,...r})=>({...r,...(answer?JSON.parse(answer):{})})));
 }
 if(!id)return fail(404);
 if(op==='note'){
   if(pc)return fail(403);
   let n;try{n=noteBody(await body(limits.noteBytes))}catch{return fail(400)}if(denied())return fail(403);
   const row=one('SELECT * FROM sound_notes WHERE id=?',id);
   if(row&&(row.device!==device||row.piece!==n.piece))return fail(409);
   if(!row&&one('SELECT count(*) AS n FROM sound_notes WHERE device=?',device).n>=limits.notes)return fail(429);
   // The same or an older writing again: a lost answer. Nothing changes.
   if(!row)sql.exec("INSERT INTO sound_notes VALUES (?,?,?,?,?,'cloud',NULL,?)",id,device,n.piece,n.rev,JSON.stringify(n),now);
   else if(n.rev>row.rev&&row.state!=='done')sql.exec("UPDATE sound_notes SET rev=?,body=?,state='cloud',touched=? WHERE id=?",n.rev,JSON.stringify(n),now,id);
   const {state,rev,answer}=one('SELECT * FROM sound_notes WHERE id=?',id);
   return json({id,rev,state,...(answer?JSON.parse(answer):{})});
 }
 if(op==='noted'||op==='reply'){
   if(!pc)return fail(403);
   const x=await body(limits.noteBytes);if(!x||!Number.isInteger(x.rev))return fail(400);if(denied())return fail(403);
   const row=one('SELECT * FROM sound_notes WHERE id=?',id);if(!row)return json({id,gone:true});
   if(op==='noted'){
     // A newer writing has arrived meanwhile: that one still has to be fetched.
     // A wish to be sent again leaves nothing to answer.
     if(row.rev===x.rev&&JSON.parse(row.body??'{}').kind==='send'){sql.exec('DELETE FROM sound_notes WHERE id=?',id);return json({id,ok:true})}
     if(row.rev===x.rev&&row.body!=null&&row.state!=='done')sql.exec("UPDATE sound_notes SET body=NULL,state=?,touched=? WHERE id=?",JSON.parse(row.body).cancel?'cancelled':'pc',now,id);
     return json({id,ok:row.rev===x.rev});
   }
   if(typeof x.reply!=='string'||x.reply.length>2000||x.version!=null&&!Number.isInteger(x.version))return fail(400);
   sql.exec("UPDATE sound_notes SET body=NULL,state='done',answer=?,touched=? WHERE id=?",JSON.stringify({reply:x.reply,doneRev:x.rev,...(x.version!=null?{version:x.version}:{})}),now,id);
   return json({id,ok:true});
 }
 if(op==='read'){ // The phone has kept the answer.
   const row=one('SELECT * FROM sound_notes WHERE id=?',id);if(row&&row.device!==device)return fail(403);
   if(row&&['done','cancelled'].includes(row.state))sql.exec('DELETE FROM sound_notes WHERE id=?',id);
   return json({id,ok:true});
 }
 // ---- The sounds
 const row=()=>one('SELECT * FROM sounds WHERE id=?',id);
 if(op==='begin'){
   if(!pc)return fail(403);
   let m;try{m=parcel(await body(32768))}catch{return fail(400)}if(denied())return fail(403);if(m.id!==id)return fail(409);
   await tidySounds(lib,mobiles);
   const label=JSON.stringify(m),known=row();
   if(known&&known.label!==label)return fail(409);
   if(!known){
     // An unfinished transfer of the same piece is given up for the newer one.
     for(const r of all("SELECT * FROM sounds WHERE piece=? AND state='open'",m.piece))release(lib,r);
     const others=one('SELECT coalesce(sum(size),0) AS n FROM sounds WHERE piece<>?',m.piece).n;
     if(others+m.size>limits.total)return json({full:true,need:others+m.size-limits.total,...list()});
     sql.exec("INSERT INTO sounds VALUES (?,?,?,?,'open',?,?)",id,m.piece,label,m.size,now,now+limits.days*day);
     await sweep(lib);await wake(lib);
   }
   return json({received:all('SELECT idx FROM sound_parts WHERE id=?',id).map(r=>r.idx),state:row().state});
 }
 const r=row();if(!r)return fail(404);
 const m=JSON.parse(r.label),i=Number(num),size=k=>Math.min(chunkSize,m.size-k*chunkSize),object=k=>lib.prefix+'sound/'+id+'/'+k+'-'+m.chunks[k];
 if(op==='part'){
   if(!pc)return fail(403);if(!m.chunks[i])return fail(404);if(r.state!=='open')return json({received:i});if(length!==size(i))return fail(413);
   const bytes=await req.arrayBuffer();if(hex(await crypto.subtle.digest('SHA-256',bytes))!==m.chunks[i])return fail(422);if(denied())return fail(403);
   await lib.bucket.put(object(i),bytes,{sha256:m.chunks[i]});
   // The transfer may have been given up while the bytes were written.
   if(row()?.state!=='open'){sql.exec('INSERT OR IGNORE INTO sound_trash VALUES (?)',object(i));await sweep(lib);return fail(409)}
   sql.exec('INSERT OR IGNORE INTO sound_parts VALUES (?,?)',id,i);sql.exec('UPDATE sounds SET touched=? WHERE id=?',now,id);return json({received:i});
 }
 if(op==='finish'){
   if(!pc)return fail(403);
   if(r.state==='open'){
     if(one('SELECT count(*) AS n FROM sound_parts WHERE id=?',id).n!==m.chunks.length)return fail(409);
     // Every part was hashed on arrival. The whole is checked again on the phone.
     lib.storage.transactionSync(()=>sql.exec("UPDATE sounds SET state='ready',touched=?,until=? WHERE id=?",now,now+limits.days*day,id));
     for(const old of all('SELECT * FROM sounds WHERE piece=? AND id<>?',m.piece,id))release(lib,old);
     await sweep(lib);await wake(lib);
   }
   return json({...labelOf(row()),state:row().state});
 }
 if(op==='get'){
   if(r.state!=='ready'||!m.chunks[i])return fail(404);
   const part=await lib.bucket.get(object(i));if(denied())return fail(403);
   return part?new Response(part.body,{headers}):fail(503);
 }
 if(op==='label')return json(m);
 if(op==='got'){
   if(!checksum(m.hash)||await req.text()!==m.hash)return fail(409);if(denied())return fail(403);
   if(pc)return fail(403);sql.exec('INSERT OR IGNORE INTO sound_got VALUES (?,?)',id,device);await tidySounds(lib,mobiles);return json({id,ok:true,state:row()?.state??'gone'});
 }
 if(op==='drop'){release(lib,r);await sweep(lib);return denied()?fail(403):json(list())}
 return fail(404);
}
