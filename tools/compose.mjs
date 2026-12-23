// Render score text to WAV and report what it sounds like.
// node tools/compose.mjs piece.txt out.wav [--light] [--stems folder]
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,statSync,rmSync,writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {join} from 'node:path';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
import {parse,clock} from '../engine/notation.mjs';
import {energy,listen} from '../engine/listen.mjs';
import {RATE,master,stem} from '../engine/render.mjs';
import {loudness} from '../engine/dsp.mjs';
import {soundHome} from './sounds.mjs';
export function wavFile(L,R){
 const b=Buffer.alloc(44+L.length*4);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(L.length*4,40);
 for(let i=0;i<L.length;i++){const d=(Math.random()-Math.random())/32768;b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,L[i]+d))*32767),44+i*4);b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,R[i]+d))*32767),46+i*4)}
 return b;
}
const self=fileURLToPath(import.meta.url);
const index=()=>JSON.parse(readFileSync(join(soundHome,'ready','index.json'),'utf8'));
// A stem depends on its own notes and strip, the clock and the engine code.
// Anything unchanged comes back from disk, so one edit costs one part.
const code=createHash('sha1');for(const f of ['notation','perform','render','synth','dsp','library','listen'])code.update(readFileSync(new URL('../engine/'+f+'.mjs',import.meta.url)));
const engine=code.digest('hex');
const cache=()=>join(soundHome,'cache');
const keyOf=(piece,i,seconds,options)=>createHash('sha1').update(JSON.stringify([engine,piece.title,piece.parts[i],piece.mix[piece.parts[i].id],piece.tempos,piece.meters,piece.bars,seconds,options])).digest('hex');
export async function renderPiece(piece,options={}){
 const seconds=clock(piece)(piece.end)+4.5,stems=Array(piece.parts.length),order=[];let next=0,reused=0;
 mkdirSync(cache(),{recursive:true});
 for(let i=0;i<piece.parts.length;i++){
   const key=keyOf(piece,i,seconds,options),file=join(cache(),key+'.f32');
   if(existsSync(file)){
     const b=readFileSync(file),head=b.readUInt32LE(0),meta=JSON.parse(b.toString('utf8',4,4+head)),n=meta.length,at=4+head+(4-(4+head)%4)%4,f=new Float32Array(b.buffer.slice(b.byteOffset+at,b.byteOffset+at+n*8));
     stems[i]={...meta,L:f.subarray(0,n),R:f.subarray(n)};reused++;
   }else order.push({i,file});
 }
 // Longest first keeps the threads evenly busy.
 order.sort((a,b)=>piece.parts[b.i].notes.length-piece.parts[a.i].notes.length);
 await Promise.all(Array.from({length:Math.min(order.length,Math.max(1,Math.min(10,availableParallelism()-4)))},()=>new Promise((ok,no)=>{
   const w=new Worker(self,{workerData:{kanadeStem:true}}),give=()=>{if(next<order.length)w.postMessage({piece,...order[next++],seconds,options});else{w.terminate();ok()}};
   w.on('message',m=>{if(m.error){w.terminate();no(Error(m.error));return}stems[m.i]=m.stem;give()});w.on('error',no);give();
 })));
 // Keep the newest few gigabytes only.
 let total=0;for(const f of readdirSync(cache()).map(f=>({f:join(cache(),f),s:statSync(join(cache(),f))})).sort((a,b)=>b.s.mtimeMs-a.s.mtimeMs)){total+=f.s.size;if(total>4e9)rmSync(f.f)}
 return {stems,out:master(stems,piece),seconds,reused};
}
if(!isMainThread&&workerData?.kanadeStem){
 const idx=index(),files=new Map(),load=id=>{let d=files.get(id);if(!d){const b=readFileSync(join(soundHome,'ready',id+'.pcm'));files.set(id,d=new Int16Array(b.buffer,b.byteOffset,b.length/2))}return d};
 parentPort.on('message',({piece,i,file,seconds,options})=>{try{
   const t=Date.now(),s=stem(piece,piece.parts[i],idx,load,seconds,options);
   s.bands=energy(s.L,s.R,RATE,piece);s.lufs=loudness(s.L,s.R,RATE).integrated;s.ms=Date.now()-t;
   const {L,R,...meta}=s,head=Buffer.from(JSON.stringify({...meta,length:L.length})),pad=(4-(4+head.length)%4)%4,size=Buffer.alloc(4);size.writeUInt32LE(head.length);
   writeFileSync(file,Buffer.concat([size,head,Buffer.alloc(pad),Buffer.from(L.buffer,L.byteOffset,L.byteLength),Buffer.from(R.buffer,R.byteOffset,R.byteLength)]));
   parentPort.postMessage({i,stem:s},[s.L.buffer,s.R.buffer]);
 }catch(e){parentPort.postMessage({error:piece.parts[i].id+'　'+e.stack})}});
}else if(process.argv[1]===self){
 const [src,dest,...flags]=process.argv.slice(2),start=Date.now(),piece=parse(readFileSync(src,'utf8'));
 const {stems,out,reused}=await renderPiece(piece,{light:flags.includes('--light')});
 writeFileSync(dest,wavFile(out.L,out.R));
 const at=flags.indexOf('--stems');if(at>=0){mkdirSync(flags[at+1],{recursive:true});for(const [i,s] of stems.entries())writeFileSync(join(flags[at+1],piece.parts[i].id+'.wav'),wavFile(s.L,s.R))}
 const r=listen(piece,out,stems);
 console.log('生成 '+((Date.now()-start)/1000).toFixed(1)+' 秒　使い回し '+reused+'/'+stems.length+'　'+piece.parts.map((p,i)=>p.id+' '+stems[i].ms).join(' '));console.log(JSON.stringify(r.loudness),'stereo',r.stereo,r.seconds+'s');
 for(const s of r.sections)console.log(s.name,s.bars,s.lufs,JSON.stringify(s.balance));
 console.log(r.parts.map(p=>p.id+' '+p.lufs+' '+p.range).join('\n'));for(const x of r.remarks)console.log(x.kind,x.part??'',x.bars??'',x.hint);
}
