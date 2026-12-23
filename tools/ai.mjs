// Scores the user has opened to an AI (Claude Code or Codex), and what came
// back. Only this folder is visible to the MCP server: no vault, no account.
import {mkdir,readFile,writeFile,readdir,rename,rm,stat} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {record,readRecord} from '../app/document.mjs';
import {touched,handWork,handNotes,stack,attempt,baseOf,kindOf,stages,stageMark,frameMark,coverage,rowsOf} from '../app/ai-edits.mjs';
import {checkPage,readPage} from './ai-picture.mjs';
import {setupState,register} from './ai-setup.mjs';

export const vaultHome=(env=process.env)=>env.KANADE_VAULT||join(env.LOCALAPPDATA||(process.platform==='win32'?join(homedir(),'AppData','Local'):homedir()),'Kanade','Vault');
const id=s=>{if(typeof s!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(s))throw Error('ID を確認してください');return s};
const missing=e=>{if(e.code==='ENOENT')return null;throw e};
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
// On Windows a file being replaced cannot be opened for a moment, and the other
// way round. 奏 and the MCP server are separate processes, so both sides wait.
async function patient(work){
 for(let n=0;;n++)try{return await work()}catch(e){if(n>40||!['EPERM','EACCES','EBUSY'].includes(e.code))throw e;await pause(5+n)}
}
async function replace(path,text){
 const temp=path+'.'+randomUUID();
 await writeFile(temp,text,{mode:0o600});
 try{await patient(()=>rename(temp,path))}catch(e){await rm(temp,{force:true});throw e}
}
const json=async path=>JSON.parse(await patient(()=>readFile(path,'utf8')).catch(missing)??'null');
const waitLimit=10*60000;

