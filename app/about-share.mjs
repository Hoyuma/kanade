// 表紙と曲の情報だけを、音とは別にスマホへ届ける。PC はスマホと連携している曲の、変わった分だけを送る。
import {io} from './storage.mjs';
import {cloud,desktop,host,signedIn} from './sync.mjs';
import {cleanAbout,joinAbout,paperGoes,settleTags} from './about.mjs';
import {putPrint} from './print-store.mjs';
let busy=false,again=false,timer,soon=null;const heard=new Set();
/** PC: what the cloud holds, and how many phones have it. Kept to see what has changed without asking. */
export const aboutState={error:'',phones:0,have:new Map(),mine:new Map(),at:0};
export const onAbout=f=>(heard.add(f),()=>heard.delete(f));
const say=async x=>(await cloud('about',JSON.stringify(x))).json();
/** Something was changed on this PC. The last state goes, once, a moment later. */
export function pokeAbout(){clearTimeout(timer);timer=setTimeout(()=>syncAbout(soon,true),2500)}
/** For the page 同期と保存. */
export function aboutStage(piece){
 const mine=aboutState.mine.get(piece),there=aboutState.have.get(piece);if(!mine)return '';
 if(aboutState.error)return '表紙と情報　'+aboutState.error;if(there?.sum!==mine)return '表紙と情報　これから送ります';
 return !aboutState.phones?'表紙と情報　クラウドが受付':there.got>=aboutState.phones?'表紙と情報　スマホに届いた':there.got?'表紙と情報　'+there.got+' / '+aboutState.phones+' 台に届いた':'表紙と情報　クラウドが受付　スマホは未受信';
}
async function hand(force){
 const {compose}=await import('./sound-send.mjs');let {pieces}=await compose('abouts',{});aboutState.mine=new Map(pieces.map(p=>[p.piece,p.sum]));
 const behind=()=>[...aboutState.mine].filter(([p,s])=>aboutState.have.get(p)?.sum!==s).map(([p])=>p),gone=()=>pieces.length?[...aboutState.have.keys()].filter(p=>!aboutState.mine.has(p)):[],take=r=>{aboutState.phones=r.phones;aboutState.have=new Map(r.have.map(h=>[h.piece,h]));aboutState.at=Date.now()};
 // Asked when something may have changed there, or when a phone has not said yet that it has it.
 const waiting=[...aboutState.have.values()].some(h=>h.got<aboutState.phones),old=Date.now()-aboutState.at>(waiting?55000:600000);
 if(!aboutState.at||force||old||behind().length||gone().length)take(await say({list:true,drop:aboutState.at?gone():[]}));
 for(let turn=0;turn<200;turn++){
   const l=behind();if(!l.length)break;const put=[];let size=0;
   for(const piece of l){const {pieces:[p]}=await compose('abouts',{want:piece});if(!p){aboutState.mine.delete(piece);continue}aboutState.mine.set(piece,p.sum);const n=JSON.stringify(p.about).length;if(put.length&&size+n>900000||put.length>=30)break;put.push(p);size+=n}
   if(!put.length)break;take(await say({put}));
 }
 if(gone().length)take(await say({drop:gone()}));
}
const key=p=>['piece-about',p],rowKey=p=>['listen',p];
/** Into the row of a piece that is on this phone. One that was removed here stays removed. */
export function showAbout(row,about,view,art){return row&&!row.gone?{...row,about:view(about),art:art(about)}:null}
async function fetchNew(db){
 const {aboutOf,artOf}=await import('./listen-store.mjs');let any=false;
 for(let turn=0;turn<300;turn++){
   const since=await io(db,(s,f,t)=>t.get(['about-seq']))??0,r=await say({since}),rows=(Array.isArray(r.rows)?r.rows:[]).filter(x=>/^p-[0-9a-f]{8}$/.test(x?.piece)).map(x=>({piece:x.piece,about:cleanAbout(x.about)}));
   // What came, and how far we are, are written together. The next question tells the cloud that it is kept.
   await io(db,(s,f,t)=>{for(const x of rows){const k=t.get(key(x.piece));k.onsuccess=()=>{const a=k.result?joinAbout(cleanAbout(k.result),x.about):x.about;t.put(a,key(x.piece));
     // The user has stopped the pictures of the original print: they leave this phone too.
     if(!paperGoes(a))putPrint(f,t,x.piece,null);const q=t.get(rowKey(x.piece));q.onsuccess=()=>{const row=showAbout(q.result,a,aboutOf,artOf);if(row)t.put(row,rowKey(x.piece))}}}return t.put(r.seq,['about-seq'])});
   if(rows.length)any=true;if(!r.more&&r.seq===since)break;
 }
 return any;
}
export async function syncAbout(db,force=false){
 soon=db??soon;if(!signedIn()||desktop()&&!host()||!desktop()&&!soon)return;if(busy){again=true;return}busy=true;const was=JSON.stringify([aboutState.error,[...aboutState.have.values()]]);let any=false;
 try{if(desktop())await hand(force);else any=await fetchNew(soon);aboutState.error=''}
 catch(e){aboutState.error=e.status===404?'クラウドの更新を待っています':e.status===507?'クラウドの置き場がいっぱいです':'あとで送ります'}
 finally{busy=false;if(any||JSON.stringify([aboutState.error,[...aboutState.have.values()]])!==was)for(const f of heard)f();if(again){again=false;syncAbout(soon,force)}}
}
/** Decided on this phone: it shows at once, and the home PC hears of it. */
export async function decideHere(piece,picks){
 const {aboutOf,artOf}=await import('./listen-store.mjs'),{decideTags}=await import('./tag-asks.mjs');
 await io(soon,(s,f,t)=>{const k=t.get(key(piece));k.onsuccess=()=>{if(!k.result)return;const a=settleTags(cleanAbout(k.result),picks);t.put(a,key(piece));const q=t.get(rowKey(piece));q.onsuccess=()=>{const row=showAbout(q.result,a,aboutOf,artOf);if(row)t.put(row,rowKey(piece))}};return k});await decideTags(piece,picks);
}
