// The PC's end of the relay. While 奏 is open and signed in it brings in what
// was written on a phone, carries answers back, and sends finished sounds.
import {cloud,host,rest,signedIn} from './sync.mjs';
import {onNews,paceState} from './pace.mjs';
import {digest} from './document.mjs';
import {paperGoes} from './about.mjs';
import {apartRate,chunkSize,pack,sizeText,soundLimits} from './sound-parcel.mjs';
export {sizeText};
export const compose=async(action,data={},raw)=>{const r=await fetch(raw??'/vault/compose',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(raw?data:{action,...data})});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'この PC の保存先につながりません');return raw?new Uint8Array(await r.arrayBuffer()):r.json()};
const post=async(path,body)=>(await cloud('sound'+path,body==null?'{}':body instanceof Blob?body:typeof body==='string'?body:JSON.stringify(body))).json();
/** What is going on, for the screen: piece → {text,part,error}. */
export const work=new Map();const watchers=new Set();
export const onWork=f=>{watchers.add(f);return ()=>watchers.delete(f)};
const say=(piece,state)=>{if(state)work.set(piece,state);else work.delete(piece);for(const f of watchers)f(piece)};
const old=e=>e.status===404?Error('クラウド側がまだこの機能に対応していません。奏のクラウドの更新が必要です。'):e;
// The screens look every few seconds. The cloud is only asked again after it said that something changed.
let kept=null;const forget=()=>{kept=null};onNews(['sound'],forget);
export async function cloudSounds({fresh=false}={}){
 if(!fresh&&kept&&Date.now()-kept.at<(paceState.old||!paceState.last?20000:900000))return kept.value;
 const mine=kept={at:Date.now(),value:post('list').catch(e=>{if(kept===mine)kept=null;throw old(e)})};return mine.value;
}
export const dropSound=async id=>{const l=await post('drop/'+id);forget();return l};
const wait=ms=>new Promise(ok=>setTimeout(ok,ms)),uploads=new Map();
/** Make, compress and hand over one version. A stopped transfer goes on from
 *  the parts that arrived, as long as the page is open; else it starts anew. */
