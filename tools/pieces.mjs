// Pieces on disk: the music, every version of it, and what the user has fixed
// in place. Used by the MCP server now and by 奏 later, possibly at once.
// node tools/pieces.mjs                      list
// node tools/pieces.mjs unlock <piece> <part>  only the user takes a lock off
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,readFile,readdir,rename,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync,gzipSync} from 'node:zlib';
import {barOf,dynamicsOf,emptyPiece,format,parse,settle,writingOf} from '../engine/notation.mjs';
import {merge} from '../engine/piece.mjs';
import {aboutView,joinAbout,missingIn} from '../app/about.mjs';
import {loadMine} from './my-sounds.mjs';
import {awayAt,pieceHome} from './role.mjs';
export {pieceHome};
// The host alone hands out the numbers 1, 2, 3 … A PC taken along counts its own
// versions from here, so that both can go on without ever meaning two things by
// one number. When the host has taken one in, it stays loadable as a base.
export const OWN=900000;
export const isOwn=v=>v>OWN;
/** Changes the host does not have yet. */
export const waiting=m=>isOwn(m.version)&&!m.versions.find(v=>v.version===m.version)?.became;
const missing=e=>{if(e.code==='ENOENT')return null;throw e},pause=ms=>new Promise(ok=>setTimeout(ok,ms));
const patient=async work=>{for(let n=0;;n++)try{return await work()}catch(e){if(n>40||!['EPERM','EACCES','EBUSY'].includes(e.code))throw e;await pause(5+n)}};
const replace=async(path,data)=>{const temp=path+'.'+randomUUID();await writeFile(temp,data,{mode:0o600});try{await patient(()=>rename(temp,path))}catch(e){await rm(temp,{force:true});throw e}};
const file=n=>String(n).padStart(5,'0')+'.json.gz';
const slice=(piece,l)=>{
 const p=piece.parts.find(p=>p.id===l.part);if(!p)return null;
 const a=l.from??1,z=l.to??piece.bars,near=x=>{const b=barOf(piece,x.at);return b>=a&&b<=z},rel=x=>[barOf(piece,x.at),x.at-piece.starts[barOf(piece,x.at)]],level=dynamicsOf(p),curve=[];
 for(let b=a;b<=Math.min(z,piece.bars);b++)for(const f of [0,.25,.5,.75])curve.push(Math.round(level(piece.starts[b]+f*(piece.starts[b+1]-piece.starts[b]))*100));
 return JSON.stringify([p.inst,p.notes.filter(near).map(({id,at,...n})=>[...rel({at}),n]),curve,l.from==null?[piece.mix[l.part]??{},writingOf(p)]:0]);
};
// Only answered requests are forgotten, the oldest first. One that still waits never is.
const fewer=list=>{const spare=list.filter(r=>r.done&&!(r.phone&&!r.told)).slice(0,Math.max(0,list.length-60));return list.filter(r=>!spare.includes(r))};
export function pieceStore(home=pieceHome()){
 const away=()=>awayAt(home);
 // What is not a new version of the music travels as a small wish to the host.
 const wish=(m,x)=>{if(away())(m.outbox??=[]).push({id:'o-'+randomUUID(),...x})};
 const dir=id=>{if(typeof id!=='string'||!/^p-[0-9a-f]{8}$/.test(id))throw Error('曲の指定を確認してください。list_pieces が返す piece を使います');return join(home,id)};
 const meta=async id=>JSON.parse(await patient(()=>readFile(join(dir(id),'piece.json'),'utf8')).catch(missing)??'null')??(()=>{throw Error('その曲はありません')})();
 async function locked(id,work){
   const lock=join(dir(id),'.lock');
   for(let n=0;;n++)try{await mkdir(lock);break}catch(e){if(e.code!=='EEXIST')throw e;const s=await stat(lock).catch(missing);if(s&&Date.now()-s.mtimeMs>15000)await rm(lock,{recursive:true,force:true});else if(n>80)throw Error('ほかの作業が保存中です。少し待ってください');else await pause(60)}
   try{return await work()}finally{await rm(lock,{recursive:true,force:true})}
 }
 async function load(id,version){
   loadMine();
   const m=await meta(id),v=version??m.version;if(!m.versions.some(x=>x.version===v))throw Error('第'+v+'版はありません');
   if(m.versions.find(x=>x.version===v).missing)throw Error('第'+v+'版は、まだこの PC に届いていません。ホストとつながると届きます');
   return {meta:m,piece:settle(JSON.parse(gunzipSync(await patient(()=>readFile(join(dir(id),'versions',file(v)))),{maxOutputLength:2e8}).toString('utf8')))};
 }
 // Old unnamed steps go first. Named versions and anything restored from stay.
 async function keep(id,m){
   // A PC taken along follows what the host keeps, and drops only its own old steps.
   if(away()){const old=m.versions.filter(v=>v.became&&v.version!==m.remote?.version);for(const v of old.slice(0,Math.max(0,old.length-40))){m.versions=m.versions.filter(x=>x!==v);await rm(join(dir(id),'versions',file(v.version)),{force:true})}return}
   const loose=m.versions.filter(v=>!v.name&&v.version!==m.version);
   for(const v of loose.slice(0,Math.max(0,loose.length-300))){m.versions=m.versions.filter(x=>x!==v);await rm(join(dir(id),'versions',file(v.version)),{force:true})}
 }
 async function put(id,m,piece,{by,summary,name,from,offer,user}){
   if(away()&&m.closed)throw Error('この曲は、新しい版の奏で書かれています。この PC の奏を更新すると直せます');
   format(piece,{head:false}); // Refused here, whoever writes: a stored piece must always open.
   const version=away()?m.own=Math.max(OWN,m.own??0)+1:Math.max(0,...m.versions.map(v=>v.version),m.version??0)+1;delete piece.written;
   await replace(join(dir(id),'versions',file(version)),gzipSync(JSON.stringify(piece)));
   m.versions.push({version,by,summary:String(summary??'').slice(0,300),at:new Date().toISOString(),...(name?{name}:{}),...(from?{from}:{}),...(offer?{offer}:{}),...(user&&away()?{user}:{})});
   m.version=version;m.title=piece.title;await keep(id,m);
   await replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1));return version;
 }
 const write=(id,m)=>replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1));
 return {home,dir,meta,load,away,
   // For the exchange between the host and a PC taken along (piece-pair.mjs).
   inner:{locked,put,write,slice,replace,file:(id,v)=>join(dir(id),'versions',file(v))},
   async list(){const out=[];for(const id of await readdir(home).catch(missing)??[])if(/^p-[0-9a-f]{8}$/.test(id))try{const m=await meta(id);out.push({piece:id,title:m.title,version:m.version,changed:m.versions.at(-1).at,created:m.created,about:aboutView(m.about),locks:m.locks,requests:(m.requests??[]).filter(r=>!r.done),...(away()?{pair:{official:m.versions.findLast(v=>!isOwn(v.version))?.version??null,own:waiting(m)?m.versions.filter(v=>isOwn(v.version)&&!v.became).length:0,wishes:m.outbox?.length??0,clash:m.clash?.ids??null,...(m.closed?{closed:true}:{}),...(m.hostOld?{hostOld:true}:{})}}:{})})}catch{}return out.sort((a,b)=>b.changed.localeCompare(a.changed))},
   async create(piece,info){const id='p-'+randomUUID().slice(0,8);await mkdir(join(dir(id),'versions'),{recursive:true,mode:0o700});const m={id,created:new Date().toISOString(),locks:[],versions:[]};await put(id,m,settle(piece),info);return {id,version:m.version}},
   // change(piece) returns the next piece. A locked part must come out untouched.
   async edit(id,base,change,info){return locked(id,async()=>{
     const {meta:m,piece}=await load(id);
     if(base!==m.version)throw Error('曲は第'+m.version+'版に進んでいます（指定は第'+base+'版）。その間の変更　'+m.versions.filter(v=>v.version>base).map(v=>v.version+' '+v.by+' '+v.summary).join('／')+'。read で読み直してください');
     const next=settle(await change(structuredClone(piece)));
     if(!info.user)for(const l of m.locks)if(slice(piece,l)!==slice(next,l))throw Error('固定された所が変わります。'+l.part+(l.from?' 第'+l.from+'〜'+l.to+'小節':'')+' は利用者が固定しています。ここを除いて書くか、利用者に外してもらってください');
     return {version:await put(id,m,next,info),piece:next,before:piece};
   })},
   // The app saves whole pieces. Work done elsewhere since is joined, never overwritten.
   async save(id,base,next,info){return locked(id,async()=>{
     const {meta:m,piece:head}=await load(id);let piece=next;
     if(base!==m.version){const r=merge((await load(id,base)).piece,next,head);if(r.conflicts.length)return {conflict:r.conflicts,version:m.version};piece=r.piece}
     if(JSON.stringify(piece)===JSON.stringify(head))return {version:m.version};
     const version=await put(id,m,piece,{...info,user:true});return {version,...(base!==version-1?{piece}:{})};
   })},
   async requests(id,change){return locked(id,async()=>{const m=await meta(id),old=structuredClone(m.requests??[]);m.requests=fewer(change(m.requests??[]));
     for(const r of m.requests)if(JSON.stringify(old.find(o=>o.id===r.id))!==JSON.stringify(r))wish(m,{do:'request',request:r});
     for(const r of old)if(!m.requests.some(n=>n.id===r.id))wish(m,{do:'unrequest',request:r.id});
     await replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1));return m.requests})},
   /** Whether the finished sound goes to the phone, and which version went. */
   async phone(id,change){return locked(id,async()=>{const m=await meta(id);m.phone={...m.phone,...change};wish(m,{do:'phone',phone:change});await replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1));return m.phone})},
   /** What is known of a piece beside its music. change(about) → the next. No new version. */
   async about(id,change){return locked(id,async()=>{const m=await meta(id),was=m.about,now=change(structuredClone(was??null));if(JSON.stringify(now)===JSON.stringify(was??null))return was;
     m.about=joinAbout(was,now);const more=missingIn(was,m.about);if(more)wish(m,{do:'about',about:more});await write(id,m);return m.about})},
   /** The version its maker calls finished. Only such a version is sent by itself. */
   async done(id,version,by){return locked(id,async()=>{const m=await meta(id);if(!m.versions.some(v=>v.version===version))throw Error('第'+version+'版はありません');m.done={version,by,at:new Date().toISOString()};if(!isOwn(version))wish(m,{do:'done',version,by});await replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1));return m.done})},
   async trash(id,{quiet}={}){const to=join(home,'trash');await mkdir(to,{recursive:true,mode:0o700});
     // The host is told later. Nothing is lost there either: it has a trash of its own.
     if(away()&&!quiet&&(await meta(id)).remote){const left=join(home,'trashed.json'),l=JSON.parse(await readFile(left,'utf8').catch(missing)??'[]');await replace(left,JSON.stringify([...l,{id:'o-'+randomUUID(),piece:id,do:'trash'}]))}
     await patient(()=>rename(dir(id),join(to,id+'-'+Date.now())))},
   async name(id,version,name){return locked(id,async()=>{const m=await meta(id),v=m.versions.find(v=>v.version===version);if(!v)throw Error('第'+version+'版はありません');v.name=String(name).slice(0,60);if(!isOwn(version))wish(m,{do:'name',version,name:v.name});await replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1))})},
   async lock(id,{part,from,to}){return locked(id,async()=>{const {meta:m,piece}=await load(id);if(!piece.parts.some(p=>p.id===part))throw Error('パート '+part+' がありません');if((from==null)!==(to==null)||from!=null&&!(Number.isInteger(from)&&Number.isInteger(to)&&from>=1&&to>=from&&to<=piece.bars))throw Error('小節の範囲を確認してください');m.locks=[...m.locks.filter(l=>!(l.part===part&&l.from===from&&l.to===to)),{part,...(from!=null?{from,to}:{})}];wish(m,{do:'lock',lock:{part,...(from!=null?{from,to}:{})}});await replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1));return m.locks})},
   async unlock(id,part){return locked(id,async()=>{const m=await meta(id);m.locks=m.locks.filter(l=>l.part!==part);wish(m,{do:'unlock',part});await replace(join(dir(id),'piece.json'),JSON.stringify(m,null,1));return m.locks})}
 };
}
/** A piece with some parts or bars as they were in an older version. */
export function restorePart(now,old,{parts,from=1,to=now.bars}={}){
 if(JSON.stringify(now.meters)!==JSON.stringify(old.meters))throw Error('拍子が違う版からは、一部だけを戻せません');const out=structuredClone(now),a=out.starts[from],z=out.starts[Math.min(to,out.bars)+1];
 for(const id of parts??out.parts.map(p=>p.id)){
   const p=out.parts.find(p=>p.id===id),q=old.parts.find(p=>p.id===id);if(!q){if(parts)throw Error('その版にパート '+id+' はありません');continue}if(!p){out.parts.push(structuredClone(q));if(old.mix[id])out.mix[id]=structuredClone(old.mix[id]);continue}
   const inn=x=>x.at>=a&&x.at<z,after=dynamicsOf(p)(z),run=p.dynamics.findLast(d=>d.at<z)?.ramp;p.notes=[...p.notes.filter(n=>!inn(n)),...q.notes.filter(inn).map(n=>structuredClone(n))];
   const level=dynamicsOf(q)(a),own=q.dynamics.filter(inn).map(d=>({...d}));if(q.dynamics.length&&!own.some(d=>d.at===a&&!d.ramp)){const r=q.dynamics.findLast(d=>d.at<a)?.ramp;own.unshift({at:a,level:Math.round(level*100)/100},...(r?[{at:a,ramp:true}]:[]))}
   const rest=p.dynamics.filter(d=>!inn(d));if(p.notes.some(n=>n.at>=z)&&!rest.some(d=>d.at===z&&!d.ramp))own.push({at:z,level:Math.round(after*100)/100},...(run?[{at:z,ramp:true}]:[]));p.dynamics=[...rest,...own].sort((x,y)=>x.at-y.at||(x.ramp?1:0)-(y.ramp?1:0));
   if(from===1&&to>=out.bars){if(old.mix[id])out.mix[id]=structuredClone(old.mix[id]);else delete out.mix[id]}
 }
 return settle(out);
}
export const pieceFrom=text=>parse(text,settle(emptyPiece()));
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [verb,id,part]=process.argv.slice(2),store=pieceStore();
 if(verb==='unlock'){await store.unlock(id,part);console.log('固定を外しました　'+part)}
 else if(!existsSync(store.home))console.log('まだ曲がありません');
 else for(const p of await store.list())console.log(p.piece+'　'+p.title+'　第'+p.version+'版'+(p.locks.length?'　固定 '+p.locks.map(l=>l.part+(l.from?' '+l.from+'-'+l.to:'')).join('、'):''));
}
