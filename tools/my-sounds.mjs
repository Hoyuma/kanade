// Sounds that were sent to 奏: a patch, or recordings on this computer. They
// are checked and rebuilt here, and nothing in them is ever run as a program.
import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {mkdir,readFile,rename,stat,writeFile} from 'node:fs/promises';
import {basename,isAbsolute,join} from 'node:path';
import {fft} from '../engine/dsp.mjs';
import {register} from '../engine/library.mjs';
import {checkPatch,mergePatch,patchVoice} from '../engine/patch.mjs';
import {pitchOf} from '../engine/notation.mjs';
import {pieceHome} from './pieces.mjs';
import {label,measure,pitch,store,wav} from './sounds-prepare.mjs';
const home=()=>join(pieceHome(),'sounds'),fail=m=>{throw Error(m)};
let stamp='';
/** Bring the catalogue up to date with what is on disk. Cheap when nothing changed. */
export function loadMine(){
 const dir=home(),files=existsSync(dir)?readdirSync(dir).filter(f=>/^u_[0-9a-f]{8}\.json$/.test(f)):[],now=files.map(f=>f+statSync(join(dir,f)).mtimeMs).join();
 if(now!==stamp){const list=[];for(const f of files)try{list.push(JSON.parse(readFileSync(join(dir,f),'utf8')))}catch{}mine=list.sort((a,b)=>a.at.localeCompare(b.at));register(mine);stamp=now}
 return mine;
}
let mine=[];
export const myGroups=()=>Object.fromEntries(loadMine().filter(d=>d.group).map(d=>['mine:'+d.id,{...d.group,id:'mine:'+d.id}]));
export const myFile=id=>join(home(),id.slice(5)+'.pcm');
const save=async d=>{await mkdir(home(),{recursive:true,mode:0o700});const f=join(home(),d.id+'.json');await writeFile(f+'.new',JSON.stringify(d));await rename(f+'.new',f);stamp='';loadMine();return d};
const base=(x,old)=>{const name=String(x.name??old?.name??'').trim().replace(/\s+/g,'').slice(0,40)||fail('名前を付けてください');const [lo,hi]=x.range??old?.range??[24,96];if(!(Number.isInteger(lo)&&Number.isInteger(hi)&&lo>=0&&hi<=127&&hi-lo>=0))fail('range は [最低,最高] の MIDI 番号です');return {id:old?.id??'u_'+randomUUID().slice(0,8),name,family:'送られた音',range:[lo,hi],seat:[0,.1],players:1,gain:0,wet:.5,state:old?.state??'new',by:x.by??old?.by??'',at:old?.at??new Date().toISOString()}};
export const mineOf=id=>loadMine().find(d=>d.id===id)??fail('その音はありません　'+id);
export async function addPatch(x){
 const old=x.sound?mineOf(x.sound):null;if(old&&!old.patch)fail('録音の音は、作り直して送ってください');if(!old&&loadMine().length>=200)fail('送られた音は200までです');
 const patch=checkPatch(x.patch??old?.patch),styles={sus:{}};
 for(const [k,v] of Object.entries(x.styles??old?.styles??{})){if(!/^[a-z][a-z0-9]{1,11}$/.test(k))fail('styles の名前は英小文字です　'+k);checkPatch(mergePatch(patch,v),'styles.'+k);styles[k]=v}
 if(x.amp!=null&&!['clean','drive','lead','bass','none'].includes(x.amp))fail('amp は clean drive lead bass none のどれかです');
 const amp=x.amp==='none'?undefined:x.amp??old?.amp,d={...base(x,old),patch,styles,...(amp?{amp}:{}),...(patch.hit?{hit:true}:{})};
 patchVoice(patch,{midi:Math.round((d.range[0]+d.range[1])/2),dur:.4,curve:Float32Array.of(1,1),seed:1},48000); // It must sound without blowing up.
 return save(d);
}
export async function addSamples(x){
 if(!Array.isArray(x.files)||!x.files.length||x.files.length>64)fail('files は1〜64個です');
 const takes=[],job={range:x.range??[24,96],looped:!!x.sustain,ring:!x.sustain,pitched:true,max:x.sustain?8:12};
 for(const f of x.files){
   const path=String(f.path??f);if(!isAbsolute(path)||!/\.wav$/i.test(path))fail('WAV の絶対パスを指定してください　'+path);
   const s=await stat(path).catch(()=>fail('ファイルがありません　'+basename(path)));if(!s.isFile()||s.size>60e6)fail('1ファイル60MBまでです　'+basename(path));
   const m=measure(wav(await readFile(path)),job);if(!m)fail('無音です　'+basename(path));
   const l=label(path),named=f.note!=null?noteNumber(f.note):null,root=named??(m.sure>.7?m.note:l.name)??60;takes.push({...m,file:basename(path),root,layer:Number.isInteger(f.layer)?f.layer:l.layer,take:takes.length});
 }
 const layers=[...new Set(takes.map(t=>t.layer))].sort((a,b)=>a-b),{bytes,takes:list}=store(takes,layers),d=base(x);if(bytes.length>300e6)fail('合わせて長すぎます');
 if(!x.range)d.range=[Math.max(0,Math.floor(Math.min(...list.map(t=>t.root)))-7),Math.min(127,Math.ceil(Math.max(...list.map(t=>t.root)))+7)];
 await mkdir(home(),{recursive:true,mode:0o700});await writeFile(join(home(),d.id+'.pcm'),bytes);
 return save({...d,own:'samples',arts:{sus:'mine:'+d.id},...(x.sustain?{}:{hit:true}),group:{layers:layers.length,takes:list}});
}
const noteNumber=t=>Number.isInteger(t)&&t>=0&&t<=127?t:pitchOf(String(t).toLowerCase())??fail('note は c4 か MIDI 番号です　'+t);
export const keep=async id=>save({...mineOf(id),state:'kept'});
/** Out of the catalogue, into the trash folder. Refused while a piece plays it. */
export async function drop(id,pieces){
 const d=mineOf(id);for(const p of await pieces.list()){const {piece}=await pieces.load(p.piece);if(piece.parts.some(q=>q.inst===id))fail('「'+p.title+'」で使っているので片付けられません')}
 const to=join(home(),'trash');await mkdir(to,{recursive:true});for(const e of ['.json','.pcm'])await rename(join(home(),id+e),join(to,id+e)).catch(x=>{if(x.code!=='ENOENT')throw x});stamp='';loadMine();return d;
}
/** What a sound is like, in numbers, at three places of its range. */
export function describe(d,rate=48000){
 if(!d.patch)return {name:d.name,recordings:d.group.takes.length,notes:d.group.takes.map(t=>Math.round(t.root)),seconds:Math.round(d.group.takes.reduce((n,t)=>n+t.frames/t.rate,0)*10)/10};
 const at=d.patch.hit?[60]:[.2,.5,.8].map(f=>Math.round(d.range[0]+(d.range[1]-d.range[0])*f));
 return {name:d.name,styles:Object.keys(d.styles),notes:at.map(midi=>{
   const [L]=patchVoice(d.patch,{midi,dur:1,curve:Float32Array.of(.75,.75),seed:3},rate);let peak=0;for(let i=0;i<L.length;i++)if(Math.abs(L[i])>peak)peak=Math.abs(L[i]);
   let first=L.findIndex(v=>Math.abs(v)>peak*.7),last=L.findLastIndex(v=>Math.abs(v)>peak*.03);const n=8192,re=new Float64Array(n),im=new Float64Array(n);for(let i=0;i<n;i++)re[i]=(L[Math.min(first+i,L.length-1)]??0)*(.5-.5*Math.cos(2*Math.PI*i/n));fft(re,im);
   const band=(a,b)=>{let s=0;for(let i=Math.ceil(a*n/rate);i<b*n/rate;i++)s+=re[i]**2+im[i]**2;return s},all=band(20,16000)||1,h=d.patch.hit?null:pitch(L.slice(Math.min(first+1200,L.length-9000),Math.min(first+1200,L.length-9000)+8192),rate,30,4200);
   return {midi,attackMs:Math.round(first/rate*1000),lengthMs:Math.round(last/rate*1000),peak:Math.round(peak*100)/100,balance:{low:Math.round(100*band(20,250)/all),mid:Math.round(100*band(250,2500)/all),high:Math.round(100*band(2500,16000)/all)},...(h?.hz?{centsOff:Math.round(1200*Math.log2(h.hz/(440*2**((midi-69)/12))))}:{})};})};
}
// ---- With a piece, to another computer ------------------------------------------------
/** The sounds of the user that a piece plays. A recording is too large to go
 *  along: a plain tone of the same range stands in for it there. */