async function send(piece,version,parts=[]){
 const {canEncode,encode}=await import('./aac.mjs');if(!await canEncode())throw Error('この PC のブラウザー部品では音を圧縮できません。Windows と WebView2 を更新してください');
 const facts=(await compose('load',{piece,version})).meta.about,paper=paperGoes(facts)&&!!facts?.pdf;let up=uploads.get(piece);
 if(up?.version!==version||up.parts!==parts.join()||up.paper!==paper){
   say(piece,{text:'仕上げの音を作っています'});
   for(let n=0;;n++){const r=await compose('render',{piece,version});if(r.state==='ready')break;if(r.state==='error')throw Error(r.error||'仕上げの音を作れませんでした');if(n>900)throw Error('仕上げの音の生成が終わりません');await wait(700)}
   const {piece:music,meta,mine=[]}=await compose('load',{piece,version}),wav=await compose('',{piece,version,mute:[]},'/vault/compose-sound');
   say(piece,{text:'圧縮しています',part:0});const {file,seconds}=await encode(wav,part=>say(piece,{text:'圧縮しています',part}));
   const versionInfo=meta.versions.find(v=>v.version===version);music.words=versionInfo?.name??versionInfo?.summary??'';
   // What is known of the piece, and its cover, go along. Suggested tags take their own way.
   if(meta.about){const {facts,cover,use,own,page,pdf,share,paper}=meta.about;music.about={facts,cover,use,own,page,pdf,share,...(paper?{paper}:{})};
     // The PDF itself only if this piece may, and never at the cost of the sound.
     if(share?.[0]&&pdf&&pdf[0].size<=8*1048576)try{say(piece,{text:'元の PDF を添えています'});const {sourcePdf}=await import('./piece-about.mjs'),b=new Uint8Array(await (await sourcePdf(piece)).arrayBuffer());let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));music.pdf={name:pdf[0].name,data:btoa(s)}}catch{}}
   // Pictures of the original print. If they cannot be made the sound goes without them.
   if(paper)try{const [{picturesFor,picturesMost},{sourcePdf}]=await Promise.all([import('./print-send.mjs'),import('./piece-about.mjs')]);const p=await picturesFor({api:compose,piece,music,newest:version===meta.version,file:async()=>(await sourcePdf(piece)).arrayBuffer(),room:picturesMost-(music.pdf?.data.length??0)*.75,say:text=>say(piece,{text})});if(p)music.print=p;else music.noPrint='大きすぎて、音と一緒に送れませんでした'}catch(e){console.warn('原譜の画像',e.message);music.noPrint='PC で画像を作れませんでした'}
   // Sounds that were added on this PC: the phone only needs their names and staves.
   music.mine=mine.filter(d=>music.parts.some(p=>p.inst===d.id)).map(({patch,styles,samples,...d})=>({...d,patch:{},styles:Object.fromEntries(Object.keys(styles??{}).map(k=>[k,{}]))}));
   // A part that has left the piece since it was chosen is passed over.
   const own=parts.filter(p=>music.parts.some(q=>q.id===p&&q.notes.length));let apart;
   if(own.length){
     say(piece,{text:'選んだパートを分けています'});
     for(let n=0;;n++){const r=await compose('split',{piece,version,parts:own});if(r.state==='ready')break;if(r.state==='error')throw Error(r.error||'パートを分けられませんでした');if(n>900)throw Error('パートを分ける処理が終わりません');await wait(700)}
     const tracks=[];for(let k=0;k<=own.length;k++)tracks.push((await encode(await compose('',{piece,version,parts:own,split:k},'/vault/compose-sound'),part=>say(piece,{text:'選んだパートを圧縮しています',part:(k+part)/(own.length+1)}),apartRate)).file);
     apart={parts:own,tracks};
   }
   const whole=()=>pack({piece,version,title:music.title,seconds,music,audio:file,apart});let blob=await whole();if(blob.size>soundLimits.piece&&music.print){delete music.print;music.noPrint='大きすぎて、音と一緒に送れませんでした';blob=await whole()}
   if(blob.size>soundLimits.piece)throw Error('この曲は圧縮しても '+sizeText(blob.size)+' あり、1曲の上限 '+sizeText(soundLimits.piece)+' を超えます'+(own.length?'。分けて送るパートを減らすと収まることがあります':''));
   const chunks=[];for(let i=0;i<blob.size;i+=chunkSize)chunks.push(await digest(blob.slice(i,i+chunkSize)));
   uploads.set(piece,up={version,parts:parts.join(),paper,pictures:!!music.print,blob,label:{id:'s-'+crypto.randomUUID(),piece,version,title:music.title,seconds,size:blob.size,hash:await digest(blob),chunks}});
 }
 const {label,blob}=up,begun=await post('begin/'+label.id,label).catch(e=>{if([404,409].includes(e.status))uploads.delete(piece);throw old(e)});
 if(begun.full)throw Object.assign(Error('クラウドの置き場がいっぱいです。あと '+sizeText(begun.need)+' 空ける必要があります'),{full:begun});
 for(let i=0;i<label.chunks.length;i++){say(piece,{text:'送っています',part:i/label.chunks.length});if(begun.state==='open'&&!begun.received.includes(i))await post('part/'+label.id+'/'+i,blob.slice(i*chunkSize,(i+1)*chunkSize)).catch(e=>{if([404,409].includes(e.status))uploads.delete(piece);throw e})}
 await post('finish/'+label.id);forget();await compose('phoneSent',{piece,version,parcel:label.id,pictures:up.pictures});uploads.delete(piece);
}
/** Which version goes to the phones by itself, or null. A version the user asked for
 *  comes first, then an answer to a request, then what an AI has marked as finished. */
export function choose(p,{force,auto=true,now=Date.now(),quiet=45000}={}){
 if(p.piece===force)return p.version;
 // What was taken back from the cloud goes again, as the version it was.
 if(p.on&&p.again)return p.again;
 if(p.on&&p.due&&(p.want||now-new Date(p.changed)>quiet))return p.version;
 return auto&&p.finished?p.finished:null;
}
export const autoSend={get on(){return localStorage.getItem('kanade-auto-send')!=='off'},set on(v){localStorage.setItem('kanade-auto-send',v?'on':'off')}};
let busy=false,again=false,failed=new Map();const later=new Map();
/** After the line failed: half a minute, then twice as long each time, at most half an hour. */
const putOff=piece=>{const n=(later.get(piece)?.n??0)+1;later.set(piece,{n,at:Date.now()+Math.min(1800000,30000*2**(n-1))})};
/** What is ready to go by itself now, looked up on this PC alone. */
export async function due({calm=relay.quiet}={}){
 const {pieces}=await compose('phones'),now=Date.now();
 return pieces.filter(p=>p.purge||p.answers.length||(v=>v&&failed.get(p.piece)!==v)(choose(p,{auto:autoSend.on,quiet:calm}))).map(p=>({piece:p.piece,title:p.title,wait:Math.max(0,(later.get(p.piece)?.at??0)-now)}));
}
/** The regular look: costs nothing in the cloud as long as nothing is ready. */
export async function relayDue(){if(busy||!host()||!signedIn()||rest.until>Date.now())return;if((await due()).some(p=>!p.wait))await relay()}
/** The pictures of this piece are to go no more: what waits in the cloud with them is
 *  taken back first, and the same version is sent anew without. Tried until it is done. */
