import {post,cloud,desktop,signedIn,cloudList,savePC,retrieve,acknowledge} from './sync.mjs';
import {ensure,progress,maxResult} from './jobs.mjs';
import {io,transferKey} from './storage.mjs';

export async function jobApi(remote,op,data={},id=''){
 const body=JSON.stringify(data);
 const response=remote?await cloud('job'+op+(id?'/'+id:''),body):await post('/vault/job'+op,body);
 return response.json();
}
const active=new Map();
let timer,busy=false;
export const listening=()=>!!timer;

// The PC session explicitly opts in. No refresh token, device secret or local file
// path is stored by the queue. Server-side processing survives a closed PC tab.
export function listen(enabled,notice,db){
 clearInterval(timer);timer=null;
 if(!enabled)return;
 ensure(desktop()&&signedIn());
 const tick=async()=>{
   if(!signedIn()){listen(false);notice('結の依頼受信を停止しました');return}
   if(busy)return;
   busy=true;
   try{
     const summary=await receiveJobs(db);
     if(summary)notice(summary);
   }catch{
     listen(false);
     notice('結の受信を停止しました。再ログインと接続を確認してください。');
   }finally{busy=false}
 };
 timer=setInterval(tick,15000);
 tick();
}

export async function receiveJobs(db){
 ensure(desktop()&&signedIn());
 const jobs=await jobApi(true,'list');
 for(const [id,body] of active){
   if(!jobs.some(row=>row.spec.id===id&&row.attempt===body.attempt)){
     await jobApi(false,'cancel',body);
     active.delete(id);
   }
 }
 if(!jobs.length)return '';
 const assets=await cloudList();
 let done=0,waiting=0;
 for(const {spec,attempt} of jobs){
   const {id,version}=spec;
   const body={id,attempt,remote:true};
   const m=assets.find(m=>m.version===version&&m.song===spec.song&&m.hash===spec.hash);
   try{
     ensure(m);
     const permit=async()=>{
       const known=await io(db,(s,f,t)=>t.get(transferKey(m)));
       ensure(listening()&&signedIn()&&(!known||known.allowed));
     };
     await permit();
     if(!active.has(id)){
       const {mirror}=await import('./editions.mjs');
       await savePC(m,await retrieve(m));
       await permit();
       if(!m.saved)await acknowledge({...m,pc:true,allowed:true,accepted:true});
       await mirror({...m,saved:true,allowed:true,pc:true,accepted:true},permit);
     }
     const heads=(await (await cloud('editions/'+version)).json()).filter(e=>e.head);
     if(heads.length!==1||heads[0].id!==spec.revision||heads[0].deleted){
       if(active.has(id))await jobApi(false,'cancel',body);
       await jobApi(true,'fail',{attempt,reason:'編集元の版が古いか競合しています。確認して新しく依頼してください。'},id);
       active.delete(id);continue;
     }
     await jobApi(true,'claim',{attempt},id);
     await permit();
     const task=await jobApi(false,'submit',{...body,spec});
     active.set(id,body);
     const report={attempt,...progress(task)};
     if(task.state==='done'){
       const result=await jobApi(false,'result',body);
       await permit();
       const data={...report,result};
       if(new Blob([JSON.stringify(data)]).size>maxResult){
         await jobApi(true,'fail',{attempt,reason:'結果が 4 MiB を超えました。PC の保管庫から XML を開いてください。'},id);
       }else{
         await jobApi(true,'done',data,id);
         done++;
       }
       active.delete(id);
     }else if(task.state==='failed'||task.state==='cancelled'){
       await jobApi(true,'fail',report,id);
       active.delete(id);
     }else await jobApi(true,'progress',report,id);
   }catch{waiting++}
 }
 return done?'結の結果を '+done+' 件返しました':waiting?'結の依頼 '+waiting+' 件は PC 保存・通信の再試行待ちです':'';
}