export function foreignSounds(piece){
 loadMine();const out=[];
 for(const id of new Set(piece.parts.map(p=>p.inst).filter(i=>i.startsWith('u_')))){const d=mine.find(d=>d.id===id);if(!d)continue;const {group,arts,own,...rest}=d;out.push(d.patch?rest:{...rest,standIn:true,patch:{osc:[{wave:'triangle'}]},styles:{sus:{}}})}
 return out;
}
/** Checked and rebuilt like a sound that an AI sends. Never replaces a recording, or something newer. */
export async function takeSounds(list){
 for(const x of Array.isArray(list)?list.slice(0,64):[]){
   if(!/^u_[0-9a-f]{8}$/.test(x?.id))continue;loadMine();const old=mine.find(d=>d.id===x.id);
   if(old&&(!old.patch||x.standIn||!old.standIn&&String(old.at)>=String(x.at)))continue;
   const patch=checkPatch(x.patch),styles={};for(const [k,v] of Object.entries(x.styles??{sus:{}})){if(!/^[a-z][a-z0-9]{1,11}$/.test(k))fail('styles の名前を確認してください');checkPatch(mergePatch(patch,v),'styles.'+k);styles[k]=v}
   const d={...base(x),id:x.id,at:String(x.at??new Date().toISOString()).slice(0,40),patch,styles,...(['clean','drive','lead','bass'].includes(x.amp)?{amp:x.amp}:{}),...(patch.hit?{hit:true}:{}),...(x.standIn?{standIn:true}:{})};
   patchVoice(patch,{midi:Math.round((d.range[0]+d.range[1])/2),dur:.4,curve:Float32Array.of(1,1),seed:1},48000);await save(d);
 }
}
