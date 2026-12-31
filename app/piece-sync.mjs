// Carries composed pieces between the host and the PCs taken along, while 奏 is
// open and signed in. What they mean is decided in tools/piece-pair.mjs; the
// cloud only passes them on (cloud/pieces.mjs).
import {cloud,host,rest,signedIn,travelling} from './sync.mjs';
const compose=async(action,data={})=>{const r=await fetch('/vault/compose',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify({action,...data})});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'この PC の保存先につながりません');return r.json()};
const ask=(path,body='{}')=>cloud('piece'+path,body instanceof Uint8Array||typeof body==='string'?body:JSON.stringify(body)),say=async(...a)=>(await ask(...a)).json();
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),base64=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)};
/** For the screen: '' when all is well, the pieces the cloud holds for the host, those still on their way. */
export const pieceState={error:'',held:new Set(),travels:0,at:null};
const watchers=new Set();export const onPieces=f=>{watchers.add(f);return ()=>watchers.delete(f)};
const tell=()=>{for(const f of watchers)f()};
let last=null;
const knownTo=s=>Object.fromEntries(Object.entries(s.heads).filter(([,h])=>h.same).map(([k,h])=>[k,h.sum]));
async function asHost(){
 const s=last=await say('state');pieceState.travels=s.travels;
 for(const o of s.offers){const body=await (await ask('offered/'+o.id)).json();await say('answer/'+o.id,await compose('pairTake',{offer:o.id,body}))}
 if(!s.travels)return;
 for(const h of await compose('pairHeads',{known:knownTo(s)})){
   const {need}=await say('head/'+h.piece,{head:h.head,sum:h.sum});s.heads[h.piece]={sum:h.sum,same:true};
   if(need){const f=await compose('pairVersion',{piece:h.piece,version:h.version});if(f.data)await say('file/'+h.piece+'_'+h.version,bytes(f.data))}
 }
 for(const file of s.wants.slice(0,30)){const [piece,v]=file.split('_'),f=await compose('pairVersion',{piece,version:+v}).catch(()=>({}));if(f.data)await say('file/'+file,bytes(f.data))}
}
async function asTravel(){
 let s=last=await say('state'),news=false;
 for(const o of s.offers.filter(o=>o.answer)){await compose('pairAnswer',{offer:o.id,answer:o.answer});await say('read/'+o.id);news=true}
 if(news)s=last=await say('state');
 const there=new Set(s.files.map(f=>f.file)),fetched=async file=>base64(new Uint8Array(await (await ask('fetch/'+file)).arrayBuffer()));
 for(const h of s.heads){
   const file=h.piece+'_'+h.version;if(h.version!=null&&!there.has(file))continue; // Its music is still on the way.
   const {head,sum}=await say('take/'+h.piece),{want}=await compose('pairArrive',{head,sum,...(h.version!=null?{data:await fetched(file)}:{})});news=true;
   if(want.length)await say('want/'+h.piece,{versions:want});
   if(h.version!=null){await say('have/'+file);there.delete(file)}await say('got/'+h.piece,{sum});
 }
 const waits=new Set(s.heads.map(h=>h.piece+'_'+h.version));
 for(const file of [...there].filter(f=>!waits.has(f)).slice(0,30)){const [piece,v]=file.split('_');await compose('pairOlder',{piece,version:+v,data:await fetched(file)});await say('have/'+file)}
 const sent=new Set(s.offers.filter(o=>!o.answer).map(o=>o.id)),held=new Set();
 for(const o of await compose('pairOut')){if(!sent.has(o.id)){await say('offer/'+o.id,o.body);s.offers.push({id:o.id,piece:o.piece})}held.add(o.piece)}
 pieceState.held=held;return news;
}
let busy=false,again=false;
export async function passPieces(){
 if(busy){again=true;return}if(!signedIn()||!host()&&!travelling())return;busy=true;
 try{pieceState.tried=Date.now();if(host())await asHost();else await asTravel();pieceState.error='';pieceState.at=Date.now()}
 catch(e){pieceState.error=e.status===404?'クラウドが作曲の同期にまだ対応していません。奏のクラウドの更新が必要です。':e.status===403?'':e.message}
 finally{busy=false;tell();if(again){again=false;setTimeout(passPieces,300)}}
}
/** Whether something was written on this PC that the cloud does not have. Asks only this PC. */
export async function piecesDue(){
 if(busy||!signedIn()||rest.until>Date.now()||!host()&&!travelling())return;if(!last)return passPieces();
 if(pieceState.error&&Date.now()-(pieceState.tried??0)<300000)return;
 const out=host()?last.travels?(await compose('pairHeads',{known:knownTo(last)})).length:0:(await compose('pairOut')).filter(o=>!last.offers.some(x=>x.id===o.id)).length;
 if(out)return passPieces();
}
export const pieceClash=piece=>compose('pairClash',{piece});
export const chooseSides=async(piece,picks)=>{const r=await compose('pairChoose',{piece,picks});passPieces();return r};
/** 第13版, or 手元の2 for a change that the host has not numbered yet. */
export const versionText=v=>v>900000?'手元の'+(v-900000):'第'+v+'版';
