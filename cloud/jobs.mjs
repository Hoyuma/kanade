import {requestSpec,progress,resultData,requiresVersion,maxResult,ensure} from '../app/jobs.mjs';

const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
const fail=status=>new Response(null,{status,headers});
const json=data=>Response.json(data,{headers});
const decode=row=>({spec:JSON.parse(row.spec),attempt:row.attempt,state:row.state,...JSON.parse(row.info)});
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');

// No expiry on queued requests. A claim belongs to one PC and one attempt only.
export async function jobs({req,pc,device,denied,op,version,sql,bucket,prefix}){
 const args=(query,...params)=>sql.exec(query,...params);
 const one=(...params)=>args(...params).toArray()[0];
 args('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, version TEXT, spec TEXT, state TEXT, attempt INTEGER, owner TEXT, info TEXT, digest TEXT)');
 if(op==='joblist'){
   if(!version&&!pc)return fail(403);
   const rows=version?args('SELECT * FROM jobs WHERE version=? ORDER BY rowid DESC',version):
     args("SELECT * FROM jobs WHERE state IN ('waiting','running') AND (owner IS NULL OR owner=?) ORDER BY rowid",device);
   return json(Array.from(rows,decode));
 }
 if(!version)return fail(404);
 const load=()=>one('SELECT * FROM jobs WHERE id=?',version);
 const key=d=>prefix+'jobs/'+d;
 if(op==='jobresult'){
   const row=load();
   if(row?.state!=='done')return fail(409);
   const stored=await bucket.get(key(row.digest));
   if(denied())return fail(403);
   if(!stored)return fail(503);
   const bytes=await stored.arrayBuffer();
   if(await sha(bytes)!==row.digest||denied())return fail(503);
   return new Response(bytes,{headers});
 }
 const limit=op==='jobdone'?maxResult:65536;
 const length=Number(req.headers.get('content-length'));
 if(!length||length>limit)return fail(413);
 try{
   const value=await req.json();
   if(denied())return fail(403);
   if(op==='jobsubmit'){
     const spec=requestSpec(value);
     ensure(spec.id===version);
     const row=load(),data=JSON.stringify(spec);
     if(row){ensure(row.spec===data);return json(decode(row))}
     const file=one('SELECT * FROM uploads WHERE version=? AND accepted=1',spec.version);
     const revision=one('SELECT * FROM edits WHERE id=? AND version=?',spec.revision,spec.version);
     requiresVersion(spec,JSON.parse(file.metadata),revision);
     ensure(revision.head);
     args("INSERT INTO jobs VALUES (?,?,?,'waiting',1,NULL,'{}',NULL)",version,spec.version,data);
   }else{
     const row=load();
     ensure(row&&value.attempt===row.attempt);
     if(op==='jobcancel'){
       ensure(row.state!=='done');
       args("UPDATE jobs SET state='cancelled' WHERE id=?",version);
     }else if(op==='jobretry'){
       ensure(row.state==='failed');
       args("UPDATE jobs SET state='waiting',attempt=attempt+1,owner=NULL,info='{}' WHERE id=?",version);
     }else{
       if(!pc||row.owner&&row.owner!==device)return fail(403);
       ensure(row.state==='running'||(op==='jobclaim'||op==='jobfail')&&row.state==='waiting');
       const spec=JSON.parse(row.spec);
       const current=()=>one('SELECT * FROM edits WHERE version=? AND head=1',spec.version);
       const ready=()=>{
         const r=current();
         ensure(r?.id===spec.revision&&r.saved&&!r.deleted&&one('SELECT count(*) n FROM edits WHERE version=? AND head=1',spec.version).n===1&&
           one('SELECT saved FROM uploads WHERE version=?',spec.version)?.saved);
       };
       if(op==='jobclaim'){
         ready();
         args("UPDATE jobs SET state='running',owner=? WHERE id=?",device,version);
       }else if(op==='jobprogress'||op==='jobfail'){
         args('UPDATE jobs SET state=?,info=? WHERE id=?',op==='jobfail'?'failed':'running',JSON.stringify(progress(value)),version);
       }else if(op==='jobdone'){
         ready();
         const bytes=new TextEncoder().encode(JSON.stringify(resultData(value.result)));
         const digest=await sha(bytes);
         await bucket.put(key(digest),bytes,{sha256:digest});
         if(denied())return fail(403);
         ready();
         const latest=load();
         ensure(latest.state==='running'&&latest.attempt===row.attempt&&latest.owner===device);
         args("UPDATE jobs SET state='done',digest=?,info=? WHERE id=?",digest,JSON.stringify(progress(value)),version);
       }else return fail(404);
     }
   }
   return json(decode(load()));
 }catch{return fail(409)}
}
