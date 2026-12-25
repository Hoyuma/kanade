// The phone's side of a piece, as this PC keeps it: whether the finished sound
// is sent, and what was asked for while listening. The page does the sending.
import {createHash} from 'node:crypto';
import {forPhone} from '../app/about.mjs';
import {partList} from '../app/sound-parcel.mjs';
export async function phone(store,action,id,x){
 // The covers and facts of the pieces that phones have, by a mark that changes with them. want: one of them whole.
 if(action==='abouts'){
   const out=[];for(const p of x.want?[{piece:x.want}]:await store.list()){const m=await store.meta(p.piece);if(!m.phone?.on)continue;const about=forPhone(m.about);out.push({piece:p.piece,sum:createHash('sha256').update(JSON.stringify(about)).digest('hex'),...(x.want?{about}:{})})}
   return {pieces:out};
 }
 if(action==='phones'){
   const out=[];
   for(const p of await store.list()){
     const m=await store.meta(p.piece),asked=(m.requests??[]).filter(r=>r.phone);if(!m.phone?.on&&!asked.length&&!m.done)continue;
     const answers=asked.filter(r=>r.done&&!r.told).map(r=>({id:r.id,rev:r.rev??1,reply:r.reply??'',version:r.doneVersion??m.version})),sent=m.phone?.sent?.version??0;
     // A new sound goes by itself only when it answers something. Every edit would be too many.
     const again=m.phone?.on&&m.versions.some(v=>v.version===m.phone.again&&!v.missing)?m.phone.again:null,due=!!m.phone?.on&&(!!m.phone.want||sent!==m.version&&asked.some(r=>r.done&&(r.doneVersion??0)>sent));
     // What an AI has marked as finished goes by itself, unless the user took this piece off the phone.
     const byAI=m.versions[0]?.by!=='あなた',finished=m.done&&m.done.version>sent&&(m.phone?.on??byAI)?m.done.version:null;
     out.push({finished,apart:m.phone?.apart??[],piece:p.piece,title:m.title,version:m.version,changed:m.versions.at(-1).at,on:!!m.phone?.on,want:!!m.phone?.want,sent:m.phone?.sent??null,again,purge:!!m.phone?.purge,due,answers});
   }
   return {pieces:out};
 }
 if(action==='phoneSet'){const {on,want,apart,again,purge}=x;if(apart!=null){const {piece}=await store.load(id);if(!partList(apart)||apart.some(p=>!piece.parts.some(q=>q.id===p)))throw Error('分けて送るパートを確認してください')}
   const m=await store.phone(id,{...(apart?{apart}:{}),...(typeof on==='boolean'?{on}:{}),...(typeof want==='boolean'?{want}:{}),...(typeof purge==='boolean'?{purge}:{}),...(Number.isInteger(again)?{again}:{})});return {phone:m}}
 if(action==='phoneSent'){if(!Number.isInteger(x.version))throw Error('版を確認してください');return {phone:await store.phone(id,{want:false,again:null,sent:{version:x.version,id:String(x.parcel).slice(0,64),pictures:!!x.pictures,at:new Date().toISOString()}})}}
 if(action==='phoneTold'){await store.requests(id,l=>l.map(r=>r.id===x.request&&r.phone&&r.done&&(r.rev??1)===x.rev?{...r,told:true}:r));return {ok:true}}
 if(action==='phoneNote'){
   // The same writing may come twice, an older one after a newer one.
   const n=x.note,rev=n.rev;if(!/^[a-zA-Z0-9_-]{1,64}$/.test(n.id)||!Number.isInteger(rev))throw Error('指示を確認してください');
   try{await store.meta(id)}catch{return {state:'elsewhere'}}
   let state='open';
   await store.requests(id,l=>{
     const old=l.find(r=>r.id===n.id);
     if(old?.done){state='done';return n.rev>(old.rev??1)?l.map(r=>r===old?{...r,told:false}:r):l}
     if(old&&(old.rev??1)>=rev)return l;
     if(n.cancel){state='cancelled';return l.filter(r=>r!==old)}
     const {text,from,to,section,parts,heard,at}=n,item={id:n.id,phone:true,rev,text:String(text).slice(0,2000),...(from?{from,to}:{}),...(section?{section}:{}),...(parts?.length?{parts}:{}),heard,at:at??new Date().toISOString()};
     return old?l.map(r=>r===old?item:r):[...l,item];
   });
   return {state};
 }
 throw Error('できない操作です');
}