export function aiStore(home=vaultHome()){
 const root=join(home,'AI'),asked=join(root,'requests'),folder=song=>join(root,'songs',id(song));
 const read=song=>json(join(folder(song),'score.json'));
 const private_={recursive:true,mode:0o700};

 // ---- Asking the user to open a score ----
 async function requests(){
   const out=[];
   for(const name of await readdir(asked).catch(missing)??[])if(/^[0-9a-f-]{36}\.json$/.test(name))try{
     const r=await json(join(asked,name));
     if(!r)continue;
     if(Date.now()-Date.parse(r.created)>waitLimit)await rm(join(asked,name),{force:true});else out.push(r);
   }catch{}
   return out.sort((a,b)=>a.created.localeCompare(b.created));
 }
 async function request(query,client){
   if(typeof query!=='string'||!query.trim()||query.length>200)throw Error('曲名を200文字以内で指定してください。');
   const list=await requests(),name=query.trim(),old=list.find(r=>r.query===name);
   if(old)return old;
   if(list.filter(r=>r.status==='waiting').length>=5)throw Error('確認待ちの依頼が5件あります。奏で確認してください。');
   const r={id:randomUUID(),query:name,client:String(client??'').slice(0,60),created:new Date().toISOString(),status:'waiting'};
   await mkdir(asked,private_);await replace(join(asked,r.id+'.json'),JSON.stringify(r));return r;
 }
 async function reply(request,status,song){
   if(!['opened','declined'].includes(status))throw Error();
   const path=join(asked,id(request)+'.json'),r=await json(path);
   if(!r)return;
   await replace(path,JSON.stringify({...r,status,...(song?{song:id(song)}:{})}));
 }
 /** The answer is handed over once. Asking again later starts a new request. */
 async function outcome(request){
   const path=join(asked,id(request)+'.json'),r=await json(path);
   if(r&&r.status!=='waiting')await patient(()=>rm(path,{force:true}));
   return r;
 }
 const alive=async()=>{const s=await stat(join(root,'alive')).catch(missing);return !!s&&Date.now()-s.mtimeMs<45000};
 async function beat(){await mkdir(root,private_);await writeFile(join(root,'alive'),'')}

 // ---- The opened copy ----
 async function share({song,record:value,pages=false}){
   const score=readRecord(structuredClone(value));
   if(score.id!==id(song))throw Error('曲が一致しません');
   const dir=folder(song),old=await read(song).catch(()=>null);
   for(const name of ['pages','proposals'])await mkdir(join(dir,name),private_);
   if(pages!==old?.pages||score.sourceHash!==old?.source||pages){await rm(join(dir,'pages'),{recursive:true,force:true});await mkdir(join(dir,'pages'),private_)}
   await replace(join(dir,'score.json'),JSON.stringify({song,shared:new Date().toISOString(),pages,source:score.sourceHash??null,mark:randomUUID(),record:value}));
   return {song};
 }
 /** Follow what the user changed in 奏. Pages, proposals and progress remain. */
 async function refresh({song,record:value,settled=[]}){
   const old=await read(song);
   if(!old)throw Error('共有していません');
   if(readRecord(structuredClone(value)).id!==song)throw Error('曲が一致しません');
   await replace(join(folder(song),'score.json'),JSON.stringify({...old,mark:randomUUID(),record:value}));
   if(settled.length)await decide(song,settled);
   return {song};
 }
 async function page(song,number,bytes){
   if(!await read(song))throw Error('共有していません');
   if(!Number.isSafeInteger(number)||number<1||number>400)throw Error('ページを確認してください');
   checkPage(bytes);
   await writeFile(join(folder(song),'pages',number+'.page'),bytes,{mode:0o600});
 }
 async function pages(song){
   return (await readdir(join(folder(song),'pages')).catch(missing)??[]).filter(n=>/^\d+\.page$/.test(n)).map(n=>parseInt(n,10)).sort((a,b)=>a-b);
 }
 const images=new Map();
 async function image(song,number){
   const path=join(folder(song),'pages',Number(number)+'.page'),s=await stat(path).catch(missing);
   if(!s)return null;
   const key=path+s.mtimeMs;
   if(!images.has(key)){
     if(images.size>=3)images.delete(images.keys().next().value);
     images.set(key,readPage(await readFile(path)));
   }
   return images.get(key);
 }
 const stop=async song=>{images.clear();drafts.clear();await rm(folder(song),{recursive:true,force:true})};
 async function songs(){
   const list=[];
   for(const name of await readdir(join(root,'songs')).catch(missing)??[])try{
     const s=await read(name);
     if(s)list.push({song:s.song,title:s.record.title,part:s.record.part,shared:s.shared,measures:s.record.measures.length,pages:s.pages});
   }catch{}
   return list;
 }

 // ---- The working copy: the score with every waiting proposal applied ----
 const drafts=new Map();
 async function load(song){
   const s=await read(song);
   if(!s)throw Error('この曲は開かれていません。open_score で利用者に開いてもらってください。');
   const list=await proposals(song),open=list.filter(p=>p.status==='open'),ids=open.map(p=>p.id),old=drafts.get(song);
   // Usually one proposal was added since the last call. Continue from there.
   const grown=old?.mark===s.mark&&old.ids.every((x,k)=>x===ids[k]);
   if(grown&&old.ids.length===ids.length){old.value.proposals=list;return old.value}
   const score=grown?old.value.score:readRecord(structuredClone(s.record));
   const {after,problems}=stack(grown?old.value.draft:score,grown?open.slice(old.ids.length):open);
   if(grown)for(const [k,v] of old.value.problems)problems.set(k,v);
   const edited=new Set(touched(score,after).map(x=>x.id));
   const value={title:score.title,part:score.part,pages:s.pages,score,draft:after,problems,edited,hand:handNotes(score),proposals:list};
   drafts.set(song,{mark:s.mark,ids,value});
   return value;
 }
 async function check(song,edits,name=randomUUID()){
   const w=await load(song),after=attempt(w.draft,{id:name,edits});
   const changes=touched(w.draft,after);
   if(!changes.length)throw Error('変わる小節がありません。');
   record(after); // It must also be storable.
   return {before:w.draft,after,changes,handCorrected:handWork(w.draft,after,w.hand),hand:w.hand};
 }
 async function propose(song,summary,edits,client){
   if(typeof summary!=='string'||!summary.trim()||summary.length>2000)throw Error('summary に理由を2000文字以内で書いてください。');
   if(JSON.stringify(edits??null).length>400000)throw Error('提案が大きすぎます。小節を分けてください。');
   const name=randomUUID(),{before,after,changes,handCorrected}=await check(song,edits,name),list=await proposals(song);
   if(list.filter(p=>p.status==='open').length>=400)throw Error('確認待ちの提案が400件あります。先に奏で確認してもらってください。');
   const kind=kindOf(edits),measures=[...new Set(changes.map(x=>x.i+1))];
   await replace(join(folder(song),'proposals',name+'.json'),JSON.stringify({id:name,seq:(list.at(-1)?.seq??0)+1,created:new Date().toISOString(),status:'open',client:String(client??'').slice(0,60),kind,summary:summary.trim(),edits,base:baseOf(before,changes),measures,handCorrected}));
   return {proposal:name,kind:stages[kind],measures,totalMeasures:after.measures.length,handCorrected};
 }
 async function proposals(song){
   const dir=join(folder(song),'proposals'),out=[];
   for(const name of await readdir(dir).catch(missing)??[])if(/^[0-9a-f-]{36}\.json$/.test(name))
     try{out.push(await json(join(dir,name)))}catch{}
   return out.sort((a,b)=>a.seq-b.seq);
 }
 async function decide(song,list){
   for(const {id:name,status,note} of list){
     if(!['applied','declined','withdrawn','open'].includes(status))throw Error();
     const path=join(folder(song),'proposals',id(name)+'.json'),data=await json(path);
     if(!data)throw Error('提案がありません。');
     if((data.status==='open')===(status==='open'))throw Error('この提案は処理済みです。');
     const {declineNote,...rest}=data,why=status==='declined'&&typeof note==='string'?note.trim().slice(0,300):'';
     await replace(path,JSON.stringify({...rest,...(why?{declineNote:why}:{}),status,decided:new Date().toISOString()}));
   }
 }

 // ---- What has been looked at ----
 const blank=()=>({pages:{},rows:{},checked:{},unsure:[]});
 const progress=async song=>await json(join(folder(song),'progress.json'))??blank();
 const keep=(song,p)=>replace(join(folder(song),'progress.json'),JSON.stringify(p));
 const rowMark=(c,row)=>row.measures.map(i=>c.measures[i].id+frameMark(c.measures[i])).join();
 async function seenPage(song,number){const p=await progress(song);p.pages[number]=true;await keep(song,p)}
 /** Both halves of a long system count as one full look. */
 async function seenRow(song,c,row,part){
   const p=await progress(song),mark=rowMark(c,row),old=p.rows[row.id]?.mark===mark?p.rows[row.id]:{mark,parts:[]};
   p.rows[row.id]={mark,parts:[...new Set([...old.parts,part])]};await keep(song,p);
 }
 const looked=(p,c,row,close)=>{
   const r=p.rows[row.id];
   if(r?.mark!==rowMark(c,row))return false;
   return r.parts.includes('left')&&r.parts.includes('right')||!close&&r.parts.length>0||close&&row.measures.length<=2&&r.parts.length>0;
 };
 async function markChecked(song,{stage,rows,from,to,unsure=[]}){
   if(!Object.hasOwn(stages,stage))throw Error('stage は '+Object.keys(stages).join('、')+' です。');
   const w=await load(song),c=w.draft,p=await progress(song),all=rowsOf(c),numbers=await pages(song);
   if(stage!=='bars'&&numbers.length){
     const left=coverage(c,p).bars;
     if(left.done<left.total)throw Error('先に全曲の小節割り（bars）を確かめてください。未確認の小節　'+left.left);
     const unseen=numbers.filter(n=>!p.pages[n]);
     if(unseen.length)throw Error('先に see_page で全ページを見てください。未確認のページ　'+unseen.join('、'));
   }
   let targets;
   if(rows?.length){
     targets=[];
     for(const name of rows){
       const row=all.find(r=>r.id===name);
       if(!row)throw Error('段 '+name+' がありません。see_page で段の番号を確かめてください。');
       if(stage==='bars'&&!p.pages[row.page])throw Error('先に see_page で'+row.page+'ページ全体を見てください。');
       if(!looked(p,c,row,stage!=='bars'))throw Error('段 '+name+' の'+(stage==='bars'?'原譜':'拡大した原譜（see_row の part を left と right）')+'を、今の枠でまだ見ていません。');
       targets.push(...row.measures);
     }
   }else{
     if(!Number.isInteger(from))throw Error('rows（段）か from・to（小節）を指定してください。');
     targets=Array.from({length:Math.max(0,Math.min(to??from,c.measures.length)-from+1)},(_,k)=>from-1+k);
     if(targets.some(i=>c.measures[i]?.regions.length)&&numbers.length)throw Error('原譜の枠がある小節は rows（段）で記録してください。');
     if(numbers.length&&numbers.some(n=>!p.pages[n]))throw Error('枠のない小節は、全ページを see_page で見てから記録してください。');
   }
   for(const i of targets){
     const m=c.measures[i];if(!m)continue;
     (p.checked[m.id]??={})[stage]=stageMark(m,stage);
     p.unsure=p.unsure.filter(u=>!(u.id===m.id&&u.stage===stage));
   }
   for(const u of unsure){
     const m=c.measures[u.measure-1];
     if(!m||typeof u.note!=='string'||!u.note.trim())throw Error('unsure は {measure:小節の位置, note:理由} の配列です。');
     p.unsure.push({id:m.id,stage,note:u.note.trim().slice(0,300)});
   }
   await keep(song,p);
   return coverage(c,p);
 }
 return {share,refresh,page,pages,image,stop,songs,load,check,propose,proposals,decide,read,request,requests,reply,outcome,alive,beat,progress,seenPage,seenRow,markChecked};
}

