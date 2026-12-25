// The phone's end of the relay: finished sounds kept on this device, and the
// requests written while listening. Everything is on the device first and goes
// to the cloud when there is a line.
import {cloud,signedIn} from './sync.mjs';
import {digest} from './document.mjs';
import {io} from './storage.mjs';
import {chunkSize,pack,sizeText,unpack} from './sound-parcel.mjs';
import {aboutView,cleanAbout,joinAbout,paperGoes} from './about.mjs';
import {putPrint,takePrint} from './print-store.mjs';
export {sizeText};
// From a PC with an older 奏 there is nothing to show, and that is all right.
export const aboutOf=a=>a?aboutView({...a,ideas:{}}):null,artOf=a=>a?{svg:a.cover?.[0]??null,own:a.own?.[0]??null,page:a.pdf&&a.page?.[1]>=a.pdf[1]?a.page[0]:null}:null;
/** The PDF, if the PC was allowed to send it along. */
export async function pdfOf(db,piece){const {pdf}=(await openSound(db,piece)).music;if(!pdf?.data)throw Error('元の PDF は届いていません');return new File([Uint8Array.from(atob(pdf.data),c=>c.charCodeAt(0))],String(pdf.name),{type:'application/pdf'})}
const post=async(path,body)=>(await cloud('sound'+path,body==null?'{}':typeof body==='string'?body:JSON.stringify(body))).json();
const range=k=>IDBKeyRange.bound([k],[k,[]]),here=p=>['listen',p],before=p=>['listen',p,'before'],partKey=(id,i)=>['listen-part',id,i];
const listeners=new Set();export const onChange=f=>{listeners.add(f);return ()=>listeners.delete(f)};const changed=()=>{for(const f of listeners)f()};
/** cloud: the last list that was seen. busy: piece → 0–1. error: why it stopped. */
export const status={cloud:null,busy:new Map(),error:'',need:null};
export const pieces=db=>io(db,(s,f,t)=>t.getAll(range('listen')));
export const notes=async(db,piece)=>(await io(db,(s,f,t)=>t.getAll(range('listen-note')))).filter(n=>!piece||n.piece===piece).sort((a,b)=>a.at.localeCompare(b.at));
export async function openSound(db,piece,older=false){const b=await io(db,(s,f)=>f.get(older?before(piece):here(piece)));if(!b)throw Error('この音は端末にありません');return unpack(b)}
export async function forget(db,piece){
 const row=await io(db,(s,f,t)=>t.get(here(piece)));
 // Its number is remembered, so that it does not come back by itself.
 await io(db,(s,f,t)=>{f.delete(here(piece));f.delete(before(piece));putPrint(f,t,piece,null);if(row)t.put({...row,gone:true,size:0,older:null},here(piece))});changed();
}
export async function forgetOlder(db,piece){const row=await io(db,(s,f,t)=>t.get(here(piece)));await io(db,(s,f,t)=>{f.delete(before(piece));if(row)t.put({...row,older:null},here(piece))});changed()}
// ---- Requests
export async function writeNote(db,n){
 const old=n.id?await io(db,(s,f,t)=>t.get(['listen-note',n.id])):null;
 if(old&&['done','cancelled'].includes(old.state))throw Error('この指示はもう済んでいます。新しい指示として書いてください');
 const row={...old,...n,id:n.id??'n-'+crypto.randomUUID(),rev:(old?.rev??0)+1,sent:old?.sent??0,state:'device',at:old?.at??new Date().toISOString()};delete row.error;
 await io(db,(s,f,t)=>t.put(row,['listen-note',row.id]));changed();sync(db);return row;
}
export async function cancelNote(db,id){
 const old=await io(db,(s,f,t)=>t.get(['listen-note',id]));if(!old)return;
 // Never sent, or over: it only lives here.
 if(!old.sent&&!old.trying||['done','cancelled'].includes(old.state))await io(db,(s,f,t)=>t.delete(['listen-note',id]));
 else await io(db,(s,f,t)=>t.put({...old,rev:old.rev+1,cancel:true,state:'device'},['listen-note',id]));
 changed();sync(db);
}
/** Ask the PC for the newest version; apart: the players wanted on their own. */
export const askPaper=(db,p,paper)=>writeNote(db,{piece:p.piece,kind:'send',title:p.title,text:'',paper});
export const askAgain=(db,p,apart)=>writeNote(db,{piece:p.piece,kind:'send',title:p.title,text:'',...(apart?{apart}:{})});
// Only this field set of the row is changed: a rewriting made meanwhile stays.
const patch=(db,id,change)=>io(db,(s,f,t)=>{const k=['listen-note',id],r=t.get(k);r.onsuccess=()=>{if(!r.result)return;const x=change(r.result);if(x)t.put(x,k);else if(x===null)t.delete(k)};return r});
const settle=(db,r)=>patch(db,r.id,n=>r.state==='done'?{...n,state:'done',reply:r.reply,version:r.version,doneRev:r.doneRev,read:false}:r.state==='cancelled'&&n.cancel&&n.rev===r.rev?null:n.rev===r.rev?{...n,state:r.state}:undefined);
async function syncNotes(db){
 const mine=await notes(db);
 for(const n of mine)if(n.rev>n.sent&&n.state!=='done'){
   const {piece,rev,kind,text,from,to,section,parts,heard,at,cancel,apart,paper}=n;await patch(db,n.id,x=>({...x,trying:true}));
   try{const r=await post('note/'+n.id,{piece,rev,kind,cancel,text,from,to,section,parts,heard,at,apart,paper});await patch(db,n.id,x=>({...x,sent:Math.max(x.sent,rev)}));await settle(db,r)}
   catch(e){if([400,409,413,429].includes(e.status)){await patch(db,n.id,x=>x.rev===rev?{...x,error:e.status===429?'未対応の指示が多すぎます。済んでから送ってください':'この指示は送れません。書き直してください'}:undefined);continue}throw e}
 }
 const rows=await post('notes'),seen=new Set(rows.map(r=>r.id));
 for(const r of rows){
   await settle(db,r);
   if(r.state==='done'||r.state==='cancelled')await post('read/'+r.id);
 }
 // The PC has taken the wish to send again. The sound itself is the answer.
 for(const n of await notes(db))if(n.kind==='send'&&n.sent===n.rev&&!seen.has(n.id))await patch(db,n.id,()=>null);
}
async function fetchSound(db,label){
 const {id,piece,version,size,hash}=label,m=await post('label/'+id),parts=[];
 for(let i=0;i<Math.ceil(size/chunkSize);i++){
   let b=await io(db,(s,f)=>f.get(partKey(id,i)));
   if(!b||await digest(b)!==m.chunks[i]){b=await (await cloud('soundget/'+id+'/'+i)).blob();if(await digest(b)!==m.chunks[i])throw Error('受け取った音が壊れています。もう一度受け取ります');await io(db,(s,f)=>f.put(b,partKey(id,i)))}
   parts.push(b);status.busy.set(piece,(i+1)*chunkSize/size);changed();
 }
 const file=new Blob(parts);if(file.size!==size||await digest(file)!==hash)throw Error('受け取った音が一致しません');const inside=await unpack(file);if(inside.piece!==piece||inside.version!==version)throw Error('受け取った音が一致しません');
 const old=await io(db,(s,f,t)=>t.get(here(piece))),kept=old&&!old.gone?await io(db,(s,f)=>f.get(here(piece))):null;
 // The cover may have come by itself, and be newer than the one that travelled with the sound.
 const apart=await io(db,(s,f,t)=>t.get(['piece-about',piece])),about=inside.music.about?joinAbout(cleanAbout(inside.music.about),apart&&cleanAbout(apart)):apart?cleanAbout(apart):null;
 // The pictures are taken out of the parcel: a piece opens as fast as before, and they can go alone.
 const {print,...music}=inside.music,paper=print&&paperGoes(about)?takePrint(print):null,own=print?await pack({...inside,music,type:inside.type}):file;
 // The same version once more, with or without pictures: what is kept for comparison stays as it is.
 const same=kept&&old.version===version;
 const put=(keep,paper)=>io(db,(s,f,t)=>{if(about)t.put(about,['piece-about',piece]);putPrint(f,t,piece,paper);
   for(let i=0;i<parts.length;i++)f.delete(partKey(id,i));if(same);else if(keep)f.put(kept,before(piece));else f.delete(before(piece));f.put(own,here(piece));
   t.put({piece,id,version,title:label.title,seconds:label.seconds,size:own.size+(paper?.row.size??0),at:new Date().toISOString(),words:music.words??'',about:aboutOf(about),art:artOf(about),hasPdf:!!music.pdf?.data,hasPaper:!!paper,noPaper:!paper&&typeof music.noPrint==='string'?music.noPrint.slice(0,80):'',fresh:true,older:same?old.older??null:keep?{version:old.version,size:old.size}:null},here(piece))});
 // One version back is kept for comparison, unless the device is full.
 try{await put(!!kept&&!same,paper)}catch{try{await put(false,paper)}catch{await put(false,null)}}
 navigator.storage?.persist?.().catch(()=>{});
}
let running=null,again=false;
/** Send, look, fetch. Runs whenever there may be a line; never throws. */
export function sync(db,wanted){
 if(running){again=again||wanted||true;return running}
 return running=(async()=>{
   if(!db||!signedIn())return;
   try{
     await syncNotes(db);status.cloud=await post('list');status.error='';changed();
     const have=new Map((await pieces(db)).map(r=>[r.piece,r])),auto=localStorage.getItem('kanade-listen-auto')!=='off';
     for(const s of status.cloud.sounds){
       if(s.state!=='ready')continue;const h=have.get(s.piece);
       if(h?.id===s.id&&!(h.gone&&wanted===s.piece)){if(!s.mine&&!h.gone)await post('got/'+s.id,s.hash);continue}
       if(!auto&&wanted!==s.piece)continue;
       try{status.busy.set(s.piece,0);changed();await fetchSound(db,s);await post('got/'+s.id,s.hash)}finally{status.busy.delete(s.piece);changed()}
     }
     status.cloud=await post('list');
   }catch(e){status.error=!signedIn()?'':e.status===404?'クラウド側がまだこの機能に対応していません':e instanceof TypeError||/fetch/i.test(e.message)?'':e.message}
 })().catch(()=>{}).finally(()=>{running=null;changed();if(again){const w=again===true?undefined:again;again=false;sync(db,w)}});
}
