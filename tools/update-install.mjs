// Runs from a copy outside the installation while 奏 is closed: keep a copy of
// this version, run the verified setup, check what it left, and open 奏 again.
// If anything is wrong the copy goes back, so there is always one that works.
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {copyFile,mkdir,readFile,readdir,rename,rm,stat,writeFile} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
const sha=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const aside='.kanade-old',app='kanade-desktop.exe';
async function walk(root,at=''){
 const out=[];
 for(const e of await readdir(join(root,at),{withFileTypes:true})){
   const name=at?at+'/'+e.name:e.name;
   if(e.isDirectory())out.push(...await walk(root,name));
   else if(e.isFile()&&!name.endsWith(aside))out.push(name);
 }
 return out;
}
export async function clearAside(dir){
 for(const name of await readdir(dir).catch(()=>[]))if(name.endsWith(aside))await rm(join(dir,name),{force:true}).catch(()=>{});
}
/** Every file of the new version, against the list that was packed with it. */
export async function installed(root,version){
 try{
   const runtime=join(root,'runtime');
   if(JSON.parse(await readFile(join(runtime,'package.json'),'utf8')).version!==version)return false;
   const list=JSON.parse(await readFile(join(runtime,'files.json'),'utf8').catch(e=>{if(e.code==='ENOENT')return '{}';throw e}));
   for(const [name,hash] of Object.entries(list))if(await sha(join(runtime,name))!==hash)return false;
   await stat(join(runtime,'node.exe'));await stat(join(root,app));
   return true;
 }catch{return false}
}
// Windows does not overwrite a program in use, but it can be renamed. The AI
// apps keep our node.exe open for as long as they run.
async function put(from,to){
 await mkdir(dirname(to),{recursive:true});
 try{await copyFile(from,to)}catch(e){
   if(!['EBUSY','EPERM','EACCES','ETXTBSY','UNKNOWN'].includes(e.code))throw e;
   await rename(to,to+'.'+Date.now()+aside);await copyFile(from,to);
 }
}
async function copyAll(from,to){for(const name of await walk(from))await put(join(from,name),join(to,name))}
async function restore(from,to){
 for(const name of await walk(from)){
   const same=await sha(join(to,name)).then(async h=>h===await sha(join(from,name)),()=>false);
   if(!same)await put(join(from,name),join(to,name));
 }
}
const alive=pid=>{try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}};
async function gone(pids,limit){
 for(const end=Date.now()+limit;pids.some(alive);await pause(200))if(Date.now()>end)return false;
 return true;
}
/** /P shows only a progress window, /UPDATE replaces in place. /D is last and unquoted, as NSIS wants. */
export const setupArguments=root=>['/P','/UPDATE','/D='+root];
const runSetup=(file,root)=>new Promise((ok,no)=>{
 const c=spawn(file,setupArguments(root),{stdio:'ignore',windowsVerbatimArguments:true});
 c.once('error',no);c.once('close',ok);
});
const openApp=root=>new Promise((ok,no)=>{
 const c=spawn(join(root,app),[],{cwd:root,detached:true,stdio:'ignore'});
 c.once('error',no);c.once('spawn',()=>{c.unref();ok()});
});
const show=file=>new Promise(ok=>{
 const c=spawn(join(process.env.SystemRoot||'C:\\Windows','explorer.exe'),['/select,',file],{detached:true,stdio:'ignore'});
 c.once('error',ok);c.once('spawn',()=>{c.unref();ok()});
});
export async function install({home,root,version,from,hash,pids=[]},{setup=runSetup,open=openApp,reveal=show,limit=30000}={}){
 root=resolve(root);
 const file=join(home,'Kanade_'+version+'_x64-setup.exe'),kept=join(home,'before');
 const report=async(ok,reason,keep)=>{
   const temp=join(home,'result.new');
   await writeFile(temp,JSON.stringify({ok,version,from,...(reason?{reason}:{}),...(keep?{keep}:{})}));await rename(temp,join(home,'result.json'));
   return {ok,reason};
 };
 if(!/^\d+\.\d+\.\d+$/.test(version)||!/^[0-9a-f]{64}$/.test(hash))throw Error('更新の指定を確認してください');
 // Still open: leave it alone. Its window shows this.
 if(!await gone(pids,limit))return report(false,'奏を閉じられなかったため、更新していません。奏を閉じて開き直し、もう一度「更新する」を押してください。');
 let reason='',result,touched=false;
 try{
   if(await sha(file)!==hash)throw Error('保存したインストーラーが公式の配布物と一致しないため、実行しませんでした。');
   await rm(kept,{recursive:true,force:true});
   await copyAll(root,kept).catch(()=>{throw Error('今の版の控えを作れませんでした。空き容量を確認してください。')});
   let code;
   touched=true;
   try{code=await setup(file,root)}catch{throw Error('インストーラーを開始できませんでした。Windows に止められた可能性があります。')}
   if(code!==0)reason='インストールが中止されました（番号 '+code+'）。';
   else if(!await installed(root,version))reason='一部のファイルを入れ替えられませんでした。';
 }catch(e){reason=e.message}
 if(reason){
   try{
     if(touched)await restore(kept,root);
     result=await report(false,reason+'今の版のまま使えます。もう一度「更新する」を押してください。');
   }catch{
     result=await report(false,reason+'前の版にも戻せませんでした。開いたフォルダーの '+basename(file)+' を実行してください。楽譜や曲は残っています。',true);
     await reveal(file);
   }
 }else result=await report(true);
 try{await open(root)}catch{await reveal(file)}
 return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [root,version,from,hash,...pids]=process.argv.slice(2);
 await install({home:dirname(dirname(fileURLToPath(import.meta.url))),root,version,from,hash,pids:pids.map(Number)});
}
