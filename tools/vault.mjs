import {composeApi,working as composing} from './compose-api.mjs';
import {history as generations} from './history.mjs';
import {windowsUpdate} from './updates.mjs';
import {diagnostics,unreached} from './desktop-settings.mjs';
import {chooseRole,loadRole,shown,useOrigin,pieceHome} from './role.mjs';
import {quietApi} from './quiet.mjs';
import {openNotebook} from './notebook.mjs';
import {aiApi} from './ai.mjs';
import {muse} from './muse.mjs';
import {localJobs,working as reading} from './jobs.mjs';
import {listPractice,readTake,savePracticeEntry} from './practice.mjs';
import {createHash} from 'node:crypto';
import {open,readFile,mkdir,mkdtemp,rename,readdir,stat,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {asset,identify,same,chunkSize} from '../app/asset.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const home=process.env.KANADE_VAULT||join(process.env.LOCALAPPDATA||homedir(),'Kanade','Vault');
const folder=m=>hash(JSON.stringify([m.song,m.version]));
async function durable(path,bytes){
 const f=await open(path,'wx',0o600);
 try{await f.writeFile(bytes);await f.sync()}finally{await f.close()}
}

export function vault(root=home){
 async function info(dir){
   return asset(JSON.parse(await readFile(join(dir,'version.json'),'utf8')));
 }
 async function read(input){
   const m=asset(input),dir=join(root,folder(m));
   if(!same(await info(dir),m))throw Error('異なる原本です');
   const bytes=await readFile(join(dir,'original.'+m.kind));
   if(bytes.length!==m.size||hash(bytes)!==m.hash)throw Error('保管庫の原本を確認してください');
   return bytes;
 }
 async function save(input,bytes){
   const m=asset(input);
   if(bytes.length!==m.size||hash(bytes)!==m.hash||await identify(new Blob([bytes]))!==m.kind)
     throw Error('原本が一致しません');
   await mkdir(root,{recursive:true,mode:0o700});
   const dest=join(root,folder(m));
   try{await info(dest)}catch(error){
     if(error.code!=='ENOENT')throw error;
     // A crash leaves a recoverable staging directory, never a published partial version.
     const tmp=await mkdtemp(join(root,'.incoming-'));
     try{
       await durable(join(tmp,'original.'+m.kind),bytes);
       await durable(join(tmp,'version.json'),JSON.stringify(m,null,2));
       if(hash(await readFile(join(tmp,'original.'+m.kind)))!==m.hash)throw Error('検証に失敗しました');
       try{await rename(tmp,dest)}catch(e){
         // A concurrent writer may have committed this version. Never replace it.
         if(!same(await info(dest),m))throw e;
       }
     }finally{await rm(tmp,{recursive:true,force:true}).catch(()=>{})}
   }
   await read(m);
   return info(dest);
 }
 async function list(){
   let entries;
   try{entries=await readdir(root,{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return {versions:[],skipped:[]};throw e}
   const versions=[],skipped=[];
   for(const e of entries){
     if(!e.isDirectory()||!/^([0-9a-f]{64})$/.test(e.name))continue;
     // One unreadable folder must not hide the rest of the vault during recovery. Leave it untouched.
     try{
       const m=await info(join(root,e.name));
       if(folder(m)!==e.name)throw Error();
       versions.push(m);
     }catch{skipped.push(e.name)}
   }
   return {versions,skipped};
 }
 async function stamp(m){
   const dir=join(root,folder(m));
   if(!same(await info(dir),m))throw Error('異なる原本です');
   const s=await stat(join(dir,'original.'+m.kind),{bigint:true});
   return [s.ino,s.size,s.ctimeNs,s.mtimeNs].join(':');
 }
 return {save,read,list,stamp};
}

const store=vault(),history=generations(home,store);
export async function body(req,max){
 const length=Number(req.headers['content-length']||0);
 if(!Number.isSafeInteger(length)||length<0||length>max)throw Error();
 const parts=[];let n=0;
 for await(const data of req){n+=data.length;if(n>max)throw Error();parts.push(data)}
 return Buffer.concat(parts,n);
}
// What closing 奏 would cut off, in the user's words.
// Only transfers of content count, not the regular questions to the cloud. One
// is a run of short requests, so it lasts a little beyond each of them.
export const transfer=/^\/api\/(?:(?:sound\/)?(?:begin|part|finish)|get|publish|edition|jobresult)\//;
let relaying=0,relayed=-Infinity;
const working=()=>[...reading(),...composing(),...(relaying||performance.now()-relayed<2000?['クラウドとの同期']:[])];
const away=()=>{try{return loadRole().role==='travel'}catch{return false}};
export async function localApi(req,res,origin){
 res.setHeader('cache-control','no-store');
 res.setHeader('x-content-type-options','nosniff');
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-kanade']!=='1')return res.writeHead(403).end();
 try{
   if(/^\/vault\/update-(check|state|seen|start|apply)$/.test(req.url)){
     // Only a version ("0.1.2"), and "!" to go on although work is running.
     const step=req.url.slice(14),data=(await body(req,64)).toString();
     if(!(step==='start'?/^\d{1,6}\.\d{1,6}\.\d{1,6}!?$/:step==='apply'?/^!?$/:/^$/).test(data))return res.writeHead(400).end();
     res.setHeader('content-type','application/json');
     return res.end(JSON.stringify(await windowsUpdate(step,data,working)));
   }
   if(/^\/vault\/(quiet|quiet-state|show)$/.test(req.url)){
     res.setHeader('content-type','application/json');
     return res.end(JSON.stringify(quietApi(req.url,JSON.parse((await body(req,65536)).toString()||'{}'),pieceHome())));
   }
   if(req.url==='/vault/desktop'){
     res.setHeader('content-type','application/json');
     return res.end(JSON.stringify(diagnostics()));
   }
   if(req.url==='/vault/role'){
     const x=JSON.parse((await body(req,2048)).toString()||'{}');
     res.setHeader('content-type','application/json');
     try{const now=Object.keys(x).length?chooseRole(x):loadRole();useOrigin();return res.end(JSON.stringify(shown(now)))}
     catch(e){return res.end(JSON.stringify({role:'unknown',error:e.message}))}
   }
   if(req.url.startsWith('/api/')){
     if(!process.env.KANADE_CLOUD)return res.writeHead(503).end('NO_CLOUD');
     // Only a fixed administrator-configured destination, with no redirects or cookies.
     const target=new URL(process.env.KANADE_CLOUD);
     if(target.protocol!=='https:'&&!(target.protocol==='http:'&&target.hostname==='127.0.0.1'))throw Error();
     if(!/^\/api\/[a-z0-9_-]+(?:\/[a-zA-Z0-9_-]+){0,2}$/.test(req.url))throw Error();
     const receiver=req.url==='/api/joblisten'&&process.env.KANADE_DESKTOP==='1',news=req.url==='/api/newslisten';
     const headers={authorization:req.headers.authorization||'','x-device':req.headers['x-device']||''};
     // Tells the cloud which computer this is. The page never sees it.
     try{headers['x-kanade-pc']=loadRole().mark}catch{}
     let payload=await body(req,/^\/api\/(publish|pieceoffer)\//.test(req.url)?4*chunkSize:chunkSize);
     // One outstanding, cancellable request per window. The Node clock owns
     // the next read even when the WebView throttles timers while minimized.
     if(receiver){
       headers['x-kanade-receiving']='1';
       if(payload.toString()==='wait')await new Promise(resolve=>{
         const delay=setTimeout(resolve,8000);
         res.once('close',()=>{clearTimeout(delay);resolve()});
       });
       if(res.destroyed)return;
       payload=Buffer.from('{}');
     }
     // What has changed? The page says how long to wait before asking (app/pace.mjs).
     if(news){
       headers['x-kanade-receiving']='1';const ms=Math.min(86400000,Number(payload.toString())||0);
       if(ms>0)await new Promise(resolve=>{const delay=setTimeout(resolve,ms);res.once('close',()=>{clearTimeout(delay);resolve()})});
       if(res.destroyed)return;payload=Buffer.from('{}');
     }
     if(transfer.test(req.url)){relaying++;res.once('close',()=>{relaying--;relayed=performance.now()})}
     const reply=await fetch(target.origin+(receiver?'/api/joblist':news?'/api/news':req.url),{method:'POST',body:payload,headers,redirect:'error',signal:AbortSignal.timeout(90000)}).catch(e=>e);
     if(reply instanceof Error)return res.writeHead(503).end(unreached(reply));
     return res.writeHead(reply.status,{'content-type':'application/octet-stream'}).end(Buffer.from(await reply.arrayBuffer()));
   }
   if(req.url.startsWith('/vault/job'))return res.end(JSON.stringify(await localJobs(req.url,JSON.parse((await body(req,65536)).toString()),store,home,history)));
   if(req.url==='/vault/notebook'){
      const {id}=JSON.parse((await body(req,256)).toString());
      if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id)||typeof id!=='string')return res.writeHead(400).end();
      res.setHeader('content-type','application/json');
      return res.end(JSON.stringify({opened:await openNotebook(home,id)}));
    }
   if(req.url==='/vault/ai'||req.url==='/vault/ai-page'){
     res.setHeader('content-type','application/json');
     return res.end(JSON.stringify(await aiApi(req.url,await body(req,12*chunkSize),home)));
   }
   if(req.url==='/vault/compose-pdf')return composeApi(req.url,await body(req,97*1024*1024),res);
   if(/^\/vault\/compose(-sound|-kit)?$/.test(req.url))return composeApi(req.url,await body(req,32*1024*1024),res);
   if(req.url==='/vault/muse')return res.end(JSON.stringify(await muse(home,JSON.parse((await body(req,24*1024*1024)).toString()))));
   if(req.url==='/vault/rescue'){
     // Explicit opt-in only. A rescue is self-contained and can never be
     // mistaken for confirmation of the configured external backup.
     const data=JSON.parse((await body(req,12*chunkSize+256)).toString());
     const e=data.revision??data;
     if(data.recognized!==undefined&&typeof data.recognized!=='string')throw Error();
     if(e.deleted||e.parents?.length!==0)throw Error();
     const m=(await store.list()).versions.find(x=>x.song===e.song&&x.version===e.version&&x.hash===e.hash);
     if(!m)throw Error();
     const root=join(home,'Rescue'),copy=vault(root);
     const target=generations(root,copy,join(root,'Backup'));
     try{
       await copy.save(m,await store.read(m));
       return res.end(JSON.stringify(await target.save(e,true,false,{recognized:data.recognized?Buffer.from(data.recognized):await history.adopted(e).catch(error=>{if(away())return undefined;throw error}),copy:away()})));
     }finally{target.close()}
   }
   if(req.url==='/vault/edition'){
     const {revision,local,automatic,recognized}=JSON.parse((await body(req,12*chunkSize+256)).toString());
     if(recognized!==undefined&&typeof recognized!=='string')throw Error();
     return res.end(JSON.stringify(await history.save(revision,local===true,automatic===true,{recognized:recognized?Buffer.from(recognized):undefined,copy:away()})));
   }
   if(req.url==='/vault/recognition'){
     const {song,hash}=JSON.parse((await body(req,2048)).toString());
     return res.end(await history.recognition(song,hash));
   }
   if(req.url==='/vault/history'){
     const {id,version,backup,related}=JSON.parse((await body(req,2048)).toString());
     return res.end(JSON.stringify(id?await history.get(id,backup===true):await history.list(version,related===true)));
   }
   if(req.url==='/vault/practice'){
     const data=await body(req,25*1024*1024),length=data.readUInt32BE();
     if(length>512*1024||length>data.length-4)throw Error();
     const row=JSON.parse(data.subarray(4,length+4).toString());
     return res.end(await savePracticeEntry(home,row,data.subarray(length+4)));
   }
   if(req.url==='/vault/practice-list'||req.url==='/vault/take'){
     const {song,id}=JSON.parse((await body(req,2048)).toString());
     return res.end(req.url==='/vault/take'?await readTake(home,song,id):JSON.stringify(await listPractice(home,song)));
   }
   if(req.url==='/vault/list')return res.end(JSON.stringify(await store.list()));
   if(req.url==='/vault/save'){
     const data=await body(req,24*chunkSize+32768);
     const length=data.readUInt32BE();
     if(length>32764)throw Error();
     const meta=JSON.parse(data.subarray(4,4+length).toString());
     const saved=await store.save(meta,data.subarray(4+length));
     await history.backupOriginal(saved);
     return res.end(JSON.stringify(saved));
   }
   const data=JSON.parse((await body(req,32768)).toString());
   if(req.url==='/vault/read')return res.end(await store.read(data));
   return res.writeHead(404).end();
 }catch(e){
   // An answer that has begun cannot be replaced; a second one would end the server.
   if(res.headersSent)return res.destroy();
   if(e?.museStatus===422)return res.writeHead(422).end('MUSE_ROUTE');
   if(e?.editionDamaged)return res.writeHead(500).end('EDITION_DAMAGED');
   return res.writeHead(e?.jobStatus===409?409:e?.backupFailed?507:e?.missingRecognition?424:503).end();
 }
}
