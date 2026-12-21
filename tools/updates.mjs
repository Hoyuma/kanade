import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';

const repo='Hoyuma/kanade';
const endpoint='https://api.github.com/repos/'+repo+'/releases?per_page=30';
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
async function get(url,limit,request){
 const signal=AbortSignal.timeout(limit>2e6?120000:20000);
 for(let i=0;i<4;i++){
   const response=await request(url,{signal,redirect:'manual',credentials:'omit',headers:{'User-Agent':'Kanade-Windows-Update'}});
   if([301,302,303,307,308].includes(response.status)){
     await response.body?.cancel();
     const target=new URL(response.headers.get('location'));
     requireOk(target.protocol==='https:'&&!target.username&&!target.password&&!target.port&&
       ['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(target.hostname));
     url=target.href;continue;
   }
   requireOk(response.ok&&Number(response.headers.get('content-length'))<=limit);
   const chunks=[];let total=0;
   for await(const chunk of response.body){
     total+=chunk.length;requireOk(total<=limit);chunks.push(chunk);
   }
   return Buffer.concat(chunks);
 }
 throw Error('転送先を確認してください');
}
export async function checkRelease(current,wanted,request=fetch){
 const release=latest(JSON.parse(await get(endpoint,2000000,request)),current);
 if(!wanted)return {available:release?.v||null};
 requireOk(release&&release.v===wanted);
 const {file,url,size,hash}=release;
 const sum=(await get(url+'.sha256',512,request)).toString('ascii').trim();
 requireOk(sum===hash+'  '+file);
 const data=await get(url,size,request);
 requireOk(data.length===size&&sha(data)===hash);
 return {file,data,hash};
}
let busy=false;
export async function windowsUpdate(wanted){
 if(process.env.KANADE_PACKAGED!=='1'||process.platform!=='win32')return {development:true};
 requireOk(!busy);busy=true;
 try{
   const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url)));
   const result=await checkRelease(version,wanted);
   if(!wanted)return result;
   const path=join(await mkdtemp(join(tmpdir(),'Kanade-')),result.file);
   await writeFile(path,result.data,{flag:'wx'});
   await writeFile(path+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n');
   requireOk(sha(await readFile(path))===result.hash);
   // No execution of downloaded software. Let the user close Kanade and
   // launch the verified installer interactively with Windows protections.
   await new Promise((ok,fail)=>{
     const child=execFile(join(process.env.SystemRoot,'explorer.exe'),['/select,',path],{windowsHide:true});
     child.once('error',fail);child.once('spawn',ok);
   });
   return {file:result.file,hash:result.hash,path};
 }finally{busy=false}
}
