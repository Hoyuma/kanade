import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,readdir,rename,rm,open} from 'node:fs/promises';
import {join} from 'node:path';
import {validEntry,journalCsv} from '../app/journal.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const checked=id=>{
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error();
 return hash(id);
};
const folder=(root,song)=>join(root,'Practice',checked(song));
async function durable(path,data){
 const f=await open(path,'wx',0o600);
 try{await f.writeFile(data);await f.sync()}finally{await f.close()}
}
async function readEntry(dir,song,key){
 const raw=await readFile(join(dir,'record.json'));
 const e=JSON.parse(raw);
 if(!validEntry(e)||e.song!==song||checked(e.id)!==key||
    hash(raw)!==await readFile(join(dir,'record.sha256'),'utf8'))throw Error();
 return e;
}
export async function readTake(root,song,id){
 const key=checked(id),dir=join(folder(root,song),key);
 const e=await readEntry(dir,song,key);
 const bytes=await readFile(join(dir,e.id+'.wav'));
 if(hash(bytes)!==e.audio?.hash)throw Error();
 return bytes;
}
export async function listPractice(root,song){
 const path=folder(root,song),rows=[];
 let keys;
 try{keys=await readdir(path)}catch(e){if(e.code==='ENOENT')return [];throw e}
 for(const key of keys){
   if(!/^[a-f0-9]{64}$/.test(key))continue;
   const dir=join(path,key),e=await readEntry(dir,song,key);
   if(await readFile(join(dir,'practice.csv'),'utf8')!==journalCsv([e],false)||
      e.audio&&hash(await readFile(join(dir,e.id+'.wav')))!==e.audio.hash)throw Error();
   rows.push(e);
 }
 return rows;
}
export async function savePracticeEntry(root,e,bytes){
 if(!validEntry(e))throw Error();
 if(e.audio){
   if(bytes.length<46||bytes.length>24000044||hash(bytes)!==e.audio.hash||
     bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,16)!=='WAVEfmt '||
     bytes.readUInt32LE(40)!==bytes.length-44)throw Error();
 }else if(bytes.length)throw Error();
 const path=folder(root,e.song),key=checked(e.id),dest=join(path,key);
 const json=JSON.stringify(e),csv=journalCsv([e],false);
 await mkdir(path,{recursive:true,mode:0o700});
 const verify=async dir=>{
   if(JSON.stringify(await readEntry(dir,e.song,key))!==json||
     await readFile(join(dir,'practice.csv'),'utf8')!==csv||
     e.audio&&hash(await readFile(join(dir,e.id+'.wav')))!==e.audio.hash)throw Error();
 };
 try{await verify(dest);return e.id}catch(error){if(error.code!=='ENOENT')throw error}
 const tmp=await mkdtemp(join(path,'.writing-'));
 try{
   await durable(join(tmp,'record.json'),json);
   await durable(join(tmp,'record.sha256'),hash(json));
   await durable(join(tmp,'practice.csv'),csv);
   if(e.audio)await durable(join(tmp,e.id+'.wav'),bytes);
   await verify(tmp);
   try{await rename(tmp,dest)}catch{await verify(dest)}
   return e.id;
 }finally{await rm(tmp,{recursive:true,force:true}).catch(()=>{})}
}
