// Called only behind the loopback origin / X-Kanade checks in vault.mjs.
// The browser never supplies a file path, command line or executable.
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile,readdir,stat,rm} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {spawn} from 'node:child_process';

const hash=data=>createHash('sha256').update(data).digest('hex');
const limit=4*1024**2;
const binary=()=>{
 const path=process.env.KANADE_MUSESCORE||join(process.env.ProgramFiles||'C:\\Program Files','MuseScore 4','bin','MuseScore4.exe');
 if(!isAbsolute(path))throw Error('MuseScore の絶対パスが必要です');
 return path;
};
// Studio can emit many warnings even for a successful conversion. Only
// its exit status and the verified destination file are used here.
const convert=(file,to)=>new Promise((resolve,reject)=>{
 const proc=spawn(binary(),['-o',to,file],{windowsHide:true,timeout:120000,stdio:'ignore'});
 proc.once('error',reject);
 proc.once('close',(code,signal)=>{
   if(code===0)resolve();
   else reject(Error(signal?'MuseScore の変換が中断されました':'MuseScore の変換に失敗しました'));
 });
});
function valid(xml){
 if(typeof xml!=='string'||Buffer.byteLength(xml)>limit||!/<score-partwise[\s>]/.test(xml)||
    /<!ENTITY|<!\[|<image[\s>]|<credit-image[\s>]|\x00|<\?xml-stylesheet/i.test(xml)||
    /<!DOCTYPE/i.test(xml.replace(/<!DOCTYPE\s+score-partwise\s+PUBLIC\s+"[^"]+"\s+"https?:\/\/www.musicxml.org\/dtds\/partwise.dtd"\s*>/i,'')))
   throw Error('受け渡しできない XML です');
}
async function fromStudio(file,dest){
 await convert(file,dest);
 if((await stat(dest)).size>limit)throw Error('戻り XML が 4 MiB を超えました。MuseScore から別途保存してください');
 const xml=await readFile(dest,'utf8');
 valid(xml);
 return xml;
}
export async function muse(home,{song,mode,xml,edition}){
 if(typeof song!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(song))throw Error('曲 ID が不正です');
 const folder=join(home,'MuseScore',hash(song));
 if(mode==='status'){
   let dirs;
   try{dirs=await readdir(folder)}catch(e){if(e.code==='ENOENT')return [];throw e}
   const result=[];
   for(const id of dirs.sort().reverse()){
     if(!/^\d{13}-[a-zA-Z0-9]{6}$/.test(id))continue;
     try{
       const item=JSON.parse(await readFile(join(folder,id,'version.json'),'utf8'));
       if(item.song===song&&item.edition===id)result.push(item);
     }catch{/* A failed or interrupted conversion isn't a usable edition. */}
   }
   return result;
 }
 if(mode==='save'||mode==='make'){
   valid(xml);
   await mkdir(folder,{recursive:true,mode:0o700});
   const dir=await mkdtemp(join(folder,Date.now()+'-'));
   const path=join(dir,'score.musicxml');
   await writeFile(path,xml,{flag:'wx',mode:0o600});
   const digest=hash(xml);
   if(hash(await readFile(path))!==digest)throw Error('書き込みを確認できません');
   let baseline;
   if(mode==='make'){
     const out=join(dir,'score.mscz');
     await convert(path,out);
     if(!(await stat(out)).size)throw Error('変換失敗');
     baseline=hash(await fromStudio(out,join(dir,'baseline.musicxml')));
   }
   const item={song,hash:digest,edition:dir.slice(folder.length+1),mscz:mode==='make',baseline};
   await writeFile(join(dir,'version.json'),JSON.stringify(item,null,2),{flag:'wx',mode:0o600});
   return item;
 }
 if(typeof edition!=='string'||!/^\d{13}-[a-zA-Z0-9]{6}$/.test(edition))throw Error('版 ID を確認してください');
 const dir=join(folder,edition),file=join(dir,'score.mscz');
 const item=JSON.parse(await readFile(join(dir,'version.json'),'utf8'));
 if(item.song!==song||item.edition!==edition||!item.mscz||
    hash(await readFile(join(dir,'score.musicxml')))!==item.hash||!(await stat(file)).size)throw Error('生成元を確認できません');
 if(mode==='open'){
   await new Promise((ok,fail)=>{
     const proc=spawn(binary(),[file],{detached:true,stdio:'ignore'});
     proc.once('error',fail);proc.once('spawn',()=>{proc.unref();ok()});
   });
   return {opened:true};
 }
 if(mode==='read'){
   const baseline=item.baseline&&await readFile(join(dir,'baseline.musicxml'),'utf8');
   if(item.baseline&&hash(baseline)!==item.baseline)throw Error('生成時の XML と一致しません');
   const temp=await mkdtemp(join(dir,'return-'));
   try{
     const xml=await fromStudio(file,join(temp,'score.musicxml'));
     return {hash:item.hash,xml,baseline};
   }finally{await rm(temp,{recursive:true,force:true,maxRetries:3})}
 }
 throw Error('未知の操作です');
}
