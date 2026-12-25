// Fetch the CC0 recordings the engine needs. Files are pinned to a commit and
// checked against the Git blob hash. They stay outside the repository.
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,rename,rm,stat,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {folders,foldersFor,needed,sources} from '../engine/library.mjs';
import {awayAt,pieceHome} from './role.mjs';
export const soundHome=process.env.KANADE_SOUNDS||join(homedir(),'KanadeSounds');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
export async function plan(){
 const list=[];
 for(const [id,s] of Object.entries(sources)){
   const file=join(soundHome,'raw',id+'.tree.json');
   if(!existsSync(file)){
     const r=await fetch('https://api.github.com/repos/'+s.repo+'/git/trees/'+s.commit+'?recursive=1');
     if(!r.ok)throw Error('素材の一覧を取得できません　'+r.status);
     const tree=await r.json();if(tree.truncated)throw Error('素材の一覧が途中で切れています');
     await mkdir(dirname(file),{recursive:true});await writeFile(file,JSON.stringify(tree.tree));
   }
   
   for(const t of JSON.parse(await readFile(file,'utf8'))){
     if(t.type!=='blob'||!/\.(wav|flac)$/i.test(t.path)||!folders.has(id+':'+dirname(t.path)))continue;
     const only=folders.get(id+':'+dirname(t.path));
     if(only&&!only.some(m=>m.test(basename(t.path))))continue;
     if(t.path.split('/').includes('..'))throw Error('素材のパスを確認してください');
     list.push({id,path:t.path,size:t.size,sha:t.sha,file:join(soundHome,'raw',id,...t.path.split('/'))});
   }
 }
 return list;
}
// A PC taken along keeps only what it plays from. The files as they were
// fetched are cleared once they are prepared, and only missing ones come again.
export const thrifty=()=>awayAt(pieceHome());
export async function planMissing(){
 const have=JSON.parse(await readFile(join(soundHome,'ready','index.json'),'utf8').catch(()=>'null'))?.groups??{},open=new Set(needed().filter(k=>!have[k]).flatMap(foldersFor));
 return (await plan()).filter(t=>open.has(t.id+':'+dirname(t.path)));
}
export async function clearFetched(){
 const missing=new Set((await planMissing()).map(t=>t.file));let freed=0;
 for(const t of await plan())if(!missing.has(t.file)&&(await stat(t.file).catch(()=>null))?.isFile()){await rm(t.file);freed+=t.size}
 return freed;
}
export async function fetchSounds(say=console.log){
 const list=await (thrifty()?planMissing():plan()),total=list.reduce((n,t)=>n+t.size,0);let done=0,count=0,next=0;
 say(list.length+' ファイル、'+Math.round(total/1e6)+' MB → '+soundHome);
 const failed=[];
 await Promise.all(Array.from({length:10},async()=>{
   while(next<list.length){
     const t=list[next++];
     try{
       if((await stat(t.file).catch(()=>null))?.size!==t.size){
         let bytes;
         for(let n=0;;n++)try{
           const r=await fetch('https://raw.githubusercontent.com/'+sources[t.id].repo+'/'+sources[t.id].commit+'/'+t.path.split('/').map(encodeURIComponent).join('/'));
           if(!r.ok)throw Error(r.status);
           bytes=Buffer.from(await r.arrayBuffer());
           if(blob(bytes)!==t.sha)throw Error('ハッシュ不一致');
           break;
         }catch(e){if(n===4)throw e;await new Promise(ok=>setTimeout(ok,1500*2**n))}
         await mkdir(dirname(t.file),{recursive:true});
         await writeFile(t.file+'.part',bytes);await rename(t.file+'.part',t.file);
       }
     }catch(e){failed.push(t.path+'　'+e.message)}
     done+=t.size;if(++count%200===0)say(count+' / '+list.length+'　'+Math.round(done/1e6)+' MB');
   }
 }));
 if(failed.length)throw Error(failed.length+' 件を取得できませんでした\n'+failed.slice(0,8).join('\n'));
 say('取得と照合が終わりました');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv[2]==='plan'){const l=await plan();console.log(l.length,Math.round(l.reduce((n,t)=>n+t.size,0)/1e6)+' MB')}
 else await fetchSounds();
}
