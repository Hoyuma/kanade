// What a phone shows of a composed piece beside its sound: who wrote it, the
// small cover. The PC at home hands in the newest state of the pieces it shares
// with phones; a phone asks for what is new since last time. One row a piece.
// The PDF itself and the ideas for what the user wrote never come here.
import {cleanAbout,forPhone} from '../app/about.mjs';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'},fail=status=>new Response(null,{status,headers}),sumOk=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s),pieceOk=s=>typeof s==='string'&&/^p-[0-9a-f]{8}$/.test(s);
export const aboutLimits={bytes:1500000,batch:40,rows:3000,total:128*1048576,page:900000};
export function setupAbout(sql){
 sql.exec('CREATE TABLE IF NOT EXISTS about_rows (piece TEXT PRIMARY KEY, sum TEXT NOT NULL, body TEXT NOT NULL, seq INTEGER NOT NULL)');sql.exec('CREATE INDEX IF NOT EXISTS about_seq ON about_rows(seq)');
 // How far each phone has kept what it was given. It says so by asking for what comes after.
 sql.exec('CREATE TABLE IF NOT EXISTS about_seen (device TEXT PRIMARY KEY, seq INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS about_sum (one INTEGER PRIMARY KEY, seq INTEGER NOT NULL, rows INTEGER NOT NULL, bytes INTEGER NOT NULL)');sql.exec('INSERT OR IGNORE INTO about_sum VALUES (1,0,0,0)');
}
export async function abouts(lib,{req,pc,device,denied,mobiles}){
 if(Number(req.headers.get('content-length')||0)>aboutLimits.bytes)return fail(413);
 const text=await req.text();if(text.length>aboutLimits.bytes)return fail(413);let x;try{x=JSON.parse(text||'{}')}catch{return fail(400)}if(!x||typeof x!=='object')return fail(400);
 const {sql}=lib,all=(q,...a)=>sql.exec(q,...a).toArray(),one=(q,...a)=>all(q,...a)[0];
 if(x.put||x.drop||x.list){
   // Only the home PC knows the whole of it.
   if(!pc)return fail(403);const put=x.put??[],drop=x.drop??[];
   if(!Array.isArray(put)||put.length>aboutLimits.batch||!put.every(p=>pieceOk(p?.piece)&&sumOk(p.sum)&&p.about&&typeof p.about==='object')||!Array.isArray(drop)||drop.length>1000||!drop.every(pieceOk))return fail(400);
   if(denied())return fail(403);let full=false;
   lib.storage.transactionSync(()=>{
     const sum={...one('SELECT seq,rows,bytes FROM about_sum WHERE one=1')};
     for(const id of drop){const old=one('SELECT body FROM about_rows WHERE piece=?',id);if(!old)continue;sql.exec('DELETE FROM about_rows WHERE piece=?',id);sum.rows--;sum.bytes-=old.body.length}
     for(const {piece,sum:mark,about} of put){
       const old=one('SELECT sum,body FROM about_rows WHERE piece=?',piece);if(old?.sum===mark)continue;
       const body=JSON.stringify(forPhone(cleanAbout(about))),grow=body.length-(old?.body.length??0);if(sum.bytes+grow>aboutLimits.total||!old&&sum.rows>=aboutLimits.rows){full=true;break}
       sql.exec('INSERT OR REPLACE INTO about_rows VALUES (?,?,?,?)',piece,mark,body,++sum.seq);sum.bytes+=grow;if(!old)sum.rows++;
     }
     sql.exec('UPDATE about_sum SET seq=?,rows=?,bytes=? WHERE one=1',sum.seq,sum.rows,sum.bytes);
   });
   if(full)return fail(507);
   const seen=all('SELECT device,seq FROM about_seen').filter(s=>mobiles.includes(s.device)).map(s=>s.seq);
   return Response.json({phones:mobiles.length,have:all('SELECT piece,sum,seq FROM about_rows').map(r=>({piece:r.piece,sum:r.sum,got:seen.filter(s=>s>=r.seq).length}))},{headers});
 }
 if(!Number.isSafeInteger(x.since)||x.since<0)return fail(400);if(denied())return fail(403);
 const top=one('SELECT seq FROM about_sum WHERE one=1').seq,since=Math.min(x.since,top);
 // Only when it is news: the PC is told of every change here.
 if(mobiles.includes(device)&&one('SELECT seq FROM about_seen WHERE device=?',device)?.seq!==since)sql.exec('INSERT OR REPLACE INTO about_seen VALUES (?,?)',device,since);
 const rows=[];let size=0,seq=since,more=false;
 for(const {seq:n,size:s} of all('SELECT seq,length(body) AS size FROM about_rows WHERE seq>? ORDER BY seq',since)){if(size&&size+s>aboutLimits.page){more=true;break}const r=one('SELECT piece,body FROM about_rows WHERE seq=?',n);rows.push({piece:r.piece,about:JSON.parse(r.body)});size+=s;seq=n}
 return Response.json({rows,seq:more?seq:top,more},{headers});
}
