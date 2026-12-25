import {isMusic} from '../app/asset.mjs';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {tmpdir} from 'node:os';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {requestSpec,resultData,progress,requiresVersion,ensure,checkScore,checkHead,safeMessage} from '../app/jobs.mjs';

const hash=buf=>createHash('sha256').update(buf).digest('hex');
const runner=fileURLToPath(new URL('./job_runner.py',import.meta.url));
async function python(task,bytes,update,signal){
 // A cancelled converter can keep a log open until the worker exits.
 // Own the per-attempt directory in the parent and retry cleanup after exit.
 const temp=await mkdtemp(join(tmpdir(),'kanade-worker-'));
 try{
   signal.throwIfAborted();
   return await runWorker(task,bytes,update,signal,temp);
 }finally{await rm(temp,{recursive:true,force:true,maxRetries:10,retryDelay:100})}
}
async function runWorker(task,bytes,update,signal,temp){
 const child=spawn(process.env.KANADE_PYTHON||'python',['-X','utf8',runner],{
   stdio:['pipe','pipe','ignore'],windowsHide:true,
   // Keep the harness FIFO shared even when the OMR scratch directory changes.
   env:{...process.env,QWEN_MODEL_LOCK_DIR:process.env.QWEN_MODEL_LOCK_DIR||join(tmpdir(),'qwen-local-harness'),TEMP:temp,TMP:temp,TMPDIR:temp}
 });
 const exit=new Promise(resolve=>{
   child.on('error',()=>resolve(-1));
   child.on('close',resolve);
 });
 child.stdin.on('error',()=>{});
 child.stdin.write(JSON.stringify({...task,size:bytes.length})+'\n');
 child.stdin.write(bytes);
 // Closing stdin requests a cooperative stop, including in the OMR subprocesses.
 const cancel=()=>{
   child.stdin.end();
   const timer=setTimeout(()=>child.kill(),4000);
   timer.unref();
   exit.then(()=>clearTimeout(timer));
 };
 signal.addEventListener('abort',cancel,{once:true});
 let result,reason;
 try{
   for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
     let event;
     try{event=JSON.parse(line)}catch{continue}
     if(!event||typeof event!=='object')continue;
     if(event.result)result=event.result;
     else if(event.error)reason=event.error;
     else update(event);
   }
   if(await exit!==0||!result)throw Error(reason||'結の Python 環境を確認してください');
   return result;
 }finally{signal.removeEventListener('abort',cancel);child.stdin.end();await exit}
}

// The renderer supplies only a version reference. Always reopen both immutable
// files from the PC vault before executing, including after a restart.
export async function resolveTask(spec,remote,store,history){
 const m=(await store.list()).versions.find(m=>m.version===spec.version&&m.song===spec.song);
 ensure(m);
 const bytes=await store.read(m);
 const e=await history.get(spec.revision);
 requiresVersion(spec,m,e);
 await checkScore(spec,e.score);
 if(remote)await checkHead(spec,await history.list(spec.version,true),r=>history.get(r.id));
 const targets=spec.targets.map(t=>{
   const measure=e.score.measures[t.index];
   ensure(measure?.id===t.measure);
   return {...t,region:!isMusic(m.kind)&&measure.regions.length===1?measure.regions[0]:null};
 });
 return {bytes,task:{spec:{...spec,targets},xml:spec.op==='batch'?e.score.musicxml:undefined}};
}

