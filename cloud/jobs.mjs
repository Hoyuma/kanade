import {requestSpec,progress,resultData,requiresVersion,maxResult,ensure,checkScore,checkHead} from '../app/jobs.mjs';
import {draftBytes,sharedDraft} from '../app/draft-share.mjs';
import {readEdition} from './editions.mjs';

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
 args('CREATE TABLE IF NOT EXISTS job_drafts (job TEXT, rev TEXT, data TEXT, PRIMARY KEY(job,rev))');
 const key=d=>prefix+'jobs/'+d;
 args('CREATE TABLE IF NOT EXISTS job_cleanup (object TEXT PRIMARY KEY, after_ms INTEGER)');
 async function discard(object){
   if(one('SELECT 1 FROM jobs WHERE digest=?',object))return;
   try{await bucket.delete(key(object))}catch{return}
   args('DELETE FROM job_cleanup WHERE object=?',object);
 }
 if(op==='jobhealth'||op==='joblist'&&pc&&!version&&req.headers.get('x-kanade-receiving')==='1'){
   args('CREATE TABLE IF NOT EXISTS receiver (slot INTEGER PRIMARY KEY, seen INTEGER NOT NULL)');
   if(op==='jobhealth')return json({last:one('SELECT seen FROM receiver WHERE slot=1')?.seen??null,now:Date.now()});
   args('INSERT OR REPLACE INTO receiver VALUES (1,?)',Date.now());
 }
 if(op==='jobsummary'){
   const rows=args('SELECT j.version,j.state FROM jobs j JOIN (SELECT version,max(rowid) AS last FROM jobs GROUP BY version) recent ON j.rowid=recent.last');
   return json(Array.from(rows));
 }
 if(op==='joblist'){
   if(!version&&!pc)return fail(403);
   for(const {object} of args('SELECT object FROM job_cleanup WHERE after_ms<? LIMIT 4',Date.now()).toArray())await discard(object);
   if(denied())return fail(403);
   const rows=version?args('SELECT * FROM jobs WHERE version=? ORDER BY rowid DESC',version):
     args("SELECT * FROM jobs WHERE state IN ('waiting','running') AND (owner IS NULL OR owner=?) ORDER BY rowid",device);
   return json(Array.from(rows,decode));
 }
 if(!version)return fail(404);
 const load=()=>one('SELECT * FROM jobs WHERE id=?',version);
 const heads=spec=>args('SELECT id,version,hash,head,deleted FROM edits WHERE song=? AND head=1',spec.song).toArray();
 const read=id=>readEdition({sql,bucket,prefix},id).catch(()=>{throw Object.assign(Error(),{unavailable:true})});
 async function current(spec){
   for(let i=0;i<3;i++){
     const head=await checkHead(spec,heads(spec),r=>read(r.id));
     ensure(!denied());
     const latest=heads(spec);
     if(latest.length===1&&latest[0].id===head.id)return;
   }
   throw Object.assign(Error(),{unavailable:true});
 }
 if(op==='jobresult'){
   const row=load();
   if(row?.state!=='done')return fail(409);
   const stored=await bucket.get(key(row.digest));
   if(denied())return fail(403);
   if(!stored)return fail(503);
   const bytes=await stored.arrayBuffer();
   if(await sha(bytes)!==row.digest.split('/').at(-1)||denied()||load()?.digest!==row.digest)return fail(503);
   try{
     const result=resultData(JSON.parse(new TextDecoder().decode(bytes)));
     if(result.assessment){
       if(!(Number(req.headers.get('content-length'))<=65536))return fail(413);
       const reader=await req.json();
       if(reader.readerVersion!==2)return fail(426);
       if(reader.attempt!==row.attempt||denied()||load()?.digest!==row.digest)return fail(409);
     }
     return json(result);
   }catch{return fail(409)}
 }
 const limit=op==='jobdone'?maxResult:op==='jobdraftput'?draftBytes+1024:65536;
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
     if(!file)return fail(425);
     const revision=one('SELECT * FROM edits WHERE id=? AND version=?',spec.revision,spec.version);
     requiresVersion(spec,JSON.parse(file.metadata),revision);
     await checkScore(spec,(await read(spec.revision)).score);
     await current(spec);
     if(load()){ensure(load().spec===data);return json(decode(load()))}
     args("INSERT INTO jobs VALUES (?,?,?,'waiting',1,NULL,'{}',NULL)",version,spec.version,data);
   }else{
     const row=load();
     ensure(row&&value.attempt===row.attempt);
     if(['jobdraftput','jobdraftlist','jobdraftget'].includes(op)){
       const spec=JSON.parse(row.spec);
       ensure(value.reader===1&&row.state==='done'&&spec.op==='transcribe'&&spec.base===value.base&&
         row.digest.split('/').at(-1)===value.resultHash);
       const put=op==='jobdraftput';
       const data=put?JSON.stringify(sharedDraft(value.draft)):null;
       const rev=put?await sha(new TextEncoder().encode(data)):value.rev;
       // Validate the one live music head and recheck the attempt after R2.
       await current(spec);
       const latest=load();
       ensure(!denied()&&latest?.state==='done'&&latest.attempt===row.attempt&&latest.digest===row.digest);
       if(op==='jobdraftlist')return json(args('SELECT rev FROM job_drafts WHERE job=? ORDER BY rowid DESC',version).toArray());
       ensure(typeof rev==='string'&&/^[0-9a-f]{64}$/.test(rev));
       const found=one('SELECT data FROM job_drafts WHERE job=? AND rev=?',version,rev);
       if(!put){ensure(found);return json({rev,draft:JSON.parse(found.data)})}
       if(found)ensure(found.data===data);
       else{
         if(one('SELECT COUNT(*) AS total FROM job_drafts WHERE job=?',version).total>=64)return fail(413);
         args('INSERT INTO job_drafts VALUES(?,?,?)',version,rev,data);
       }
       return json({rev});
     }
     if(op==='jobdiscard'){
       ensure(row.state==='done');
       args('DELETE FROM job_drafts WHERE job=?',version);
       args("UPDATE jobs SET state='removed',digest=NULL WHERE id=?",version);
       if(!one('SELECT 1 FROM jobs WHERE digest=?',row.digest)){
         args('INSERT OR REPLACE INTO job_cleanup VALUES(?,0)',row.digest);
         await discard(row.digest);
       }
     }else if(op==='jobcancel'){
       ensure(row.state!=='done');
       args("UPDATE jobs SET state='cancelled' WHERE id=?",version);
     }else if(op==='jobretry'){
       ensure(row.state==='failed');
       args("UPDATE jobs SET state='waiting',attempt=attempt+1,owner=NULL,info='{}' WHERE id=?",version);
     }else{
       if(!pc)return fail(403);
       if(row.owner&&row.owner!==device)return fail(409);
       ensure(row.state==='running'||(op==='jobclaim'||op==='jobfail')&&row.state==='waiting');
       const spec=JSON.parse(row.spec);
       const ready=async()=>{
         await current(spec);
         const r=one('SELECT * FROM edits WHERE id=? AND version=?',spec.revision,spec.version);
         const latest=load();
         ensure(!denied()&&r?.saved&&!r.deleted&&one('SELECT saved FROM uploads WHERE version=?',spec.version)?.saved&&
           latest.attempt===row.attempt&&(!latest.owner||latest.owner===device)&&
           (latest.state==='running'||op==='jobclaim'&&latest.state==='waiting'));
       };
       if(op==='jobclaim'){
         await ready();
         args("UPDATE jobs SET state='running',owner=? WHERE id=?",device,version);
         return json({...decode(load()),readerVersion:2});
       }else if(op==='jobprogress'||op==='jobfail'){
         args('UPDATE jobs SET state=?,info=? WHERE id=?',op==='jobfail'?'failed':'running',JSON.stringify(progress(value)),version);
       }else if(op==='jobdone'){
         await ready();
         const bytes=new TextEncoder().encode(JSON.stringify(resultData(value.result)));
         const digest=await sha(bytes);
         const object=crypto.randomUUID()+'/'+digest;
         const info=JSON.stringify(progress(value));
         // Each writer owns one object, even for identical MusicXML. A failed
         // upload or a late cancellation can never remove another job's result.
         args('INSERT INTO job_cleanup VALUES(?,?)',object,Date.now()+86400000);
         try{
           try{await bucket.put(key(object),bytes,{sha256:digest})}
           catch{throw Object.assign(Error(),{unavailable:true})}
           await ready();
           args("UPDATE jobs SET state='done',digest=?,info=? WHERE id=?",object,info,version);
           args('DELETE FROM job_cleanup WHERE object=?',object);
         }catch(error){await discard(object);throw error}
       }else return fail(404);
     }
   }
   return json(decode(load()));
 }catch(error){return fail(error?.unavailable?503:409)}
}
