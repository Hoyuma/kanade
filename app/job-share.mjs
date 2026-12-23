// Requests made on this PC never reach the cloud queue. Copy their record, and the
// newest result, so that the other devices see the same history. Only songs whose
// original and edits the user already allowed to sync are ever sent.
import {desktop,signedIn,onLogout} from './sync.mjs';
import {jobApi} from './job-client.mjs';
import {io,transferKey} from './storage.mjs';
import {draftKey} from './editions.mjs';
import {maxResult,progress,resultData} from './jobs.mjs';

const refused=new Map();
let busy=false;
onLogout(()=>refused.clear());
const key=id=>['job-shared',id];
/** What has to be sent, newest request first: [{row,m,result}]. */
export function sharePlan(rows,versions,sent){
 const seen=new Set(),out=[];
 for(const row of rows){
   const {id,version}=row.spec,m=versions.get(version);
   if(row.remote||!m)continue;
   const result=row.state==='done'&&!seen.has(version);
   if(row.state==='done')seen.add(version);
   const mark=[row.attempt,row.state,row.count??0,row.stage??'',result?'r':''].join('/');
   if(sent.get(id)!==mark)out.push({row,m,result,mark});
 }
 return out;
}
export async function shareJobs(db,items,originals,wake=()=>{}){
 if(busy||!db||!desktop()||!signedIn())return 0;
 busy=true;
 let done=0;
 try{
   const rows=(await jobApi(false,'summary')).filter(r=>!r.remote),versions=new Map(),sent=new Map();
   for(const x of items)for(const m of originals.list(x)){
     if(!m.allowed||!m.accepted||!rows.some(r=>r.spec.version===m.version))continue;
     const [asset,draft]=await Promise.all([transferKey(m),draftKey(m)].map(k=>io(db,(s,f,t)=>t.get(k))));
     if(asset?.allowed&&draft?.grant&&!draft.deleted)versions.set(m.version,m);
   }
   for(const row of rows){const id=row.spec.id;sent.set(id,(refused.get(id)?.until>Date.now()?refused.get(id).mark:null)??await io(db,(s,f,t)=>t.get(key(id))))}
   for(const {row,m,result,mark} of sharePlan(rows,versions,sent).slice(0,6)){
     if(!signedIn())break;
     const {spec,attempt,state,at}=row,body={spec,attempt,state,...(at?{at}:{}),...progress(row)};
     try{
       if(result){
         const data=resultData(await jobApi(false,'result',{id:spec.id,attempt,remote:false}));
         if(new Blob([JSON.stringify({...body,result:data})]).size<=maxResult)body.result=data;
       }
       // The permission may have been taken back while the result was read.
       if(!(await io(db,(s,f,t)=>t.get(transferKey(m))))?.allowed)continue;
       await jobApi(true,'share',body,spec.id);
       await io(db,(s,f,t)=>t.put(mark,key(spec.id)));done++;
     }catch(e){
       // An older cloud, or a song it does not hold yet: ask again later.
       if([400,403,404,409,413,425].includes(e.status)||e.jobStatus)refused.set(spec.id,{mark,until:Date.now()+600000});else break;
     }
   }
 }catch{/* offline: the next turn tries again */}
 finally{busy=false}
 if(done)wake();
 return done;
}
