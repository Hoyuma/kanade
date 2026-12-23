// Render score text to WAV and report what it sounds like.
// node tools/compose.mjs piece.txt out.wav [--light] [--stems folder]
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,statSync,renameSync,rmSync,utimesSync,writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {join} from 'node:path';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
import {parse,clock} from '../engine/notation.mjs';
import {energy,listen} from '../engine/listen.mjs';
import {RATE,finish,kicks,mixer,stem} from '../engine/render.mjs';
import {loudness} from '../engine/dsp.mjs';
import {check} from '../engine/piece.mjs';
import {soundHome} from './sounds.mjs';
import {loadMine,myFile,myGroups} from './my-sounds.mjs';
import {instruments} from '../engine/library.mjs';
export function wavFile(L,R){
 const b=Buffer.alloc(44+L.length*4);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(L.length*4,40);
 for(let i=0;i<L.length;i++){const d=(Math.random()-Math.random())/32768;b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,L[i]+d))*32767),44+i*4);b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,R[i]+d))*32767),46+i*4)}
 return b;
}
const self=fileURLToPath(import.meta.url);
const index=()=>{const i=soundsReady()?JSON.parse(readFileSync(join(soundHome,'ready','index.json'),'utf8')):{groups:{}};Object.assign(i.groups,myGroups());return i};
// A stem depends on its own notes and strip, the clock and the engine code.
// Anything unchanged comes back from disk, so one edit costs one part.
const code=createHash('sha1');for(const f of ['notation','perform','render','synth','patch','electro','dsp','library','listen'])code.update(readFileSync(new URL('../engine/'+f+'.mjs',import.meta.url)));
const engine=code.digest('hex');
const cache=()=>join(soundHome,'cache');
const keyOf=(piece,i,seconds,options)=>createHash('sha1').update(JSON.stringify([engine,piece.parts[i].inst.startsWith('u_')?instruments[piece.parts[i].inst]:0,piece.title,piece.parts[i],piece.mix[piece.parts[i].id],piece.mix[piece.parts[i].id]?.duck?kicks(piece):0,piece.tempos,piece.meters,piece.bars,seconds,options])).digest('hex');
const openStem=file=>{const b=readFileSync(file),head=b.readUInt32LE(0),meta=JSON.parse(b.toString('utf8',4,4+head)),n=meta.length,at=4+head+(4-(4+head)%4)%4,f=new Float32Array(b.buffer.slice(b.byteOffset+at,b.byteOffset+at+n*8));return {...meta,L:f.subarray(0,n),R:f.subarray(n)}};
const recorded=d=>!d?.patch&&!d?.synth&&!d?.group&&(!d?.strokes||Object.values(d.strokes).some(v=>!v.patch));
export const soundsReady=()=>existsSync(join(soundHome,'ready','index.json'));
// each(part,stem) sees every finished stem once; only its description is kept.
export async function renderPiece(piece,options={},each,mute=[]){
 // A piece of electronic sounds alone needs no recordings.
 if(!soundsReady()&&piece.parts.some(p=>p.notes.length&&recorded(instruments[p.inst])))throw Error('音源の準備がまだです。奏の「作曲」→「音源を準備する」で取得します（約1.8GB）。');
 if(!piece.parts.length)throw Error('パートがありません');
 const seconds=clock(piece)(piece.end)+4.5,files=[],order=[];let next=0;
 if(seconds>1800)throw Error('30分を超える曲は生成できません');
 mkdirSync(cache(),{recursive:true});
 for(let i=0;i<piece.parts.length;i++){files[i]=join(cache(),keyOf(piece,i,seconds,options)+'.f32');if(existsSync(files[i]))utimesSync(files[i],new Date(),new Date());else order.push({i,file:files[i]})}
 // Longest first keeps the threads evenly busy.
 order.sort((a,b)=>piece.parts[b.i].notes.length-piece.parts[a.i].notes.length);
 await Promise.all(Array.from({length:Math.min(order.length,Math.max(1,Math.min(10,availableParallelism()-4)))},()=>new Promise((ok,no)=>{
   const w=new Worker(self,{workerData:{kanadeStem:true}}),give=()=>{if(next<order.length)w.postMessage({piece,...order[next++],seconds,options});else{w.terminate();ok()}};
   w.on('message',m=>{if(m.error){w.terminate();no(Error(m.error))}else give()});w.on('error',no);give();
 })));
 const mix=mixer(Math.ceil(seconds*RATE)),stems=[];
 for(const [i,file] of files.entries()){const {L,R,...meta}=openStem(file);if(!mute.includes(piece.parts[i].id))mix.add({...meta,L,R});each?.(piece.parts[i],{L,R});stems.push(meta)}
 // Keep the newest few gigabytes, and never what this piece just used.
 let total=0;for(const f of readdirSync(cache()).map(f=>({f:join(cache(),f),s:statSync(join(cache(),f))})).sort((a,b)=>b.s.mtimeMs-a.s.mtimeMs)){total+=f.s.size;if(total>4e9&&!files.includes(f.f))rmSync(f.f)}
 return {stems,out:finish(mix,piece),seconds,reused:files.length-order.length};
}
if(!isMainThread&&workerData?.kanadeStem){
 loadMine();const idx=index(),files=new Map(),load=id=>{let d=files.get(id);if(!d){const b=readFileSync(id.startsWith('mine:')?myFile(id):join(soundHome,'ready',id+'.pcm'));files.set(id,d=new Int16Array(b.buffer,b.byteOffset,b.length/2))}return d};
 parentPort.on('message',({piece,i,file,seconds,options})=>{try{
   const t=Date.now(),s=stem(piece,piece.parts[i],idx,load,seconds,options);
   s.bands=energy(s.L,s.R,RATE,piece);s.lufs=loudness(s.L,s.R,RATE).integrated;s.ms=Date.now()-t;
   const {L,R,...meta}=s,head=Buffer.from(JSON.stringify({...meta,length:L.length})),pad=(4-(4+head.length)%4)%4,size=Buffer.alloc(4);size.writeUInt32LE(head.length);
   writeFileSync(file+'.'+process.pid+i,Buffer.concat([size,head,Buffer.alloc(pad),Buffer.from(L.buffer,L.byteOffset,L.byteLength),Buffer.from(R.buffer,R.byteOffset,R.byteLength)]));
   renameSync(file+'.'+process.pid+i,file);parentPort.postMessage({i});
 }catch(e){parentPort.postMessage({error:piece.parts[i].id+'　'+e.stack})}});
}else if(process.argv[1]===self){
 const [src,dest,...flags]=process.argv.slice(2),start=Date.now(),piece=(loadMine(),parse(readFileSync(src,'utf8')));
 const at=flags.indexOf('--stems');if(at>=0)mkdirSync(flags[at+1],{recursive:true});
 const {stems,out,reused}=await renderPiece(piece,{light:flags.includes('--light')},at<0?null:(p,s)=>writeFileSync(join(flags[at+1],p.id+'.wav'),wavFile(s.L,s.R)));
 writeFileSync(dest,wavFile(out.L,out.R));
 const r=listen(piece,out,stems);
 console.log('生成 '+((Date.now()-start)/1000).toFixed(1)+' 秒　使い回し '+reused+'/'+stems.length+'　'+piece.parts.map((p,i)=>p.id+' '+stems[i].ms).join(' '));console.log(JSON.stringify(r.loudness),'stereo',r.stereo,r.seconds+'s');
 for(const s of r.sections)console.log(s.name,s.bars,s.lufs,JSON.stringify(s.balance));
 console.log(r.parts.map(p=>p.id+' '+p.lufs+' '+p.range).join('\n'));for(const x of [...r.remarks,...check(piece)])console.log(x.kind,x.part??'',x.bars??'',x.notes??'',x.hint);
}
