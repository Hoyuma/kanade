// タグは画面の側にある。AI が似た名前を増やさないよう、今ある名前だけを曲の置き場に控える。
import {randomUUID} from 'node:crypto';
import {readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const file=home=>join(home,'tag-names.json');
export async function keepTagNames(home,names){
 if(!Array.isArray(names)||names.length>5000||names.some(n=>typeof n!=='string'||!n||n.length>60))throw Error('タグの名前を確認してください');
 const text=JSON.stringify(names);if(await readFile(file(home),'utf8').catch(()=>null)===text)return;
 const temp=file(home)+'.'+randomUUID();try{await writeFile(temp,text,{mode:0o600});await rename(temp,file(home))}catch(e){await rm(temp,{force:true});if(e.code!=='ENOENT')throw e}
}
export async function tagNames(home){try{const l=JSON.parse(await readFile(file(home),'utf8'));return Array.isArray(l)?l.filter(n=>typeof n==='string'):[]}catch{return []}}
