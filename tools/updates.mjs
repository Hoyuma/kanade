import {createHash} from 'node:crypto';
import {copyFile,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {clearAside} from './update-install.mjs';

const repo='Hoyuma/kanade';
const endpoint='https://api.github.com/repos/'+repo+'/releases?per_page=30';
// 30 releases with the longest notes GitHub takes (125,000 characters each).
const listing=16*1024*1024;
const version=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const sha=data=>createHash('sha256').update(data).digest('hex');
function compare(a,b){
 const v=a.split('.'),w=b.split('.');
 return v[0]-w[0]||v[1]-w[1]||v[2]-w[2];
}
function requireOk(ok){if(!ok)throw Error('配布情報を検証できません');}
export function latest(rows,current){
 requireOk(Array.isArray(rows)&&version.test(current));
 const releases=[];
 for(const row of rows){
   const v=row.tag_name?.slice(1);
   if(row.draft||!version.test(v)||row.tag_name!=='v'+v||compare(v,current)<=0)continue;
   const file='Kanade_'+v+'_x64-setup.exe';
   const url='https://github.com/'+repo+'/releases/download/v'+v+'/'+file;
   const asset=suffix=>row.assets?.find(a=>a.name===file+suffix&&a.state==='uploaded'&&a.browser_download_url===url+suffix);
   const exe=asset(''),hash=asset('.sha256');
   if(!exe||!hash)continue;
   requireOk(Number.isSafeInteger(exe.size)&&exe.size>0&&exe.size<=160*1024*1024&&/^sha256:[0-9a-f]{64}$/.test(exe.digest));
   releases.push({v,file,url,size:exe.size,hash:exe.digest.slice(7)});
 }
 return releases.sort((a,b)=>compare(b.v,a.v))[0];
}
// Give up when nothing arrives for a while, not because a slow line takes long.
const idle=30000;
async function get(url,limit,request,progress){
 const stop=new AbortController();let timer;
 const alive=()=>{clearTimeout(timer);timer=setTimeout(()=>stop.abort(Error('通信が途切れました')),idle)};
 alive();
 try{
 for(let i=0;i<4;i++){
   const response=await request(url,{signal:stop.signal,redirect:'manual',credentials:'omit',headers:{'User-Agent':'Kanade-Windows-Update'}});
   if([301,302,303,307,308].includes(response.status)){
     await response.body?.cancel();
     const target=new URL(response.headers.get('location'));
     requireOk(target.protocol==='https:'&&!target.username&&!target.password&&!target.port&&
       ['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(target.hostname));
     url=target.href;continue;
   }
   if(!response.ok)throw Error('配布元が応答しません');
   requireOk(Number(response.headers.get('content-length'))<=limit);
   const chunks=[];let total=0;
   for await(const chunk of response.body){
     alive();total+=chunk.length;requireOk(total<=limit);chunks.push(chunk);progress?.(total);
   }
   return Buffer.concat(chunks);
 }
 throw Error('転送先を確認してください');
 }finally{clearTimeout(timer)}
}
export async function checkRelease(current,wanted,request=fetch,progress){
 const release=latest(JSON.parse(await get(endpoint,listing,request)),current);
 if(!wanted)return {available:release?.v||null};
 requireOk(release&&release.v===wanted);
 const {file,url,size,hash}=release;
 const sum=(await get(url+'.sha256',512,request)).toString('ascii').trim();
 requireOk(sum===hash+'  '+file);
 progress?.(0,size);
 const data=await get(url,size,request,got=>progress?.(got,size));
 if(data.length!==size)throw Error('通信が途切れました');
 requireOk(sha(data)===hash);
 return {file,data,hash};
}
const why=e=>e.code==='ENOSPC'?'空き容量が足りません。':
 e.message==='配布情報を検証できません'?'届いたファイルが公式の配布物と一致しないため、実行しませんでした。':
 ['EACCES','EPERM','EBUSY','UNKNOWN'].includes(e.code)?'更新の準備のファイルを書き込めないか、Windows に止められました。':
 'ダウンロードできませんでした。通信を確認してください。';
/** One update at a time. The page only says which version it was shown and
 *  "go on": the source, the file, its arguments and the folder are fixed here. */
export function updater({current,home,root,node=process.execPath,helper,request=fetch,working=()=>[],close=()=>{},launch=spawn,env=process.env,pids=[process.ppid,process.pid]}){
 let now={state:'idle'},ready=null;
 const outcome=join(home,'result.json');
 const last=async()=>{try{return JSON.parse(await readFile(outcome,'utf8'))}catch{return null}};
 const fail=(reason,version)=>{ready=null;now={state:'failed',version,reason:reason+'今の版のまま使えます。'}};
 async function download(version){
   try{
     const got=await checkRelease(current,version,request,(done,size)=>{now={state:'downloading',version,done,size}});
     now={state:'checking',version};
     await rm(home,{recursive:true,force:true,maxRetries:5,retryDelay:300});await mkdir(home,{recursive:true});
     const path=join(home,got.file);
     await writeFile(path,got.data,{flag:'wx'});
     // Keep the mark of a file from the internet. Windows decides what to make of it.
     if(process.platform==='win32')await writeFile(path+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n');
     requireOk(sha(await readFile(path))===got.hash);
     ready={version,hash:got.hash};now={state:'ready',version};
   }catch(e){fail(why(e),version)}
 }
 return {
   async state(){
     const done=await last();
     // The helper gave up while this 奏 was still open.
     if(now.state==='closing'&&done&&!done.ok){ready=null;now={state:'failed',version:done.version,reason:done.reason}}
     return {...now,current,working:working(),last:done};
   },
   seen:()=>rm(outcome,{force:true}),
   check:()=>checkRelease(current,'',request),
   start(version,force){
     requireOk(/^\d/.test(version)&&typeof version==='string');
     if(['downloading','checking','closing'].includes(now.state))return;
     if(!force&&working().length)return;
     if(ready?.version===version&&now.state==='ready')return;
     now={state:'downloading',version,done:0,size:0};download(version);
   },
   async apply(force){
     if(now.state!=='ready'||!ready||!force&&working().length)return;
     const {version,hash}=ready;now={state:'closing',version};
     try{
       await rm(outcome,{force:true});
       // The helper must not run from the folder that is about to be replaced.
       const run=join(home,'run');await mkdir(run,{recursive:true});
       await copyFile(node,join(run,'node.exe'));await copyFile(helper,join(run,'update-install.mjs'));
       await new Promise((ok,no)=>{
         const child=launch(join(run,'node.exe'),[join(run,'update-install.mjs'),root,version,current,hash,...pids.map(String)],
           {cwd:home,detached:true,stdio:'ignore',env});
         child.once('error',no);child.once('spawn',()=>{child.unref();ok()});
       });
       close();
     }catch(e){fail(why(e),version)}
   }
 };
}
// Taken before the settings of this run are filled in, for the 奏 that opens next.
const env={...process.env};
let own;
async function mine(working){
 if(own)return own;
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url)));
 return own??=updater({current:version,root,env,working,home:updateHome(env),helper:fileURLToPath(new URL('./update-install.mjs',import.meta.url)),
   // desktop/src/main.rs closes the window on this line.
   close:()=>console.log('closing')});
}
const updateHome=env=>env.KANADE_TEST_PORT?join(env.KANADE_VAULT,'Update'):join(env.LOCALAPPDATA||tmpdir(),'Kanade','Update');
export async function windowsUpdate(step,data,working){
 if(process.env.KANADE_PACKAGED!=='1'||process.platform!=='win32')return {development:true};
 const u=await mine(working),force=data.endsWith('!'),version=force?data.slice(0,-1):data;
 if(step==='check')return u.check();
 if(step==='seen')await u.seen();
 if(step==='start')u.start(version,force);
 if(step==='apply')await u.apply(force);
 return u.state();
}
/** At startup: files set aside by an update that were in use then, and what the
 *  helper left. Whatever is still in use stays for the next time. */
export async function tidy(){
 if(process.env.KANADE_PACKAGED!=='1'||process.platform!=='win32')return;
 await clearAside(fileURLToPath(new URL('../',import.meta.url)));
 const home=updateHome(env),kept=await readFile(join(home,'result.json'),'utf8').catch(()=>'');
 // Kept only when neither version could be put in place and the setup is still needed.
 if(!/"keep":true/.test(kept))for(const name of await readdir(home).catch(()=>[]))
   if(name!=='result.json')await rm(join(home,name),{recursive:true,force:true,maxRetries:5,retryDelay:400}).catch(()=>{});
}
