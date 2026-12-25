// What travels between the PC and a phone for one piece of 作曲: the finished
// sound and the music it was made from, in one file. The cloud only passes it
// on. The same limits are read by the PC, the phone and the Worker.
import {checksum,chunkSize} from './asset.mjs';
export {chunkSize};
const MB=1024*1024,day=86400000;
export const soundLimits={piece:40*MB,total:200*MB,days:14,open:day,notes:300,noteBytes:8192,text:1000};
const key=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(s),whole=(x,lo,hi)=>Number.isInteger(x)&&x>=lo&&x<=hi;
export const pieceKey=s=>typeof s==='string'&&/^p-[0-9a-f]{8}$/.test(s);
const words=(s,n)=>typeof s==='string'&&s.length<=n&&!/[\x00-\x08\x0b-\x1f]/.test(s);
const wrong=()=>{throw Error('音の版・容量・形式を確認してください')};
/** The label on a parcel. Title and length are for lists; nothing else is told. */
export function parcel(x){
 const {id,piece,version,title,seconds,size,hash,chunks}=x??{};
 if(!key(id)||!pieceKey(piece)||!whole(version,1,1e6)||!words(title,120)||!Number.isFinite(seconds)||seconds<0||seconds>3600||
   !whole(size,1,soundLimits.piece)||!checksum(hash)||!Array.isArray(chunks)||chunks.length!==Math.ceil(size/chunkSize)||!chunks.every(checksum))wrong();
 return {id,piece,version,title,seconds:Math.round(seconds*10)/10,size,hash,chunks};
}
/** Up to three players can be sent on their own, to be silenced or brought forward. */
export const maxApart=3;
export const partList=l=>Array.isArray(l)&&l.length<=maxApart&&new Set(l).size===l.length&&l.every(p=>/^\w{1,24}$/.test(p));
/** What the players apart add to a parcel: they and everything else, one channel each. */
export const apartRate=96000,apartSize=(seconds,n)=>n?Math.round(seconds*apartRate/8*(n+1)*1.02):0;
/** A request written on the phone. `heard` is the version that was playing. */
export function noteBody(x){
 const {piece,rev,cancel,kind='note'}=x??{};
 if(!pieceKey(piece)||!whole(rev,1,1e6)||!['note','send'].includes(kind))throw Error('指示を確認してください');
 // parts: which players the phone wants to have on their own.
 // paper: the pictures of the original print are wanted, or no longer.
 if(cancel===true||kind==='send'){const {apart,paper}=x;if(paper!=null&&typeof paper!=='boolean')throw Error('指示を確認してください');if(apart!=null&&!partList(apart))throw Error('パートを確認してください');return {piece,rev,kind,...(cancel===true?{cancel:true}:{}),...(apart?{apart}:{}),...(typeof paper==='boolean'?{paper}:{})}}
 const {text,from,to,section,parts,heard,at}=x;
 if(!words(text,soundLimits.text)||!text.trim()||!whole(heard,1,1e6)||(from!=null||to!=null)&&!(whole(from,1,2000)&&whole(to,from,2000))||section!=null&&!words(section,40)||
   parts!=null&&!(Array.isArray(parts)&&parts.length<=64&&parts.every(p=>/^\w{1,24}$/.test(p)))||at!=null&&!words(at,40))throw Error('指示を確認してください');
 return {piece,rev,kind,text:text.trim(),heard,...(from!=null?{from,to}:{}),...(section?{section}:{}),...(parts?.length?{parts}:{}),...(at?{at}:{})};
}
const magic=[0x4b,0x4e,0x53,0x31]; // KNS1
const zip=async(data,Kind,how)=>new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new Kind(how))).arrayBuffer());
/** apart: {parts:[id…], tracks:[everything else, part 1, …]} or nothing. */
export async function pack({piece,version,title,seconds,music,audio,type='audio/mp4',apart}){
 const score=await zip(JSON.stringify(music),CompressionStream,'gzip');
 const head=new TextEncoder().encode(JSON.stringify({v:1,piece,version,title,seconds,score:score.length,audio:audio.size??audio.length,type,...(apart?{apart:{parts:apart.parts,sizes:apart.tracks.map(t=>t.size)}}:{})}));
 const size=new DataView(new ArrayBuffer(8));magic.forEach((b,i)=>size.setUint8(i,b));size.setUint32(4,head.length);
 return new Blob([size,head,score,audio,...(apart?.tracks??[])]);
}
export async function unpack(blob){
 const bad=()=>Error('受け取った音の形式を確認できません'),top=new DataView(await blob.slice(0,8).arrayBuffer());
 if(blob.size<8||magic.some((b,i)=>top.getUint8(i)!==b))throw bad();
 const n=top.getUint32(4);if(n>65536)throw bad();
 const head=JSON.parse(await blob.slice(8,8+n).text()),a=8+n,b=a+head.score,c=b+head.audio,sizes=head.apart?.sizes??[];
 if(head.apart&&(!partList(head.apart.parts)||sizes.length!==head.apart.parts.length+1||!sizes.every(s=>whole(s,1,soundLimits.piece))))throw bad();
 if(head.v!==1||!pieceKey(head.piece)||!whole(head.score,1,16*MB)||c+sizes.reduce((x,y)=>x+y,0)!==blob.size)throw bad();
 const raw=await zip(await blob.slice(a,b).arrayBuffer(),DecompressionStream,'gzip');if(raw.length>64*MB)throw bad();
 return {...head,music:JSON.parse(new TextDecoder().decode(raw)),audio:blob.slice(b,c,head.type==='audio/mp4'?'audio/mp4':'application/octet-stream'),...(head.apart?{apart:{parts:head.apart.parts,tracks:sizes.map((s,i)=>{const at=c+sizes.slice(0,i).reduce((x,y)=>x+y,0);return blob.slice(at,at+s)})}}:{})};
}
export const sizeText=n=>!(n>0)?'0KB':n>=1024*MB?(n/1024/MB).toFixed(1)+'GB':n>=MB?(n/MB).toFixed(1)+'MB':Math.max(1,Math.round(n/1024))+'KB';
