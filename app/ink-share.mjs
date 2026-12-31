// 書き込みを端末どうしで持ち寄る。送るのは、ほかの端末へ渡している曲の分だけ。
import {io} from './storage.mjs';
import {cloud,desktop,signedIn,travelling} from './sync.mjs';
import {inkOk} from './ink-facts.mjs';
import {arrive,blankInk,inkRecord,onEdit,settled} from './piece-ink.mjs';
let db=null,busy=false,again=false,timer,linked=null;const heard=new Set();
export const inkShare={error:''};
/** f(piece) is called when marks of that piece came from elsewhere. */
export const onInk=f=>(heard.add(f),()=>heard.delete(f));
/** Which pieces go to other devices at all. A piece that stays on this PC keeps its marks here. */
async function shared(){
 if(!desktop()||travelling())return ()=>true;
 const [{compose},{pieceState}]=await Promise.all([import('./sound-send.mjs'),import('./piece-sync.mjs')]),on=new Set((await compose('phones')).pieces.filter(p=>p.on).map(p=>p.piece));
 return id=>pieceState.travels>0||on.has(id);
}
/** For the line under the tools. */
export function inkStatus(piece,waiting){
 if(!signedIn())return waiting?'この端末に保存済み　ログインすると共有できます':'この端末に保存済み';
 if(linked&&!linked(piece))return 'この端末だけ　スマホと連携していない曲です';
 if(inkShare.error)return 'この端末に保存済み　'+inkShare.error;
 return waiting?'この端末に保存済み　クラウドへ送ります':'ほかの端末と共有中';
}
export function startInk(library){db=library;onEdit(()=>{clearTimeout(timer);timer=setTimeout(syncInk,1500)})}
/** own: only when marks of this device still wait to be sent. */
export async function syncInk(own=false){
 if(!db||!signedIn())return;if(busy){again=true;return}busy=true;const seen=new Set();
 try{
   linked=await shared();
   for(let turn=0;turn<200;turn++){
     const facts=[];let size=0,left=false,since=0;
     const [all,at]=await Promise.all([io(db,(s,f,t)=>t.getAll(IDBKeyRange.bound(['piece-ink'],['piece-ink',[]]))),io(db,(s,f,t)=>t.get(['ink-seq']))]);since=at??0;
     for(const r of all.map(inkRecord))if(linked(r.piece))for(const id of Object.keys(r.wait)){
       const f=[r.piece,id,r.marks.find(m=>m.id===id)??null,...r.rows[id]];if(!inkOk(f))continue;const n=JSON.stringify(f).length;
       if(facts.length>=300||size&&size+n>400000){left=true;break}facts.push(f);size+=n;
     }
     if(own===true&&!facts.length)break;
     const reply=await (await cloud('ink',JSON.stringify({since,facts}))).json(),rows=[...reply.rows,...reply.now].filter(inkOk),pieces=new Set([...facts,...rows].map(f=>f[0]));
     // The marks and how far we have read are written together, or not at all.
     await io(db,(s,f,t)=>{for(const p of pieces){const q=t.get(['piece-ink',p]);q.onsuccess=()=>{const r=inkRecord(q.result??blankInk(p));settled(r,facts.filter(f=>f[0]===p));if(arrive(r,rows.filter(f=>f[0]===p)))seen.add(p);t.put(r,['piece-ink',p])}}return t.put(reply.seq,['ink-seq'])});
     for(const p of pieces)seen.add(p);inkShare.error='';if(!reply.more&&!left)break;
   }
 }catch(e){inkShare.error=e.status===507?'クラウドの置き場がいっぱいです':e.status===404?'クラウドの更新を待っています':'クラウドへはあとで送ります'}
 finally{busy=false;for(const f of heard)f(seen);if(again){again=false;syncInk()}}
}
