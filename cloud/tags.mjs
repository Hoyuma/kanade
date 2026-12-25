// Tags of the songs, one row for each "this song has this tag" and for each
// property of a tag. The newer row wins, so any number of devices can bring
// theirs and ask for what is new since last time.
import {factOk} from '../app/tag-facts.mjs';
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'},fail=status=>new Response(null,{status,headers});
export const tagLimits={bytes:131072,batch:500,rows:40000,page:1000,ahead:600000};
export const tagTimes={now:()=>Date.now()};
export function setupTags(sql){sql.exec('CREATE TABLE IF NOT EXISTS tag_facts (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL, who TEXT NOT NULL, seq INTEGER NOT NULL)');sql.exec('CREATE INDEX IF NOT EXISTS tag_seq ON tag_facts(seq)')}
export async function tags(lib,req,denied){
 if(Number(req.headers.get('content-length')||0)>tagLimits.bytes)return fail(413);
 const text=await req.text();if(text.length>tagLimits.bytes)return fail(413);let x;try{x=JSON.parse(text)}catch{return fail(400)}
 if(!Number.isSafeInteger(x?.since)||x.since<0||!Array.isArray(x.facts)||x.facts.length>tagLimits.batch||!x.facts.every(f=>Array.isArray(f)&&f.length===4&&factOk(f)))return fail(400);
 if(denied())return fail(403);
 const {sql}=lib,all=(q,...a)=>sql.exec(q,...a).toArray(),one=(q,...a)=>all(q,...a)[0],now=tagTimes.now(),row=r=>[r.key,JSON.parse(r.value),r.at,r.who];
 let full=false;
 lib.storage.transactionSync(()=>{
   let seq=one('SELECT coalesce(max(seq),0) AS n FROM tag_facts').n,count=one('SELECT count(*) AS n FROM tag_facts').n;
   for(let [k,v,at,by] of x.facts){
     // A clock that runs far ahead must not win for ever.
     if(at>now+tagLimits.ahead)at=now;
     const old=one('SELECT at,who FROM tag_facts WHERE key=?',k);if(old&&!(at>old.at||at===old.at&&by>old.who))continue;
     if(!old&&++count>tagLimits.rows){full=true;break}
     // A song that was erased from the cloud leaves nothing here either.
     if(k[0]==='s'&&one('SELECT 1 FROM erased WHERE song=?',k.split('/')[1]))continue;
     sql.exec('INSERT OR REPLACE INTO tag_facts VALUES (?,?,?,?,?)',k,JSON.stringify(v),at,by,++seq);
   }
 });
 if(full)return fail(507);
 const rows=all('SELECT * FROM tag_facts WHERE seq>? ORDER BY seq LIMIT ?',x.since,tagLimits.page+1),more=rows.length>tagLimits.page;if(more)rows.pop();
 return Response.json({rows:rows.map(row),now:x.facts.map(([k])=>one('SELECT * FROM tag_facts WHERE key=?',k)).filter(Boolean).map(row),seq:rows.at(-1)?.seq??x.since,more},{headers});
}
