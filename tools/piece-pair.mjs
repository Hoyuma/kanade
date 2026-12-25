// Composed pieces on two computers. The host keeps the originals and numbers the
// versions. A PC taken along holds copies, goes on without a connection, and
// hands its changes in; the host joins them part by part or says what stands in
// the way. The page carries the messages (app/piece-sync.mjs); nothing here
// speaks to a network. Every step may be repeated, or cut off at any point.
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {mkdir,readFile,readdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync,gzipSync} from 'node:zlib';
import {settle} from '../engine/notation.mjs';
import {merge} from '../engine/piece.mjs';
import {OWN,isOwn,waiting} from './pieces.mjs';
import {cleanAbout,joinAbout,missingIn} from '../app/about.mjs';
import {foreignSounds,takeSounds} from './my-sounds.mjs';
/** Raise this when a stored piece gets something that an older 奏 would lose by
 *  saving it. A computer with a lower number then opens such pieces read-only. */
export const FORMAT=1;
const sha=x=>createHash('sha256').update(x).digest('hex'),same=(a,b)=>JSON.stringify(settle(structuredClone(a)))===JSON.stringify(settle(structuredClone(b)));
const zip=piece=>gzipSync(JSON.stringify(piece)).toString('base64');
const unzip=(data,most=2e8)=>settle(JSON.parse(gunzipSync(Buffer.from(data,'base64'),{maxOutputLength:most}).toString('utf8')));
const me='あなた',pieceOk=id=>{if(!/^p-[0-9a-f]{8}$/.test(id))throw Error('曲の指定を確認してください');return id};
export function pairing(store){
 const {locked,put,write,slice,replace,file}=store.inner;
 const bytes=(id,v)=>readFile(file(id,v)),here=id=>existsSync(join(store.dir(pieceOk(id)),'piece.json'));
 // ==== The host =========================================================================
 /** What the others need to know of a piece, and a sum that changes with it. */
 const sounds=new Map();
 async function heads(){
   const out=[];
   for(const p of await store.list()){
     const m=await store.meta(p.piece),key=p.piece+'/'+m.version;
     if(!sounds.has(key))try{const {piece}=await store.load(p.piece,m.version);sounds.set(key,piece.parts.some(q=>q.inst.startsWith('u_'))?piece.parts.map(q=>({inst:q.inst})):[])}catch{continue}
     const head={piece:p.piece,format:FORMAT,created:m.created,title:m.title,version:m.version,versions:m.versions.map(({version,by,summary,at,name,from})=>({version,by,summary,at,...(name?{name}:{}),...(from?{from}:{})})),
       locks:m.locks,requests:m.requests??[],...(m.done?{done:m.done}:{}),...(m.phone?{phone:m.phone}:{}),...(m.about?{about:m.about}:{}),aboutKnown:true,sounds:foreignSounds({parts:sounds.get(key)})};
     out.push({piece:p.piece,version:m.version,changed:p.changed,sum:sha(JSON.stringify(head)),head});
   }
   // Only what lies in the trash counts as removed. A folder that cannot be read,
   // or a new and empty one, must never clear the other computers.
   const kept=new Set(out.map(h=>h.piece));
   for(const n of await readdir(join(store.home,'trash')).catch(()=>[])){const id=/^(p-[0-9a-f]{8})-\d+$/.exec(n)?.[1];if(id&&!kept.has(id)&&!here(id)){kept.add(id);const head={piece:id,gone:true};out.push({piece:id,sum:sha(JSON.stringify(head)),head})}}
   return out;
 }
 async function version(id,v){const m=await store.meta(id);return m.versions.some(x=>x.version===v)?{data:(await bytes(id,v)).toString('base64')}:{none:true}}
 /** One change handed in. The same one again gets the same answer. */
 async function take(offer,o){
   if(!/^o-[0-9a-f-]{8,40}$/.test(offer))throw Error('変更の指定を確認してください');
   if((o.format??0)>FORMAT)return {state:'old'};
   if(o.do)return wishFrom(o);
   const id=pieceOk(o.piece);await takeSounds(o.sounds);const next=unzip(o.data),aside=o.aside&&unzip(o.aside);
   const info={by:String(o.by??me).slice(0,60),summary:o.summary,name:o.name?String(o.name).slice(0,60):undefined,offer};
   const finish=(m,v)=>{if(o.done)m.done={version:v,by:String(o.done).slice(0,60),at:new Date().toISOString()}};
   if(!here(id)){
     if(o.base!=null)return {state:'gone'};
     await mkdir(join(store.dir(id),'versions'),{recursive:true,mode:0o700});
     return locked(id,async()=>{const m={id,created:new Date().toISOString(),locks:[],versions:[],...(o.about?{about:cleanAbout(o.about)}:{})},v=await put(id,m,next,info);finish(m,v);await write(id,m);return {state:'done',version:v}});
   }
   return locked(id,async()=>{
     const {meta:m,piece:head}=await store.load(id),was=m.versions.find(v=>v.offer===offer);
     if(was)return {state:'done',version:was.version};
     if(o.base==null){
       // A folder copied by hand: nothing new if the host has been there itself.
       for(const v of m.versions.slice(-40).reverse())if(same(next,v.version===m.version?head:(await store.load(id,v.version)).piece))return {state:'done',version:m.version};
       return {state:'exists'};
     }
     if(!m.versions.some(v=>v.version===o.base))return {state:'behind',head:m.version};
     let piece=next;
     if(o.base!==m.version){const r=merge((await store.load(id,o.base)).piece,next,head);if(r.conflicts.length)return {state:'behind',head:m.version};piece=r.piece}
     // The user may have locked a part here that an AI has written to over there.
     if(o.ai){const ids=[...new Set(m.locks.filter(l=>slice(head,l)!==slice(piece,l)).map(l=>l.part))];if(ids.length)return {state:'locked',head:m.version,ids}}
     if(aside)await put(id,m,aside,{by:info.by,summary:'持ち出し用の PC で選ばなかった方'});
     const v=same(piece,head)&&!aside?m.version:await put(id,m,piece,info);
     if(v===m.versions.at(-1).version)m.versions.at(-1).offer=offer;finish(m,v);await write(id,m);return {state:'done',version:v};
   });
 }
 async function wishFrom(o){
   const id=pieceOk(o.piece);if(!here(id))return {state:'done'};
   if(o.do==='trash'){await store.trash(id);return {state:'done'}}
   await locked(id,async()=>{
     const {meta:m,piece}=await store.load(id),part=p=>piece.parts.some(x=>x.id===p);
     if(o.do==='lock'&&part(o.lock?.part)){const l={part:o.lock.part,...(Number.isInteger(o.lock.from)&&Number.isInteger(o.lock.to)?{from:o.lock.from,to:o.lock.to}:{})};if(!m.locks.some(k=>JSON.stringify(k)===JSON.stringify(l)))m.locks.push(l)}
     if(o.do==='unlock')m.locks=m.locks.filter(l=>l.part!==o.part);
     if(o.do==='name'){const v=m.versions.find(v=>v.version===o.version);if(v)v.name=String(o.name).slice(0,60)}
     if(o.do==='done'&&m.versions.some(v=>v.version===o.version))m.done={version:o.version,by:String(o.by??'').slice(0,60),at:new Date().toISOString()};
     if(o.do==='phone')m.phone={...m.phone,...Object.fromEntries(['on','want'].filter(k=>typeof o.phone?.[k]==='boolean').map(k=>[k,o.phone[k]])),...(Array.isArray(o.phone?.apart)?{apart:o.phone.apart.filter(p=>/^\w{1,24}$/.test(p)).slice(0,64)}:{})};
     if(o.do==='about')m.about=joinAbout(m.about,cleanAbout(o.about));
     if(o.do==='request'&&/^[\w-]{1,64}$/.test(o.request?.id)){
       const l=m.requests??=[],i=l.findIndex(r=>r.id===o.request.id),r={...o.request,text:String(o.request.text??'').slice(0,2000)};
       // An answer that was given here, or a newer writing from a phone, stays.
       if(i<0)l.push(r);else if(!l[i].done&&(l[i].rev??1)<=(r.rev??1))l[i]=r;
     }
     if(o.do==='unrequest')m.requests=(m.requests??[]).filter(r=>r.id!==o.request||r.done&&r.phone&&!r.told);
     await write(id,m);
   });
   return {state:'done'};
 }
 // ==== A PC taken along ==================================================================
 const own=m=>m.versions.filter(v=>isOwn(v.version)),mine=m=>own(m).filter(v=>!v.became);
 /** Pieces from before this PC was one to take along: their numbers mean nothing to the host. */
 async function renumber(id,m){
   if(m.remote||m.versions.every(v=>isOwn(v.version)))return false;
   const up=v=>v!=null&&!isOwn(v)?v+OWN:v;
   for(const v of m.versions)if(!isOwn(v.version)&&!existsSync(file(id,up(v.version))))await replace(file(id,up(v.version)),await bytes(id,v.version));
   m.versions=m.versions.map(v=>({...v,version:up(v.version),...(v.from?{from:up(v.from)}:{})}));m.version=up(m.version);m.own=Math.max(m.own??0,...m.versions.map(v=>v.version));
   if(m.done)m.done.version=up(m.done.version);delete m.phone?.sent;await write(id,m);return true;
 }
 async function another(id){
   const to='p-'+randomUUID().slice(0,8),m=await store.meta(id);await renumber(id,m);
   Object.assign(m,{id:to,title:m.title});delete m.offer;await write(id,m);await rename(store.dir(id),store.dir(to));return to;
 }
 /** Bring together what the host has and what was changed here. */
 async function join2(id,m){
   const top=m.versions.findLast(v=>!isOwn(v.version))?.version;if(top==null||m.offer||m.await&&m.await>top)return;delete m.await;
   const settleOn=()=>{for(const v of mine(m))v.became=top;m.version=top;m.remote={version:top};delete m.clash;delete m.barred};
   if(!waiting(m))return settleOn();
   if(m.remote?.version===top&&!m.barred){delete m.clash;return}
   const [base,ours,theirs]=[(await store.load(id,m.remote?.version??top)).piece,(await store.load(id,m.version)).piece,(await store.load(id,top)).piece];
   if(same(ours,theirs))return settleOn();
   const r=merge(base,ours,theirs),differ=(m.barred??[]).filter(p=>JSON.stringify([ours.parts.find(x=>x.id===p),ours.mix[p]])!==JSON.stringify([theirs.parts.find(x=>x.id===p),theirs.mix[p]])),ids=[...new Set([...r.conflicts,...differ])];
   if(ids.length){m.clash={base:m.remote?.version??top,mine:m.version,theirs:top,ids,...(differ.length?{locked:differ}:{})};return}
   delete m.clash;delete m.barred;if(same(r.piece,theirs))return settleOn();
   if(!same(r.piece,ours)){const ai=mine(m).some(v=>!v.user&&v.by!==me);await put(id,m,r.piece,{by:'奏',summary:'ホストの変更と合わせた',user:!ai})}
   m.remote={version:top};
 }
 /** The newest state of a piece at the host, with the bytes of its newest version. */
 async function arrive({head,sum,data}){
   const id=pieceOk(head.piece);
   if(head.gone){
     if(!here(id))return {want:[]};
     const keep=await locked(id,async()=>{const m=await store.meta(id);if(!m.remote)return true;if(!waiting(m))return false;
       // Changed here while it was removed there: it goes back as a piece of its own.
       for(const v of m.versions)delete v.missing;delete m.offer;delete m.await;delete m.clash;m.outbox=[];await write(id,m);return 'copy'});
     if(keep==='copy'){const to=await orphan(id);return {want:[],copy:to}}
     if(!keep)await store.trash(id,{quiet:true});return {want:[]};
   }
   // Removed here, and the host has not heard of it yet.
   if(left().some(x=>x.piece===id))return {want:[]};
   await takeSounds(head.sounds);const piece=unzip(data);
   if(here(id)){const m=await store.meta(id);if(!m.remote&&!m.offer){
     const now=(await store.load(id)).piece;
     // Copied by hand from the host, or two pieces that happen to share an id.
     if(!same(now,piece))await another(id);else await locked(id,async()=>{const m=await store.meta(id);await renumber(id,m);for(const v of m.versions)v.became=head.version;m.remote={version:head.version};await write(id,m)});
   }}
   await mkdir(join(store.dir(id),'versions'),{recursive:true,mode:0o700});
   return locked(id,async()=>{
     const m=here(id)?await store.meta(id):{id,created:head.created,locks:[],versions:[]};
     await replace(file(id,head.version),Buffer.from(data,'base64'));
     const official=head.versions.filter(v=>Number.isInteger(v.version)&&v.version>0&&!isOwn(v.version)).map(v=>({...v,...(existsSync(file(id,v.version))?{}:{missing:true})}));
     // What is kept as a base for changes here stays, even if the host let go of it.
     const base=m.versions.filter(v=>!isOwn(v.version)&&[m.remote?.version,m.clash?.base].includes(v.version)&&!official.some(o=>o.version===v.version));
     m.versions=[...[...base,...official].sort((a,b)=>a.version-b.version),...own(m)];
     if(!m.version)m.version=head.version;if(!waiting(m)&&!m.offer)m.title=head.title;
     if(!m.outbox?.length)Object.assign(m,{locks:head.locks??[],requests:head.requests??[],phone:head.phone,done:isOwn(m.done?.version??0)?m.done:head.done});
     // The newer of each place stays. What only this PC knows is told once more, to a host that understands it.
     if(head.about)m.about=joinAbout(m.about,cleanAbout(head.about));
     if(head.aboutKnown&&m.about&&!m.outbox?.some(x=>x.do==='about')){const more=missingIn(head.about&&cleanAbout(head.about),m.about);if(more)(m.outbox??=[]).push({id:'o-'+randomUUID(),do:'about',about:more})}
     if((head.format??0)>FORMAT)m.closed=true;else delete m.closed;delete m.hostOld;m.remote??={version:head.version};
     // Written down first: a stop in between is made good when it arrives again.
     delete m.seen;await write(id,m);await join2(id,m);m.seen=sum;await write(id,m);
     return {want:m.versions.filter(v=>v.missing).sort((a,b)=>!!b.name-!!a.name||b.version-a.version).map(v=>v.version).slice(0,400)};
   });
 }
 async function orphan(id){
   const to='p-'+randomUUID().slice(0,8);
   await locked(id,async()=>{const m=await store.meta(id),last=m.versions.at(-1);m.id=to;const mineOnly=own(m).filter(v=>!v.became);m.versions=mineOnly.length?mineOnly:[last];delete m.remote;delete m.seen;await write(id,m)});
   await rename(store.dir(id),store.dir(to));return to;
 }
 async function older(id,v,data){
   unzip(data);return locked(id,async()=>{const m=await store.meta(id),x=m.versions.find(x=>x.version===v);if(!x||isOwn(v))return {ok:false};await replace(file(id,v),Buffer.from(data,'base64'));delete x.missing;await write(id,m);return {ok:true}});
 }
 const left=()=>{try{return JSON.parse(readFileSync(join(store.home,'trashed.json'),'utf8'))}catch{return []}};
 /** What to hand in now. The same list comes again until it is answered. */
 async function outgoing(){
   const out=left().map(x=>({id:x.id,piece:x.piece,body:{format:FORMAT,...x}}));
   for(const p of await store.list()){
     const id=p.piece;
     if(!existsSync(store.dir(id)))continue;
     const x=await locked(id,async()=>{
       const m=await store.meta(id);let touched=!m.remote&&!m.offer&&await renumber(id,m);
       if(m.closed||m.clash||m.await||Date.now()-(m.hostOld??0)<3600000)return null;
       if(!m.offer&&waiting(m)){m.offer={id:'o-'+randomUUID(),version:m.version,base:m.remote?.version??null,...(m.aside?{aside:m.aside}:{})};delete m.aside;touched=true}
       if(touched)await write(id,m);
       if(m.offer){
         const {piece}=await store.load(id,m.offer.version),steps=mine(m).filter(v=>v.version<=m.offer.version),last=steps.at(-1),done=isOwn(m.done?.version??0)&&m.done.version<=m.offer.version&&m.done.version===m.offer.version?m.done.by:undefined;
         return {id:m.offer.id,piece:id,body:{format:FORMAT,piece:id,base:m.offer.base,data:zip(piece),...(m.offer.aside?{aside:(await bytes(id,m.offer.aside)).toString('base64')}:{}),
           by:steps.findLast(v=>v.by!=='奏')?.by??me,summary:[...new Set(steps.filter(v=>v.by!=='奏').map(v=>v.summary).filter(Boolean))].slice(-6).join('／').slice(0,300),name:steps.findLast(v=>v.name)?.name,
           ai:steps.some(v=>!v.user&&v.version>(m.cleared??0)&&v.by!==me&&v.by!=='奏'),...(done?{done}:{}),...(m.offer.base==null&&m.about?{about:m.about}:{}),sounds:foreignSounds(piece)}};
       }
       return m.outbox?.length?{id:m.outbox[0].id,piece:id,body:{format:FORMAT,piece:id,...m.outbox[0]}}:null;
     });
     if(x)out.push(x);
   }
   return out;
 }
 async function answer(offer,a){
   const gone=left();if(gone.some(x=>x.id===offer)){await replace(join(store.home,'trashed.json'),JSON.stringify(gone.filter(x=>x.id!==offer)));return {ok:true}}
   for(const p of await store.list()){
     const m=await store.meta(p.piece),id=p.piece;if(m.offer?.id!==offer&&m.outbox?.[0]?.id!==offer)continue;
     if(a.state==='exists'){await locked(id,async()=>{const m=await store.meta(id);delete m.offer;await write(id,m)});return {ok:true,copy:await another(id)}}
     if(a.state==='gone'){await locked(id,async()=>{const m=await store.meta(id);delete m.offer;await write(id,m)});return {ok:true,copy:await orphan(id)}}
     return locked(id,async()=>{
       const m=await store.meta(id);
       if(m.outbox?.[0]?.id===offer){if(a.state!=='old')m.outbox.shift();else m.hostOld=Date.now();await write(id,m);return {ok:true}}
       if(m.offer?.id!==offer)return {ok:true};
       const sent=m.offer;delete m.offer;
       if(a.state==='done'){
         for(const v of mine(m))if(v.version<=sent.version)v.became=a.version;
         if(isOwn(m.done?.version??0)&&m.done.version<=sent.version){if(m.done.version!==sent.version)(m.outbox??=[]).push({id:'o-'+randomUUID(),do:'done',version:a.version,by:m.done.by});m.done.version=a.version}
         m.remote={version:sent.version};m.await=a.version;
       }else if(a.state==='old')m.hostOld=Date.now();
       else{m.await=a.head;if(sent.aside)m.aside=sent.aside;if(a.state==='locked')m.barred=a.ids}
       await join2(id,m);await write(id,m);return {ok:true};
     });
   }
   return {ok:true};
 }
 /** Both sides of what has to be chosen, for the screen. */
 async function clash(id){
   const m=await store.meta(id),c=m.clash;if(!c)return null;const [ours,theirs]=[(await store.load(id,m.version)).piece,(await store.load(id,c.theirs)).piece],who=l=>l.at(-1)??{};
   const h=who(m.versions.filter(v=>v.version===c.theirs)),o=who(mine(m).filter(v=>v.by!=='奏'));
   return {piece:id,title:m.title,mine:{version:m.version,by:o.by,at:o.at,summary:o.summary},theirs:{version:c.theirs,by:h.by,at:h.at,summary:h.summary},locked:c.locked??[],
     ids:c.ids.map(i=>{const p=ours.parts.find(p=>p.id===i)??theirs.parts.find(p=>p.id===i);return {id:i,part:!!p,name:p?.name??i,mine:ours.parts.some(x=>x.id===i),theirs:theirs.parts.some(x=>x.id===i)}})};
 }
 async function choose(id,picks){
   return locked(id,async()=>{
     const m=await store.meta(id),c=m.clash;if(!c)return {ok:true};
     if(!c.ids.every(i=>['mine','theirs'].includes(picks?.[i])))throw Error('残す方を選んでください');
     const [base,ours,theirs]=[(await store.load(id,c.base)).piece,(await store.load(id,m.version)).piece,(await store.load(id,c.theirs)).piece];
     const r=merge(base,ours,theirs,picks);if(r.conflicts.length)throw Error('合わせられません。もう一度開いて選んでください');
     for(const i of c.locked??[])if(picks[i]==='theirs'){const p=theirs.parts.find(p=>p.id===i),k=r.piece.parts.findIndex(p=>p.id===i);if(p&&k>=0)r.piece.parts[k]=structuredClone(p);else if(p)r.piece.parts.push(structuredClone(p));else if(k>=0)r.piece.parts.splice(k,1);if(theirs.mix[i])r.piece.mix[i]=structuredClone(theirs.mix[i]);else delete r.piece.mix[i]}
     // Whatever is not taken stays among the versions, here and at the host.
     if(Object.values(picks).includes('theirs'))m.aside=m.version;
     delete m.clash;delete m.barred;m.remote={version:c.theirs};
     // From here on it is the user's own decision, whoever wrote it first.
     m.cleared=await put(id,m,settle(r.piece),{by:me,summary:'両方の変更から選んだ',user:true});await write(id,m);return {ok:true,version:m.version};
   });
 }
 const seen=async()=>Object.fromEntries((await Promise.all((await store.list()).map(async p=>[p.piece,(await store.meta(p.piece)).seen]))).filter(x=>x[1]));
 return {heads,version,take,arrive,older,outgoing,answer,clash,choose,seen};
}