export async function stopPictures(piece){uploads.delete(piece);const p=(await compose('phones')).pieces.find(p=>p.piece===piece);if(!p?.on||!p.sent&&!uploads.size&&!work.has(piece))return false;await compose('phoneSet',{piece,purge:true});relay().catch(()=>{});return true}
async function purge(p){
 const {sounds}=await cloudSounds({fresh:true}),l=sounds.filter(s=>s.piece===p.piece&&['open','ready'].includes(s.state)&&!(p.sent?.id===s.id&&p.sent.pictures===false));
 for(const s of l){await dropSound(s.id).catch(e=>{if(e.status!==404)throw e});uploads.delete(p.piece);p.again=s.version;await compose('phoneSet',{piece:p.piece,again:s.version})}
 await compose('phoneSet',{piece:p.piece,purge:false});p.purge=false;failed.delete(p.piece);
}
/** One round. force: a piece the user has just asked to send. */
export async function relay(force){
 if(force){failed.delete(force);later.delete(force)}if(busy){again=true;return}if(!host()||!signedIn())return;busy=true;
 try{
   // ---- From the phone. The cloud forgets the words only after they are on disk here.
   for(const n of await post('notes')){
     if(n.kind==='send'){
       const known=(await compose('phones')).pieces.find(p=>p.piece===n.piece&&p.on);if(!known)continue;
       // Asked for on a phone: that is the user's own yes, or no, for this piece. It is on disk before the cloud forgets the wish.
       if(!n.cancel&&typeof n.paper==='boolean'){await compose('about',{piece:n.piece,paper:n.paper});(await import('./about-share.mjs')).pokeAbout()}
       if(!n.cancel&&n.paper===false)await compose('phoneSet',{piece:n.piece,purge:true});
       else if(!n.cancel)await compose('phoneSet',{piece:n.piece,want:true,...(n.apart?{apart:n.apart}:{})}).catch(e=>{if(!n.apart)throw e;return compose('phoneSet',{piece:n.piece,want:true})});
       await post('noted/'+n.id,{rev:n.rev});continue;
     }
     const {state}=await compose('phoneNote',{piece:n.piece,note:n});if(state==='elsewhere')continue;
     await post('noted/'+n.id,{rev:n.rev});
   }
   // ---- To the phone: answers first, then the sound that belongs to them.
   const {pieces}=await compose('phones');
   for(const p of pieces)if(p.purge)await purge(p);
   for(const p of pieces)for(const a of p.answers){await post('reply/'+a.id,{rev:a.rev,reply:a.reply,version:a.version});await compose('phoneTold',{piece:p.piece,request:a.id,rev:a.rev})}
   for(const p of pieces){
     const version=choose(p,{force,auto:autoSend.on,quiet:relay.quiet});
     if(!version||failed.get(p.piece)===version)continue;
     try{if(!p.on)await compose('phoneSet',{piece:p.piece,on:true});await send(p.piece,version,p.apart);later.delete(p.piece);say(p.piece,null)}
     catch(e){
       if(!signedIn())throw e;
       say(p.piece,{error:e.message,full:e.full});
       // The line may be down: the next round tries again. Anything else waits for the user.
       // A full place is tried again too: it empties as the phones fetch.
       if(!e.full&&(e.status==null&&!(e instanceof TypeError)||[400,403,404,413].includes(e.status)))failed.set(p.piece,version);else putOff(p.piece);
       if(e.quota)break;
     }
   }
 }catch(e){if(force&&!work.get(force))say(force,{error:old(e).message})}
 finally{busy=false;if(again){again=false;relay().catch(()=>{})}}
}
relay.quiet=45000; // An edit in progress is not a finished answer.
