// A phone or a PC taken along asks the home PC to think of tags. Only the
// numbers of the pieces wait here; the home PC uses what it has. What was
// decided about a suggestion on a phone waits here too, until the home PC has it.
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'},fail=status=>new Response(null,{status,headers});
const pieceOk=s=>typeof s==='string'&&/^p-[0-9a-f]{8}$/.test(s),idOk=s=>typeof s==='string'&&/^q-[0-9a-f-]{8,40}$/.test(s),count=n=>Number.isInteger(n)&&n>=0&&n<=1e5,words=(s,n)=>String(s??'').replace(/[\x00-\x1f]/g,'').slice(0,n),nameOk=s=>typeof s==='string'&&s.length>0&&s.length<=30&&!/[\x00-\x1f]/.test(s);
export const askLimits={bytes:65536,pieces:300,rows:40,decides:5000,wait:3*86400000,stall:600000,keep:7*86400000,tries:3},askTimes={now:()=>Date.now()};
const open="('waiting','working','stopping')";
export function setupTagAsks(sql){
 // state: waiting, working, stopping; then done, stopped, error or late, until its device has read it.
 sql.exec('CREATE TABLE IF NOT EXISTS tag_asks (id TEXT PRIMARY KEY, device TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, done INTEGER NOT NULL, total INTEGER NOT NULL, found INTEGER NOT NULL, note TEXT NOT NULL, tries INTEGER NOT NULL, at INTEGER NOT NULL, touched INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS tag_decides (piece TEXT, name TEXT, on_ INTEGER NOT NULL, PRIMARY KEY(piece,name))');
 sql.exec('CREATE TABLE IF NOT EXISTS tag_host (one INTEGER PRIMARY KEY, seen INTEGER NOT NULL)');
}
export async function tagAsks(lib,{req,pc,device,kind,denied}){
 if(Number(req.headers.get('content-length')||0)>askLimits.bytes)return fail(413);
 const text=await req.text();if(text.length>askLimits.bytes)return fail(413);let x;try{x=JSON.parse(text||'{}')}catch{return fail(400)}if(!x||typeof x!=='object'||Array.isArray(x))return fail(400);
 const {sql}=lib,all=(q,...a)=>sql.exec(q,...a).toArray(),one=(q,...a)=>all(q,...a)[0],run=(q,...a)=>{sql.exec(q,...a)},now=askTimes.now();
 if(x.host&&!pc)return fail(403);
 const {ask,stop,read,decide,report,decided}=x;
 if(ask!=null&&!(idOk(ask.id)&&Array.isArray(ask.pieces)&&ask.pieces.length&&ask.pieces.length<=askLimits.pieces&&ask.pieces.every(pieceOk))||stop!=null&&!idOk(stop)||read!=null&&!idOk(read)||
   decide!=null&&!(Array.isArray(decide)&&decide.length<=500&&decide.every(d=>pieceOk(d?.piece)&&nameOk(d.name)&&typeof d.on==='boolean'))||
   report!=null&&!(idOk(report.id)&&['working','done','stopped','error'].includes(report.state)&&[report.done,report.total,report.found].every(count))||decided!=null&&!(Array.isArray(decided)&&decided.length<=5000&&decided.every(d=>Array.isArray(d)&&pieceOk(d[0])&&nameOk(d[1]))))return fail(400);
 if(denied())return fail(403);let full=false;
 lib.storage.transactionSync(()=>{
   // Nobody waits for ever; and what stopped half way with the home PC begins again.
   run("UPDATE tag_asks SET state='late',touched=? WHERE state='waiting' AND at<?",now,now-askLimits.wait);run("UPDATE tag_asks SET state='waiting',note='' WHERE state='working' AND touched<?",now-askLimits.stall);run("UPDATE tag_asks SET state='stopped',touched=? WHERE state='stopping' AND touched<?",now,now-askLimits.stall);run('DELETE FROM tag_asks WHERE state NOT IN '+open+' AND touched<?',now-askLimits.keep);
   if(x.host){
     run('INSERT OR REPLACE INTO tag_host VALUES (1,?)',now);for(const [p,n] of decided??[])run('DELETE FROM tag_decides WHERE piece=? AND name=?',p,n);
     const r=report&&one('SELECT state,tries FROM tag_asks WHERE id=? AND state IN '+open,report.id);
     if(r){const tries=r.tries+(report.begin?1:0),worn=report.begin&&tries>askLimits.tries,state=worn?'error':report.state==='working'&&r.state==='stopping'?'stopping':report.state;run('UPDATE tag_asks SET state=?,done=?,total=?,found=?,note=?,tries=?,touched=? WHERE id=?',state,report.done,report.total,report.found,worn?'何度も途中で止まりました':words(report.note,200),tries,now,report.id)}
     return;
   }
   if(decide)for(const d of decide){if(one('SELECT count(*) AS n FROM tag_decides').n>=askLimits.decides){full=true;break}run('INSERT OR REPLACE INTO tag_decides VALUES (?,?,?)',d.piece,d.name,d.on?1:0)}
   // One at a time for each device. Pressing again finds the one that is there.
   if(ask&&!one('SELECT 1 FROM tag_asks WHERE device=? AND state IN '+open,device)){if(one('SELECT count(*) AS n FROM tag_asks WHERE state IN '+open).n>=askLimits.rows)full=true;else{run('DELETE FROM tag_asks WHERE device=?',device);run("INSERT OR IGNORE INTO tag_asks VALUES (?,?,?,?,'waiting',0,?,0,'',0,?,?)",ask.id,device,kind,JSON.stringify({pieces:[...new Set(ask.pieces)],pdf:!!ask.pdf}),new Set(ask.pieces).size,now,now)}}
   if(stop){run("UPDATE tag_asks SET state='stopped',touched=? WHERE id=? AND device=? AND state='waiting'",now,stop,device);run("UPDATE tag_asks SET state='stopping',touched=? WHERE id=? AND device=? AND state='working'",now,stop,device)}
   if(read)run('DELETE FROM tag_asks WHERE id=? AND device=? AND state NOT IN '+open,read,device);
 });
 if(full)return fail(429);
 if(x.host)return Response.json({asks:all('SELECT id,kind,body,state FROM tag_asks WHERE state IN '+open+' ORDER BY at').map(r=>({id:r.id,kind:r.kind,state:r.state,...JSON.parse(r.body)})),decides:all('SELECT * FROM tag_decides LIMIT 500').map(d=>({piece:d.piece,name:d.name,on:!!d.on_}))},{headers});
 const mine=one('SELECT * FROM tag_asks WHERE device=? ORDER BY at DESC LIMIT 1',device),seen=one('SELECT seen FROM tag_host WHERE one=1')?.seen,ahead=mine?.state==='waiting'?one('SELECT count(*) AS n FROM tag_asks WHERE state IN '+open+' AND at<?',mine.at).n:0;
 return Response.json({host:seen==null?null:Math.max(0,now-seen),ask:mine?{id:mine.id,state:mine.state,done:mine.done,total:mine.total,found:mine.found,note:mine.note,ahead}:null},{headers});
}
