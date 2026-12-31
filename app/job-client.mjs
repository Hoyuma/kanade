import {post,cloud,host,signedIn,onLogout,cloudList,localList,savePC,retrieve,acknowledge} from './sync.mjs';
import {same} from './asset.mjs';
import {index,fetchEdition,mirror} from './editions.mjs';
import {ensure,progress,maxResult,checkHead,resultData} from './jobs.mjs';
import {io,transferKey} from './storage.mjs';
import {onNews,poke} from './pace.mjs';

/** When this device last changed something about the requests in the cloud. */
export let changedAt=0;
export async function jobApi(remote,op,data={},id=''){
 const body=JSON.stringify(op==='result'?{...data,readerVersion:2}:data);
 const response=remote?await cloud('job'+op+(id?'/'+id:''),body):await post('/vault/job'+op,body);

 if(remote&&!['summary','list','health','result','draftlist'].includes(op))changedAt=Date.now();
 return response.json();
}
const active=new Map();
let timer,busy=false,run=0,controller,windows=false;
export function useWindowsReceiver(){windows=true}
export let lastPoll=0;
export const inbox=new Map();
let wake;
export function pollNow(){wake?.()}
export const listening=()=>!!timer;
export let receivingStatus='';
onLogout(()=>{listen(false);active.clear();inbox.clear()});

// A rebooted server may have marked a job interrupted before the PC could
// report that fact. Keep the cloud attempt counter authoritative.
export async function retryRemote(row){
 const {id,version}=row.spec;
 const remote=(await jobApi(true,'list',{},version)).find(r=>r.spec.id===id);
 ensure(remote&&remote.attempt===row.attempt&&row.state==='failed');
 if(remote.state==='running')await jobApi(true,'fail',{attempt:row.attempt,...progress(row)},id);
 else ensure(remote.state==='failed');
 return jobApi(true,'retry',{attempt:row.attempt},id);
}

// The PC session explicitly opts in. No refresh token, device secret or local file
// path is stored by the queue. Server-side processing survives a closed PC tab.
export function listen(enabled,notice,db){
 const generation=++run;
 receivingStatus='';
 if(timer!==true)clearInterval(timer);
 timer=null;lastPoll=0;
 controller?.abort();controller=null;wake=null;
 if(!enabled)return;
 ensure(host()&&signedIn());
 const tick=async rows=>{
   if(generation!==run)return;
   if(!signedIn()){listen(false);notice('結の依頼受信を停止しました');return}
   if(busy)return;
   busy=true;
   try{
     if(rows instanceof Error)throw rows;
     const summary=await receiveJobs(db,generation,rows);
     if(generation===run){
       if(summary&&summary!==receivingStatus)notice(summary);
       receivingStatus=summary;
     }
   }catch(error){
     if(generation!==run)return;
     const message=!signedIn()?'受信を停止しました。ログインと端末の許可を確認してください。':
       error.status===403?'遠隔受信には PC 端末の許可が必要です。':'結の受信を再試行します。接続を確認してください。';
     if(message!==receivingStatus)notice(message);
     receivingStatus=message;
   }finally{busy=false}
 };
 if(windows){
   // Asked for only when the cloud says that something about the requests changed, and
   // steadily while one of them is being worked on here.
   timer=true;
   const off=onNews(['jobs'],async()=>{
     if(generation!==run||!signedIn())return off();
     let rows;
     try{rows=await (await cloud('joblisten','now')).json()}
     catch(e){
       if(generation!==run)return off();
       if([401,403].includes(e.status)){
         off();listen(false);
         receivingStatus='受信を停止しました。ログインと PC 権限を確認してください。';
         notice(receivingStatus);return;
       }
       await tick(e);return 60000;
     }
     await tick(rows);return active.size?15000:inbox.size?60000:undefined;
   });
   controller={abort:off};wake=()=>poke('jobs');poke('jobs');
   return;
 }
 wake=()=>tick();timer=setInterval(tick,10000);
 tick();
}

