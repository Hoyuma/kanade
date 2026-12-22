import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstat,mkdir,writeFile} from 'node:fs/promises';
import {join,isAbsolute,basename} from 'node:path';
import {homedir} from 'node:os';

// Only local configuration can name an executable. Neither requests nor
// imported titles can provide command arguments, paths or Markdown content.
export async function openNotebook(home,id,exe=process.env.KANADE_TUZURI,launch=spawn){
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error('曲IDが不正です');
 exe||=join(homedir(),'Documents','tuzuri','target','release','tuzuri.exe');
 if(!isAbsolute(exe)||basename(exe).toLowerCase()!=='tuzuri.exe'||!(await lstat(exe).catch(()=>null))?.isFile())return false;
 const dir=join(home,'Notebooks');
 await mkdir(dir,{recursive:true});
 if(!(await lstat(dir)).isDirectory())throw Error('ノートの保存先を確認してください');
 const file=join(dir,createHash('sha256').update(id).digest('hex')+'.md');
 try{await writeFile(file,'# 曲のノート\n\n',{flag:'wx'})}
 catch(e){if(e.code!=='EEXIST'||!(await lstat(file)).isFile())throw e}
 return new Promise(resolve=>{
   const child=launch(exe,[file],{shell:false,stdio:'ignore',windowsHide:true});
   child.once('error',()=>resolve(false));
   child.once('spawn',()=>{child.unref();resolve(true)});
 });
}
