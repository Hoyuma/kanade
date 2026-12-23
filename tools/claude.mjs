// Scores the user has opened to Claude, and the proposals that came back.
// Only this folder is visible to the MCP server: no vault, no account, no sync.
import {mkdir,readFile,writeFile,readdir,rename,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {readRecord,finishEdit} from '../app/document.mjs';
import {applyEdits,touched,handWork,measureText} from '../app/claude-edits.mjs';

export const vaultHome=(env=process.env)=>env.KANADE_VAULT||join(env.LOCALAPPDATA||homedir(),'Kanade','Vault');
const id=s=>{if(typeof s!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(s))throw Error('ID を確認してください');return s};
const missing=e=>{if(e.code==='ENOENT')return null;throw e};
async function replace(path,text){
 const temp=path+'.'+randomUUID();
 await writeFile(temp,text,{mode:0o600});await rename(temp,path);
}
export const markOf=m=>createHash('sha256').update(measureText(m)).digest('hex').slice(0,24);

export function claudeStore(home=vaultHome()){
 const root=join(home,'Claude'),folder=song=>join(root,id(song));
 const read=async song=>JSON.parse(await readFile(join(folder(song),'score.json'),'utf8').catch(missing)??'null');
 async function share({song,record,page}){
   const score=readRecord(structuredClone(record));
   if(score.id!==id(song))throw Error('曲が一致しません');
   const dir=folder(song);
   await mkdir(join(dir,'images'),{recursive:true,mode:0o700});await mkdir(join(dir,'proposals'),{recursive:true,mode:0o700});
   // Images belong to one snapshot. Old crops never explain a newer score.
   await rm(join(dir,'images'),{recursive:true,force:true});await mkdir(join(dir,'images'),{mode:0o700});
   await replace(join(dir,'score.json'),JSON.stringify({song,shared:new Date().toISOString(),images:page===true,record}));
   return {song};
 }
 async function image(song,measure,bytes){
   if(!await read(song))throw Error('共有していません');
   if(bytes.length<100||bytes.length>3*1024*1024||bytes[0]!==0xff||bytes[1]!==0xd8)throw Error('JPEG ではありません');
   await writeFile(join(folder(song),'images',id(measure)+'.jpg'),bytes,{mode:0o600});
 }
 const picture=(song,measure)=>readFile(join(folder(song),'images',id(measure)+'.jpg')).catch(missing);
 const stop=song=>rm(folder(song),{recursive:true,force:true});
 async function songs(){
   const names=await readdir(root).catch(missing)??[],list=[];
   for(const name of names)try{
     const s=await read(name);
     if(s)list.push({song:s.song,title:s.record.title,part:s.record.part,shared:s.shared,measures:s.record.measures.length,images:s.images});
   }catch{}
   return list;
 }
 async function load(song){
   const s=await read(song);
   if(!s)throw Error('この曲は Claude に開かれていません。奏の「この楽譜」→「Claude と校正」で開いてください。');
   return {...s,score:readRecord(structuredClone(s.record))};
 }
 // Dry run on a copy, with the very validation used when the user accepts.
 async function check(song,edits){
   const {score}=await load(song),next=readRecord(structuredClone((await read(song)).record));
   applyEdits(next,edits);finishEdit(next,{measures:structuredClone(score.measures),notes:score.notes,bass:score.bass});
   const changes=touched(score,next);
   if(!changes.length)throw Error('変わる小節がありません。');
   return {before:score,after:next,changes,handCorrected:handWork(score,next)};
 }
 async function propose(song,summary,edits){
   if(typeof summary!=='string'||!summary.trim()||summary.length>2000)throw Error('summary に理由を2000文字以内で書いてください。');
   const text=JSON.stringify(edits);
   if(text.length>400000)throw Error('提案が大きすぎます。小節を分けてください。');
   const {before,changes,handCorrected}=await check(song,edits),name=randomUUID(),old=new Map(before.measures.map(m=>[m.id,m]));
   const list=await proposals(song);
   if(list.filter(p=>p.status==='open').length>=50)throw Error('確認待ちの提案が50件あります。先に奏で確認してください。');
   const base=Object.fromEntries(changes.filter(x=>!x.added).map(x=>[x.id,markOf(old.get(x.id))]));
   await replace(join(folder(song),'proposals',name+'.json'),JSON.stringify({id:name,created:new Date().toISOString(),status:'open',summary:summary.trim(),edits,base,measures:changes.map(x=>x.i+1),handCorrected}));
   return {proposal:name,measures:changes.map(x=>x.i+1),handCorrected};
 }
 async function proposals(song){
   const dir=join(folder(song),'proposals'),out=[];
   for(const name of await readdir(dir).catch(missing)??[])if(/^[0-9a-f-]{36}\.json$/.test(name))
     try{out.push(JSON.parse(await readFile(join(dir,name),'utf8')))}catch{}
   return out.sort((a,b)=>a.created.localeCompare(b.created));
 }
 async function decide(song,proposal,status){
   if(!['applied','declined','withdrawn'].includes(status))throw Error();
   const path=join(folder(song),'proposals',id(proposal)+'.json'),data=JSON.parse(await readFile(path,'utf8'));
   if(data.status!=='open')throw Error('この提案は処理済みです。');
   await replace(path,JSON.stringify({...data,status,decided:new Date().toISOString()}));
 }
 return {share,image,picture,stop,songs,load,check,propose,proposals,decide,read};
}
/** Local requests of the app. Everything stays on this computer. */
export async function claudeApi(url,bytes,home){
 const store=claudeStore(home);
 if(url==='/vault/claude-image'){
   const length=bytes.readUInt32BE();
   if(length>1024||length>bytes.length-4)throw Error();
   const {song,measure}=JSON.parse(bytes.subarray(4,4+length).toString());
   await store.image(song,measure,bytes.subarray(4+length));return {ok:true};
 }
 const {action,song,...data}=JSON.parse(bytes.toString());
 if(action==='setup')return {node:process.execPath,server:join(dirname(fileURLToPath(import.meta.url)),'mcp.mjs')};
 if(action==='share')return store.share({song,...data});
 if(action==='stop'){await store.stop(song);return {ok:true}}
 if(action==='state'){const s=await store.read(song);return {shared:s?.shared??null,images:!!s?.images,proposals:s?await store.proposals(song):[]}}
 if(action==='decide'){await store.decide(song,data.proposal,data.status);return {ok:true}}
 throw Error();
}