export async function receiveJobs(db,generation=run,rows){
 ensure(host()&&signedIn());
 const jobs=rows??await jobApi(true,'list');
 if(generation!==run||!signedIn())return '';
 ensure(Array.isArray(jobs));
 lastPoll=Date.now();inbox.clear();
 for(const row of jobs)inbox.set(row.spec.id,{song:row.spec.song,stage:row.stage||'PC 保存を確認中'});
 for(const [id,body] of active){
   if(!jobs.some(row=>row.spec.id===id&&row.attempt===body.attempt)){
     try{await jobApi(false,'cancel',body)}catch(error){if(error.status!==409)throw error}
     active.delete(id);
   }
 }
 if(!jobs.length)return '';
 // While 結 works on what was taken before, only this PC is asked. The songs, the
 // permissions and the claim are looked at again when it ends, and every five minutes.
 if(jobs.every(r=>{const a=active.get(r.spec.id);return a?.attempt===r.attempt&&Date.now()-a.checked<300000})){
   let still=true;
   for(const {spec,attempt} of jobs){
     if(generation!==run||!listening()||!signedIn())return '';
     const task=await jobApi(false,'submit',{id:spec.id,attempt,remote:true,spec});
     if(['done','failed','cancelled'].includes(task.state)){still=false;break}
     inbox.set(spec.id,{song:spec.song,stage:task.stage||'結で処理中'});
     const report={attempt,...progress(task)},mark=JSON.stringify(report),known=active.get(spec.id);
     if(known.told!==mark){await jobApi(true,'progress',report,spec.id);known.told=mark}
   }
   if(still)return '';
 }
 const assets=await cloudList();
 let done=0,waiting=0,blocked=0;
 for(const {spec,attempt} of jobs){
   if(generation!==run||!listening()||!signedIn())break;
   const {id,version}=spec;
   const body={id,attempt,remote:true};
   const m=assets.find(m=>m.version===version&&m.song===spec.song&&m.hash===spec.hash);
   try{
     ensure(m);
     const permit=async()=>{
       const known=await io(db,(s,f,t)=>t.get(transferKey(m)));
       if(generation!==run||!listening()||!signedIn())throw Error('受信を停止しました。');
       if(await io(db,(s,f,t)=>t.get(['trash',m.song]))||known&&!known.allowed)throw Object.assign(Error('受信の許可を確認してください。'),{blocked:true});
     };
     await permit();
     const head=await checkHead(spec,await index(m),r=>fetchEdition(m,r));
     if(!active.has(id)){
       const present=(await localList()).versions.some(item=>same(item,m));
       if(!present||!m.saved)await savePC(m,await retrieve(m,present));
       await permit();
       if(!m.saved)await acknowledge({...m,pc:true,allowed:true,accepted:true});
     }
     if(active.get(id)?.head!==head.id){
       await mirror({...m,saved:true,allowed:true,pc:true,accepted:true},permit);
     }
     await permit();
     const claimed=await jobApi(true,'claim',{attempt},id);
     await permit();
     const task=await jobApi(false,'submit',{...body,spec});
     active.set(id,{...body,head:head.id,told:active.get(id)?.told,checked:Date.now()});
     inbox.set(id,{song:m.song,stage:task.stage||'結で処理中'});
     const report={attempt,...progress(task)};
     if(task.state==='done'){
       const result=resultData(await jobApi(false,'result',body));
       await permit();
       const data={...report,result};
       if(result.assessment&&claimed?.readerVersion!==2){
         await jobApi(true,'fail',{attempt,reason:'照合記録に対応するクラウドへの更新が必要です。全件は PC の受信結果にあります。'},id);
       }else if(new Blob([JSON.stringify(data)]).size>maxResult){
         await jobApi(true,'fail',{attempt,reason:'結果が 4 MiB を超え、依頼全体を転送できません。PC の結の依頼一覧で全件を確認してください。'},id);
       }else{
         await jobApi(true,'done',data,id);
         done++;
       }
       active.delete(id);
     }else if(task.state==='failed'||task.state==='cancelled'){
       await jobApi(true,'fail',report,id);
       active.delete(id);
     }else{
       // Said again only when there is something new to say.
       const mark=JSON.stringify(report),known=active.get(id);
       if(known.told!==mark){await jobApi(true,'progress',report,id);known.told=mark}
     }
   }catch(error){
     if(!signedIn()||run!==generation)break;
     if(error.blocked||error.status===403){
       inbox.set(id,{song:spec.song,stage:'原本の同期許可待ち'});blocked++;continue
     }
     inbox.set(id,{song:spec.song,stage:error.message||'再試行待ち'});
     if(error.jobStatus===409||[400,409,413,422].includes(error.status)){
       try{
         if(active.has(id))await jobApi(false,'cancel',body);
         await jobApi(true,'fail',{attempt,reason:'対象小節・編集元・結果を照合できません。版と対象を確認し、新しく依頼してください。'},id);
         active.delete(id);
       }catch{waiting++}
     }else waiting++;
   }
 }
 return [done?'結の結果を '+done+' 件返しました。':'',
   blocked?blocked+' 件は受信許可待ちです。PC の端末登録と「保存と同期」で原本の同期許可を確認してください。':'',
   waiting?waiting+' 件は PC 保存・通信の再試行待ちです。':''].filter(Boolean).join(' ');
}
