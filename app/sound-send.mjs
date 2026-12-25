// The PC's end of the relay. While 奏 is open and signed in it brings in what
// was written on a phone, carries answers back, and sends finished sounds.
import {cloud,desktop,signedIn} from './sync.mjs';
import {digest} from './document.mjs';
import {chunkSize,pack,sizeText,soundLimits} from './sound-parcel.mjs';
export {sizeText};
export const compose=async(action,data={},raw)=>{const r=await fetch(raw??'/vault/compose',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(raw?data:{action,...data})});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'この PC の保存先につながりません');return raw?new Uint8Array(await r.arrayBuffer()):r.json()};
const post=async(path,body)=>(await cloud('sound'+path,body==null?'{}':body instanceof Blob?body:typeof body==='string'?body:JSON.stringify(body))).json();
/** What is going on, for the screen: piece → {text,part,error}. */
export const work=new Map();const watchers=new Set();
export const onWork=f=>{watchers.add(f);return ()=>watchers.delete(f)};
const say=(piece,state)=>{if(state)work.set(piece,state);else work.delete(piece);for(const f of watchers)f(piece)};
const old=e=>e.status===404?Error('クラウド側がまだこの機能に対応していません。奏のクラウドの更新が必要です。'):e;
export const cloudSounds=async()=>{try{return await post('list')}catch(e){throw old(e)}};
export const dropSound=async id=>post('drop/'+id);
const wait=ms=>new Promise(ok=>setTimeout(ok,ms)),uploads=new Map();
/** Make, compress and hand over one version. A stopped transfer goes on from
 *  the parts that arrived, as long as the page is open; else it starts anew. */
async function send(piece,version){
 const {canEncode,encode}=await import('./aac.mjs');if(!await canEncode())throw Error('この PC のブラウザー部品では音を圧縮できません。Windows と WebView2 を更新してください');
 let up=uploads.get(piece);
 if(up?.version!==version){
   say(piece,{text:'仕上げの音を作っています'});
   for(let n=0;;n++){const r=await compose('render',{piece,version});if(r.state==='ready')break;if(r.state==='error')throw Error(r.error||'仕上げの音を作れませんでした');if(n>900)throw Error('仕上げの音の生成が終わりません');await wait(700)}
   const {piece:music,meta,mine=[]}=await compose('load',{piece,version}),wav=await compose('',{piece,version,mute:[]},'/vault/compose-sound');
   say(piece,{text:'圧縮しています',part:0});const {file,seconds}=await encode(wav,part=>say(piece,{text:'圧縮しています',part}));
   const versionInfo=meta.versions.find(v=>v.version===version);music.words=versionInfo?.name??versionInfo?.summary??'';
   // Sounds that were added on this PC: the phone only needs their names and staves.
   music.mine=mine.filter(d=>music.parts.some(p=>p.inst===d.id)).map(({patch,styles,samples,...d})=>({...d,patch:{},styles:Object.fromEntries(Object.keys(styles??{}).map(k=>[k,{}]))}));
   const blob=await pack({piece,version,title:music.title,seconds,music,audio:file});
   if(blob.size>soundLimits.piece)throw Error('この曲は圧縮しても '+sizeText(blob.size)+' あり、1曲の上限 '+sizeText(soundLimits.piece)+' を超えます');
   const chunks=[];for(let i=0;i<blob.size;i+=chunkSize)chunks.push(await digest(blob.slice(i,i+chunkSize)));
   uploads.set(piece,up={version,blob,label:{id:'s-'+crypto.randomUUID(),piece,version,title:music.title,seconds,size:blob.size,hash:await digest(blob),chunks}});
 }
 const {label,blob}=up,begun=await post('begin/'+label.id,label).catch(e=>{if([404,409].includes(e.status))uploads.delete(piece);throw old(e)});
 if(begun.full)throw Object.assign(Error('クラウドの置き場がいっぱいです。あと '+sizeText(begun.need)+' 空ける必要があります'),{full:begun});
 for(let i=0;i<label.chunks.length;i++){say(piece,{text:'送っています',part:i/label.chunks.length});if(begun.state==='open'&&!begun.received.includes(i))await post('part/'+label.id+'/'+i,blob.slice(i*chunkSize,(i+1)*chunkSize)).catch(e=>{if([404,409].includes(e.status))uploads.delete(piece);throw e})}
 await post('finish/'+label.id);await compose('phoneSent',{piece,version,parcel:label.id});uploads.delete(piece);
}
/** Which version goes to the phones by itself, or null. A version the user asked for
 *  comes first, then an answer to a request, then what an AI has marked as finished. */
export function choose(p,{force,auto=true,now=Date.now(),quiet=45000}={}){
 if(p.piece===force)return p.version;
 if(p.on&&p.due&&(p.want||now-new Date(p.changed)>quiet))return p.version;
 return auto&&p.finished?p.finished:null;
}
export const autoSend={get on(){return localStorage.getItem('kanade-auto-send')!=='off'},set on(v){localStorage.setItem('kanade-auto-send',v?'on':'off')}};
let busy=false,again=false,failed=new Map();
/** One round. force: a piece the user has just asked to send. */
export async function relay(force){
 if(force)failed.delete(force);if(busy){again=true;return}if(!desktop()||!signedIn())return;busy=true;
 try{
   // ---- From the phone. The cloud forgets the words only after they are on disk here.
   for(const n of await post('notes')){
     if(n.kind==='send'){
       const known=(await compose('phones')).pieces.find(p=>p.piece===n.piece&&p.on);if(!known)continue;
       if(!n.cancel)await compose('phoneSet',{piece:n.piece,want:true});
       await post('noted/'+n.id,{rev:n.rev});continue;
     }
     const {state}=await compose('phoneNote',{piece:n.piece,note:n});if(state==='elsewhere')continue;
     await post('noted/'+n.id,{rev:n.rev});
   }
   // ---- To the phone: answers first, then the sound that belongs to them.
   const {pieces}=await compose('phones');
   for(const p of pieces)for(const a of p.answers){await post('reply/'+a.id,{rev:a.rev,reply:a.reply,version:a.version});await compose('phoneTold',{piece:p.piece,request:a.id,rev:a.rev})}
   for(const p of pieces){
     const version=choose(p,{force,auto:autoSend.on,quiet:relay.quiet});
     if(!version||failed.get(p.piece)===version)continue;
     try{if(!p.on)await compose('phoneSet',{piece:p.piece,on:true});await send(p.piece,version);say(p.piece,null)}
     catch(e){
       if(!signedIn())throw e;
       say(p.piece,{error:e.message,full:e.full});
       // The line may be down: the next round tries again. Anything else waits for the user.
       // A full place is tried again too: it empties as the phones fetch.
       if(!e.full&&(e.status==null&&!(e instanceof TypeError)||[400,403,404,413].includes(e.status)))failed.set(p.piece,version);
     }
   }
 }catch(e){if(force&&!work.get(force))say(force,{error:old(e).message})}
 finally{busy=false;if(again){again=false;relay().catch(()=>{})}}
}
relay.quiet=45000; // An edit in progress is not a finished answer.
