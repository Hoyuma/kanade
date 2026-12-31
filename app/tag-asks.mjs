// 「結にタグを頼む」を、スマホと持ち出し用 PC からホストへ。クラウドには曲の番号だけを預ける。
// ホストの奏は、開いている間に頼みを取りに行き、自分の手元のデータで結を動かす。
import {cloud,desktop,host,signedIn} from './sync.mjs';
const say=async x=>(await cloud('tagask',JSON.stringify(x))).json(),compose=async(...a)=>(await import('./sound-send.mjs')).compose(...a);
export const remote=()=>!host()||!desktop();
/** This device's request as it is known now. ask: null, or {id,state,done,total,found,note,ahead}; host: ms since the home PC was last there. */
export const asked={ask:null,host:null,error:'',busy:false};
let timer=null;const heard=new Set(),tell=()=>{for(const f of heard)f()};export const onAsked=f=>(heard.add(f),()=>heard.delete(f));
const live=()=>['waiting','working','stopping'].includes(asked.ask?.state);
async function talk(x){
 if(!signedIn()){asked.error='';return}const was=JSON.stringify([asked.ask,asked.host>180000,asked.error]);
 try{const r=await say(x),before=asked.ask?.state;asked.ask=r.ask;if(r.ask?.state==='done'&&before!=='done')bring();asked.host=r.host;asked.error=''}
 catch(e){asked.error=e.status===404?'クラウドの奏がまだ新しくなっていません。しばらくして試してください':e.status===429?'頼みが多すぎます。先の頼みが終わってから試してください':'クラウドにつながりません。つながると分かります'}
 clearTimeout(timer);if(live())timer=setTimeout(()=>talk({}),document.hidden?30000:5000);if(JSON.stringify([asked.ask,asked.host>180000,asked.error])!==was)tell();
}
// The suggestions come the way covers and facts do: ask for them now, and once more in a moment.
function bring(){for(const ms of [0,6000])setTimeout(()=>desktop()?import('./piece-sync.mjs').then(m=>m.passPieces()).catch(()=>{}):import('./about-share.mjs').then(m=>m.syncAbout(null,true)).catch(()=>{}),ms)}
export const look=()=>remote()?talk({}):undefined;
export async function askHost(pieces,pdf){if(!signedIn())throw Error('ログインすると、ホストの PC に頼めます');if(asked.busy||live())return;asked.busy=true;try{await talk({ask:{id:'q-'+crypto.randomUUID(),pieces:pieces.slice(0,300),pdf}});if(!asked.ask&&asked.error)throw Error(asked.error)}finally{asked.busy=false}}
export const stopAsk=()=>asked.ask&&talk({stop:asked.ask.id});
export const readAsk=()=>asked.ask&&talk({read:asked.ask.id});
/** What was decided on a phone goes to the home PC, which keeps the suggestions. Kept here until the cloud has it. */
const key='kanade-tag-decides',kept=()=>{try{return JSON.parse(localStorage.getItem(key))??[]}catch{return []}},keep=l=>{try{localStorage.setItem(key,JSON.stringify(l))}catch{}};
export async function decideTags(piece,picks){keep([...kept().filter(d=>d.piece!==piece||!Object.hasOwn(picks,d.name)),...Object.entries(picks).map(([name,on])=>({piece,name,on}))]);await passDecides()}
export async function passDecides(){const l=kept().slice(0,400);if(!l.length||!signedIn())return;try{await say({decide:l});const sent=new Set(l.map(d=>JSON.stringify(d)));keep(kept().filter(d=>!sent.has(JSON.stringify(d))))}catch{}}
// ---- The home PC
let passing=false,soon=null,told='',images=async()=>({});export const pagesFrom=f=>images=f;
export async function serveAsks(){
 if(passing||!desktop()||!host()||!signedIn())return;passing=true;let quick=false;
 try{
   const local=await compose('tagJob',{}),mine=local.ask?{id:local.ask,state:local.state,done:local.done,total:local.total,found:local.found,note:local.error||local.note||''}:undefined;
   // What was found goes on its way before the word that it is done.
   if(mine&&mine.state!=='working'&&told!==mine.id+mine.state){await Promise.all([import('./about-share.mjs').then(m=>m.syncAbout(null,true)),import('./piece-sync.mjs').then(m=>m.passPieces())]).catch(()=>{});told=mine.id+mine.state}
   let r=await say({host:true,...(mine?{report:mine}:{})});
   if(r.decides.length){const by=new Map();for(const d of r.decides){if(!by.has(d.piece))by.set(d.piece,{});by.get(d.piece)[d.name]=d.on}for(const [piece,decide] of by)await compose('about',{piece,decide}).catch(()=>{});r=await say({host:true,decided:r.decides.map(d=>[d.piece,d.name])});(await import('./about-share.mjs')).pokeAbout()}
   const running=local.state==='working',row=r.asks.find(a=>a.id===local.ask);quick=r.asks.length>0||running;
   if(running){if(local.ask&&(!row||row.state==='stopping'))await compose('tagJob',{stop:true});return}
   for(const a of r.asks)if(a.state==='stopping'&&a.id!==local.ask)await say({host:true,report:{id:a.id,state:'stopped',done:0,total:0,found:0}});
   const next=r.asks.find(a=>a.state!=='stopping'&&(a.id!==local.ask||a.state==='waiting'));if(!next)return;
   const base={id:next.id,done:0,total:next.pieces.length,found:0},home=new Map((await compose('home')).pieces.map(p=>[p.piece,p])),linked=next.kind==='mobile'?new Set((await compose('phones')).pieces.filter(p=>p.on).map(p=>p.piece)):null,l=next.pieces.filter(p=>home.has(p)&&(!linked||linked.has(p)));
   if(!l.length)return void await say({host:true,report:{...base,state:'error',note:linked?'スマホと連携している曲がありません':'ホストにまだ届いていない曲です'}});
   await say({host:true,report:{...base,state:'working',total:l.length,begin:true,note:'ホストが始めました'}});
   try{await compose('tagJob',{start:l,ask:next.id,images:next.pdf?await images(l.map(p=>home.get(p))):{}})}
   catch(e){await say({host:true,report:{...base,state:'error',note:e.message}})}tell();
 }catch{}finally{passing=false;clearTimeout(soon);if(quick)soon=setTimeout(serveAsks,4000)}
}
