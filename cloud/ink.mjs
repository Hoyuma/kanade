// Writing on composed pieces, one row for each mark. A mark that was wiped
// leaves only the fact that it is gone. The newer row wins, as with the tags.
import {inkOk,later,markOf} from '../app/ink-facts.mjs';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'},fail=status=>new Response(null,{status,headers});
export const inkLimits={bytes:700000,batch:300,rows:50000,total:64*1048576,page:600000,ahead:600000},inkTimes={now:()=>Date.now()};
export function setupInk(sql){
 sql.exec('CREATE TABLE IF NOT EXISTS ink_facts (piece TEXT NOT NULL, id TEXT NOT NULL, mark TEXT, at INTEGER NOT NULL, who TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY(piece,id))');sql.exec('CREATE INDEX IF NOT EXISTS ink_seq ON ink_facts(seq)');
 // What there is of it all, so that it need not be counted each time.
 sql.exec('CREATE TABLE IF NOT EXISTS ink_sum (one INTEGER PRIMARY KEY, seq INTEGER NOT NULL, rows INTEGER NOT NULL, bytes INTEGER NOT NULL)');sql.exec('INSERT OR IGNORE INTO ink_sum VALUES (1,0,0,0)');
}
export async function ink(lib,req,denied){
 if(Number(req.headers.get('content-length')||0)>inkLimits.bytes)return fail(413);
 const text=await req.text();if(text.length>inkLimits.bytes)return fail(413);let x;try{x=JSON.parse(text)}catch{return fail(400)}
 if(!Number.isSafeInteger(x?.since)||x.since<0||!Array.isArray(x.facts)||x.facts.length>inkLimits.batch||!x.facts.every(inkOk))return fail(400);
 if(denied())return fail(403);
 const {sql}=lib,one=(q,...a)=>sql.exec(q,...a).toArray()[0],now=inkTimes.now(),own=new Set(),lost=[],row=r=>[r.piece,r.id,r.mark==null?null:JSON.parse(r.mark),r.at,r.who];
 const get=(p,i)=>one('SELECT * FROM ink_facts WHERE piece=? AND id=?',p,i);let full=false;
 lib.storage.transactionSync(()=>{
   const sum={...one('SELECT seq,rows,bytes FROM ink_sum WHERE one=1')};
   for(const [piece,id,mark,at,who] of x.facts){
     const old=get(piece,id);if(old&&old.at===at&&old.who===who){own.add(old.seq);continue}
     // A clock that runs far ahead must not win for ever.
     const when=at>now+inkLimits.ahead?now:at;
     if(old&&!later([when,who],[old.at,old.who])){lost.push([piece,id]);continue}
     const body=mark&&JSON.stringify(markOf(mark)),grow=(body?.length??0)-(old?.mark?.length??0);
     // Wiping is always possible, also when there is no room left.
     if(body&&(sum.bytes+grow>inkLimits.total||!old&&sum.rows>=inkLimits.rows)){full=true;break}
     sql.exec('INSERT OR REPLACE INTO ink_facts VALUES (?,?,?,?,?,?)',piece,id,body,when,who,++sum.seq);sum.bytes+=grow;if(!old)sum.rows++;
     if(when===at)own.add(sum.seq);
   }
   sql.exec('UPDATE ink_sum SET seq=?,rows=?,bytes=? WHERE one=1',sum.seq,sum.rows,sum.bytes);
 });
 // What was read so far is kept; the device tries the rest again later.
 if(full)return fail(507);
 const rows=[];let seq=x.since,size=0,more=false;
 for(const {seq:n,size:s} of sql.exec('SELECT seq,coalesce(length(mark),0)+200 AS size FROM ink_facts WHERE seq>? ORDER BY seq LIMIT 1001',x.since).toArray()){
   if(rows.length>=1000||size&&size+s>inkLimits.page){more=true;break}
   seq=n;if(own.has(n))continue;size+=s;rows.push(row(one('SELECT * FROM ink_facts WHERE seq=?',n)));
 }
 return Response.json({rows,now:lost.map(k=>row(get(...k))),seq,more},{headers});
}
