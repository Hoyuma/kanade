import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,mkdtemp,readdir,readFile,realpath,rename,rm} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {asset} from '../app/asset.mjs';
import {editId,editionLimit} from '../app/edition.mjs';
import {backupInfo,history,sourceId,recognitionRef} from './history.mjs';
import {vault} from './vault.mjs';

async function unused(target){
 try{await lstat(target)}catch(e){if(e.code==='ENOENT')return;throw e}
 throw Error('復元先には存在しない新しいフォルダーを指定してください。');
}

async function checkedFile(file,max,checksum){
 const stat=await lstat(file);
 if(!stat.isFile()||stat.size>max)throw Error('バックアップのファイル種別またはサイズが不正です。');
 const bytes=await readFile(file);
 if(checksum!==undefined&&createHash('sha256').update(bytes).digest('hex')!==checksum)
   throw Error('バックアップの内容が一致しません。');
 return bytes;
}

async function manifest(dir,id){
 return backupInfo(await checkedFile(join(dir,'generation.json'),4096),id);
}

// Only names selected by the schema are opened. Check the human-readable
// exports, too, even though the destination can rebuild them from edition.json.
async function checkExports(dir,info,deleted){
 const names=deleted?[]:['edited.musicxml','annotated.svg','title.txt'];

 for(const name of names){
   const file=join(dir,name);
   if(!(await lstat(file)).isFile())throw Error('通常ファイルが必要です。');
   const hash=createHash('sha256');
   for await(const bytes of createReadStream(file))hash.update(bytes);
   if(hash.digest('hex')!==info.files[name])throw Error('編集版の出力が一致しません。');
 }
}

async function revision(dir,info){
 if(!info.files['edition.json'])throw Error('編集版の検証情報がありません。');
 const bytes=await checkedFile(join(dir,'edition.json'),editionLimit,info.files['edition.json']);
 const e=JSON.parse(bytes);
 if(e.id!==info.id||!Array.isArray(e.parents)||e.parents.length>64)throw Error('編集版の参照先が違います。');
 return e;
}

// Keep only the graph in memory and replay parents before children, even
// after a clock adjustment. Independent revisions retain their backup order.
function ordered(rows){
 const sorted=Array.from(rows.values()).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
 const result=[];
 for(const row of sorted){
   const stack=[row];
   while(stack.length){
     const item=stack.at(-1);
     if(item.done){stack.pop();continue}
     item.visiting=true;
     const missing=item.parents.find(id=>!rows.get(id)?.done);
     if(missing!==undefined){
       const parent=rows.get(missing);
       if(!parent||parent.visiting||parent.local)throw Error('親世代が不足しているか、参照が不正です。');
       stack.push(parent);
     }else{
       result.push(item);
       item.done=true;
       stack.pop();
     }
   }
 }
 return result;
}

async function rebuild(source,stage,repair){
 const store=vault(stage),h=history(stage,store,join(stage,'Backup'));
 const rows=new Map();
 let originals=0,local=0;
 try{
   for(const entry of await readdir(source,{withFileTypes:true})){
     const id=entry.name,dir=join(source,id);
     if(entry.isDirectory()&&(id.startsWith('.incoming-')||id.startsWith('.trash-')))continue;
     if(!entry.isDirectory()||(!editId(id)&&!/^source-[a-f0-9]{64}$/.test(id)))
       throw Error('Backup の直下に不明な項目があります。');
     // Older interrupted trims could leave an empty directory. Never
     // ignore a surviving edition or an original with a missing manifest.
     if(editId(id)&&!(await readdir(dir)).length){console.warn('空の編集フォルダーを除外　'+id);continue}
     const info=await manifest(dir,id);
     if(editId(id)){
       const e=await revision(dir,info);
       const recognized=info.files['recognized.musicxml'];
       if(recognized!==undefined&&(!recognized||recognitionRef(e)?.hash!==recognized))throw Error('認識原文の参照が違います。');
       if(Object.keys(info.files).length!==(e.deleted?1:4)+Number(!!recognized))throw Error('編集版の構成が違います。');
       try{await checkExports(dir,info,e.deleted)}
       catch(error){
         // Only derived files can be reconstructed. The manifest, original
         // and edition.json are always checked, even in recovery mode.
         if(!repair)throw error;
         repair(id);
       }
       rows.set(id,{id,order:info.order,info,parents:e.parents,local:info.local});
     }else{
       const files=info.files;
       if(Object.keys(files).length!==2||!files['version.json'])throw Error('原本の検証情報がありません。');
       const m=asset(JSON.parse(await checkedFile(join(dir,'version.json'),32768,files['version.json'])));
       const name='original.'+m.kind;
       if(sourceId(m)!==id||files[name]!==m.hash)throw Error('原本の版が違います。');
       await store.save(m,await checkedFile(join(dir,name),m.size,m.hash));
       await h.backupOriginal(m);
       originals++;
     }
   }
   if(!originals)throw Error('バックアップ内に原本がありません。');
   await h.list(''); // initialize the new index even for an originals-only backup
   for(const {id,info} of ordered(rows)){
     const e=await revision(join(source,id),info);
     const checksum=info.files['recognized.musicxml'];
     const recognized=checksum?await checkedFile(join(source,id,'recognized.musicxml'),editionLimit,checksum):undefined;
     let automatic=info.automatic;
     if(automatic){
       try{await lstat(join(source,id,'pinned'));automatic=false}
       catch(err){if(err.code!=='ENOENT')throw err}
     }
     const row=await h.save(e,info.local,automatic,{restoring:true,recognized});
     if(row.checksum!==info.files['edition.json']||row.local!==info.local)throw Error('索引が一致しません。');
     await h.get(id);
     if(row.local)local++;
   }
   return {originals,editions:rows.size,local};
 }finally{h.close()}
}

export async function restore(backup,destination,{repair}={}){
 if(!backup||!destination)throw Error('node tools/restore.mjs <Backup> <新しい保管庫>');
 const source=await realpath(resolve(backup));
 const requested=resolve(destination);
 const parent=await realpath(dirname(requested));
 const target=join(parent,basename(requested));
 const delta=relative(source,parent);
 if(!isAbsolute(delta)&&delta!=='..'&&!delta.startsWith('..'+sep))
   throw Error('Backup の外に復元先を指定してください。');
 await unused(target);
 const stage=await mkdtemp(join(parent,'.kanade-restore-'));
 try{
   const counts=await rebuild(source,stage,repair);
   await unused(target);
   await rename(stage,target);
   return counts;
 }catch(e){
   if(dirname(stage)===parent&&basename(stage).startsWith('.kanade-restore-'))
     await rm(stage,{recursive:true,force:true});
   throw e;
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
   const args=process.argv.slice(2);
   let repaired=0;
   const repair=args[0]==='--strict'?null:()=>repaired++;
   if(['--strict','--repair-exports'].includes(args[0]))args.shift();
   if(args.length!==2)throw Error('node tools/restore.mjs [--strict | --repair-exports] <Backup> <新しい保管庫>');
   const {originals,editions,local}=await restore(...args,{repair});
   if(repaired)console.warn('付随ファイルの再生成　'+repaired+' 世代');
   console.log('復元完了　原本 '+originals+' 件、編集 '+editions+' 世代（うち PC 限定 '+local+' 世代）');
 }catch(e){
   console.error('復元できませんでした。'+e.message);
   process.exitCode=1;
 }
}