/** Local requests of the app. Everything stays on this computer. */
export async function aiApi(url,bytes,home){
 const store=aiStore(home);
 if(url==='/vault/ai-page'){
   const length=bytes.readUInt32BE();
   if(length>1024||length>bytes.length-4)throw Error();
   const {song,page}=JSON.parse(bytes.subarray(4,4+length).toString());
   await store.page(song,page,bytes.subarray(4+length));return {ok:true};
 }
 const {action,song,...data}=JSON.parse(bytes.toString());
 const server={command:process.execPath,args:[join(dirname(fileURLToPath(import.meta.url)),'mcp.mjs')]};
 if(action==='setup')return {server,...await setupState(server)};
 if(action==='register')try{return {done:await register(data.app,server),...await setupState(server)}}catch(e){return {error:e.message}}
 if(action==='poll'){
   // Copies opened by 0.7.0, which knew only Claude Code.
   await rm(join(home,'Claude'),{recursive:true,force:true});
   const seen=new Set(data.seen);
   for(let n=0;;n++){
     if(n%20===0)await store.beat();
     const waiting=(await store.requests()).filter(r=>r.status==='waiting');
     if(n>=40||waiting.some(r=>!seen.has(r.id))||[...seen].some(x=>!waiting.some(r=>r.id===x)))return {waiting,songs:await store.songs()};
     await pause(500);
   }
 }
 if(action==='reply'){await store.reply(data.request,data.status,song);return {ok:true}}
 if(action==='share')return store.share({song,...data});
 if(action==='refresh')return store.refresh({song,...data});
 if(action==='stop'){await store.stop(song);return {ok:true}}
 if(action==='state'){
   const s=await store.read(song);
   return {shared:s?.shared??null,pages:s?.pages??false,proposals:s?await store.proposals(song):[],progress:s?await store.progress(song):null,songs:await store.songs()};
 }
 if(action==='decide'){await store.decide(song,data.list);return {ok:true}}
 throw Error();
}