let busy=false;
export const working=()=>busy?['結の処理']:[];
export async function queue(store,home,history,run=python){
 const root=join(home,'Yui');
 await mkdir(root,{recursive:true,mode:0o700});
 const db=new DatabaseSync(join(root,'queue.sqlite'));
 db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, version TEXT, spec TEXT, attempt INTEGER, remote INTEGER, state TEXT, info TEXT, digest TEXT); CREATE TABLE IF NOT EXISTS task_times (id TEXT PRIMARY KEY, at INTEGER)");
 // Keep the worker lock on a dedicated file. The OS releases it even after
 // a crash. Other servers can still list, cancel or enqueue in queue.sqlite.
 const worker=new DatabaseSync(join(root,'runner.sqlite'));
 const get=id=>db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
 const timeOf=id=>db.prepare('SELECT at FROM task_times WHERE id=?').get(id)?.at;
 const publicRow=r=>{const at=timeOf(r.id);return {spec:JSON.parse(r.spec),state:r.state,attempt:r.attempt,remote:!!r.remote,...JSON.parse(r.info),...(at?{at}:{})}};
 const path=r=>join(root,r.id+'-'+r.attempt);
 const transition=(r,state,info,digest=null)=>db.prepare("UPDATE tasks SET state=?,info=?,digest=? WHERE id=? AND attempt=? AND state IN ('waiting','running')")
   .run(state,JSON.stringify(info),digest,r.id,r.attempt);
 const interrupted=r=>transition(r,'failed',{...JSON.parse(r.info),reason:'PC の実行が中断しました。原本から再試行できます'});
 function claim(){
   worker.exec('BEGIN IMMEDIATE');
   try{
     db.exec('BEGIN IMMEDIATE');
     for(const r of db.prepare("SELECT * FROM tasks WHERE state='running'").all())interrupted(r);
     const row=db.prepare("UPDATE tasks SET state='running' WHERE id=(SELECT id FROM tasks WHERE state='waiting' ORDER BY rowid LIMIT 1) RETURNING *").get();
     db.exec('COMMIT');
     if(!row)worker.exec('ROLLBACK');
     return row;
   }catch(e){
     try{db.exec('ROLLBACK')}catch{} // BEGIN itself may have failed.
     worker.exec('ROLLBACK');
     throw e;
   }
 }
 let current,closed=false;
 async function pump(){
   if(closed)return;
   if(current){
     if(get(current.row.id)?.state!=='running')current.controller.abort();
     return;
   }
   let row;
   try{row=claim()}catch{return}
   if(!row)return;
   const controller=new AbortController();
   current={row,controller};busy=true;
   if(process.env.KANADE_DESKTOP==='1')console.log('processing');
   const active=()=>!controller.signal.aborted;
   let info={};
   try{
     const spec=JSON.parse(row.spec);
     const {task,bytes}=await resolveTask(spec,row.remote,store,history);
     if(!active())return;
     if(!transition(row,'running',{stage:'結を起動中'}).changes)return;
     const update=p=>{
       if(!active())return;
       try{info=progress(p)}catch{return}
       if(!transition(row,'running',info).changes)controller.abort();
     };
     // The real worker owns a bounded cancellation path. Keep the queue
     // lock until its processes exit and its temporary files are gone.
     const work=run(task,bytes,update,controller.signal);
     const data=run===python?await work:await Promise.race([work,
       new Promise(resolve=>controller.signal.addEventListener('abort',()=>resolve(null),{once:true}))]);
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
     if(active())transition(row,'failed',{...info,reason:e.code?'PC の容量・保存状態を確認してください':safeMessage(e.message.slice(0,300))});
   }finally{
     current=null;busy=false;
     if(process.env.KANADE_DESKTOP==='1')console.log('idle');
     if(!closed){worker.exec('ROLLBACK');setImmediate(pump)}
   }
 }
 async function dispatch(pathname,data){
   const {id,attempt=1,remote=false}=data;
   if(pathname==='/vault/joblist')return db.prepare('SELECT * FROM tasks WHERE version=? ORDER BY rowid DESC').all(data.version).map(publicRow);
   // Everything this PC was asked to do, for the overview and for sharing.
   if(pathname==='/vault/jobsummary')return db.prepare('SELECT * FROM tasks ORDER BY rowid DESC LIMIT 2000').all().map(publicRow);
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
     if(!row){
       db.prepare("INSERT OR IGNORE INTO tasks VALUES (?,?,?,?,?,'waiting','{}',NULL)").run(id,spec.version,json,attempt,+remote);
       db.prepare('INSERT OR IGNORE INTO task_times VALUES (?,?)').run(id,Date.now());
     }else db.prepare("UPDATE tasks SET state='waiting',info='{}',attempt=?,digest=NULL WHERE id=? AND attempt=?").run(attempt,id,row.attempt);
     const saved=get(id);
     ensure(saved.spec===json&&!!saved.remote===remote&&attempt===saved.attempt);
     setImmediate(pump);
     return publicRow(saved);
   }
   ensure(row?.attempt===attempt);
   if(pathname==='/vault/jobcancel'){
     transition(row,'cancelled',{});
     if(current?.row.id===id)current.controller.abort();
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
   if(result.assessment&&data.readerVersion!==2)throw Error('照合記録に対応した奏に更新してください。');
   return result;
 }
 const timer=setInterval(pump,1500);timer.unref();setImmediate(pump);
 return {dispatch,close:()=>{
   closed=true;clearInterval(timer);
   if(current){interrupted(current.row);current.controller.abort()}
   worker.close();db.close();
 }};
}

let pending;
export async function localJobs(path,data,store,home,history){
 pending??=queue(store,home,history).catch(error=>{pending=null;throw error});
 return (await pending).dispatch(path,data);
}
