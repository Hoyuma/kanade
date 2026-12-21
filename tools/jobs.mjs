import {isMusic} from '../app/asset.mjs';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {requestSpec,resultData,progress,requiresVersion,ensure,jobBase} from '../app/jobs.mjs';

const hash=buf=>createHash('sha256').update(buf).digest('hex');
const runner=fileURLToPath(new URL('./job_runner.py',import.meta.url));
async function python(task,bytes,update,signal){
 const child=spawn(process.env.KANADE_PYTHON||'python',['-X','utf8',runner],{
   stdio:['pipe','pipe','ignore'],windowsHide:true
 });
 const exit=new Promise(resolve=>{
   child.on('error',()=>resolve(-1));
   child.on('close',resolve);
 });
 child.stdin.on('error',()=>{});
 child.stdin.write(JSON.stringify({...task,size:bytes.length})+'\n');
 child.stdin.write(bytes);
 // Closing stdin requests a cooperative stop, including in the OMR subprocesses.
 signal.addEventListener('abort',()=>child.stdin.end(),{once:true});
 let result,reason;
 try{
   for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
     const event=JSON.parse(line);
     if(event.result)result=event.result;
     else if(event.error)reason=event.error;
     else update(progress(event));
   }
   if(await exit!==0||!result)throw Error(reason||'結の Python 環境を確認してください');
   return result;
 }finally{child.stdin.end()}
}

// The renderer supplies only a version reference. Always reopen both immutable
// files from the PC vault before executing, including after a restart.
export async function resolveTask(spec,remote,store,history){
 const m=(await store.list()).versions.find(m=>m.version===spec.version&&m.song===spec.song);
 ensure(m);
 const bytes=await store.read(m);
 const e=await history.get(spec.revision);
 requiresVersion(spec,m,e);
 ensure(await jobBase(e.score)===spec.base);
 ensure(spec.op!=='batch'||e.score.measures.every(m=>m.events.every(n=>!n.chord?.length)));
 if(remote){
   const heads=(await history.list(spec.version)).filter(r=>r.head);
   ensure(heads.length===1&&heads[0].id===spec.revision&&!heads[0].local);
 }
 const targets=spec.targets.map(t=>{
   const measure=e.score.measures[t.index];
   ensure(measure?.id===t.measure);
   return {...t,region:!isMusic(m.kind)&&measure.regions.length===1?measure.regions[0]:null};
 });
 return {bytes,task:{spec:{...spec,targets},xml:spec.op==='batch'?e.score.musicxml:undefined}};
}

export async function queue(store,home,history,run=python){
 const root=join(home,'Yui');
 await mkdir(root,{recursive:true,mode:0o700});
 const db=new DatabaseSync(join(root,'queue.sqlite'));
 db.exec("PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, version TEXT, spec TEXT, attempt INTEGER, remote INTEGER, state TEXT, info TEXT, digest TEXT)");
 const get=id=>db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
 const publicRow=r=>({spec:JSON.parse(r.spec),state:r.state,attempt:r.attempt,remote:!!r.remote,...JSON.parse(r.info)});
 const path=r=>join(root,r.id+'-'+r.attempt);
 const transition=(r,state,info,digest=null)=>db.prepare("UPDATE tasks SET state=?,info=?,digest=? WHERE id=? AND attempt=? AND state IN ('waiting','running')")
   .run(state,JSON.stringify(info),digest,r.id,r.attempt);
 for(const r of db.prepare("SELECT * FROM tasks WHERE state IN ('running','waiting')").all()){
   transition(r,'failed',{...JSON.parse(r.info),reason:'PC の実行が中断しました。原本から再試行できます'});
 }
 let current;
 async function pump(){
   if(current)return;
   const row=db.prepare("SELECT * FROM tasks WHERE state='waiting' ORDER BY rowid LIMIT 1").get();
   if(!row)return;
   const controller=new AbortController();
   current={id:row.id,controller};
   const active=()=>!controller.signal.aborted;
   let info={};
   try{
     const spec=JSON.parse(row.spec);
     const {task,bytes}=await resolveTask(spec,row.remote,store,history);
     if(!active())return;
     transition(row,'running',{stage:'結を起動中'});
     const data=await run(task,bytes,p=>{info=p;transition(row,'running',p)},controller.signal);
     if(!active())return;
     const result=resultData(data);
     const dir=path(row);
     await mkdir(dir,{mode:0o700});
     const {xml,...metadata}=result;
     for(const [name,body] of [['result.musicxml',xml],['report.json',JSON.stringify(metadata)]]){
       const file=join(dir,name);
       await writeFile(file,body,{flag:'wx',mode:0o600,flush:true});
       ensure(hash(await readFile(file))===hash(body));
     }
     if(active())transition(row,'done',{...info,stage:'要確認'},hash(JSON.stringify(result)));
   }catch(e){
     if(active())transition(row,'failed',{...info,reason:e.code?'PC の容量・保存状態を確認してください':e.message.slice(0,300)});
   }finally{current=null;setImmediate(pump)}
 }
 async function dispatch(pathname,data){
   const {id,attempt=1,remote=false}=data;
   if(pathname==='/vault/joblist')return db.prepare('SELECT * FROM tasks WHERE version=? ORDER BY rowid DESC').all(data.version).map(publicRow);
   ensure(typeof id==='string'&&Number.isSafeInteger(attempt)&&attempt>0&&typeof remote==='boolean');
   const row=get(id);
   if(row)ensure(!!row.remote===remote);
   if(pathname==='/vault/jobsubmit'){
     const spec=requestSpec(data.spec),json=JSON.stringify(spec);
     ensure(id===spec.id);
     if(row){
       ensure(row.spec===json);
       if(attempt===row.attempt)return publicRow(row);
       ensure(remote&&attempt>row.attempt&&row.state!=='running'&&row.state!=='waiting');
     }
     await resolveTask(spec,remote,store,history);
     if(!row)db.prepare("INSERT OR IGNORE INTO tasks VALUES (?,?,?,?,?,'waiting','{}',NULL)").run(id,spec.version,json,attempt,+remote);
     else db.prepare("UPDATE tasks SET state='waiting',info='{}',attempt=?,digest=NULL WHERE id=? AND attempt=?").run(attempt,id,row.attempt);
     const saved=get(id);
     ensure(saved.spec===json&&!!saved.remote===remote&&attempt===saved.attempt);
     setImmediate(pump);
     return publicRow(saved);
   }
   ensure(row?.attempt===attempt);
   if(pathname==='/vault/jobcancel'){
     transition(row,'cancelled',{});
     if(current?.id===id)current.controller.abort();
     return publicRow(get(id));
   }
   if(pathname==='/vault/jobretry'){
     ensure(!remote&&row.state==='failed');
     db.prepare("UPDATE tasks SET state='waiting',info='{}',attempt=attempt+1 WHERE id=?").run(id);
     setImmediate(pump);
     return publicRow(get(id));
   }
   ensure(pathname==='/vault/jobresult'&&row.state==='done');
   const result=resultData({xml:await readFile(join(path(row),'result.musicxml'),'utf8'),...JSON.parse(await readFile(join(path(row),'report.json'),'utf8'))});
   ensure(hash(JSON.stringify(result))===row.digest);
   return result;
 }
 return {dispatch,close:()=>db.close()};
}

let pending;
export async function localJobs(path,data,store,home,history){
 pending??=queue(store,home,history).catch(error=>{pending=null;throw error});
 return (await pending).dispatch(path,data);
}
