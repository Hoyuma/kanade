// The finished sound of a piece that uses the new player (sound 2). Plans the
// voices, hands them to the sound core and keeps what did not change. The core
// is a Windows program where there is one, the same core as WebAssembly where
// there is not. Either gives the same samples.
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,existsSync,mkdirSync,openSync,readSync,readFileSync,readdirSync,renameSync,rmSync,statSync,utimesSync,writeFileSync} from 'node:fs';
import {availableParallelism,tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {clock} from '../engine/notation.mjs';
import {RATE,mixJob,stemJob} from '../engine/job.mjs';
import {voicesOf} from '../engine/play.mjs';
import {synth} from '../engine/synth.mjs';
import {instruments} from '../engine/library.mjs';
import {soundHome} from './sounds.mjs';
import {cache,index,openStem,soundsReady} from './sound-files.mjs';
import {thrifty} from './sounds.mjs';
import {myFile} from './my-sounds.mjs';
const here=dirname(fileURLToPath(import.meta.url)),self=fileURLToPath(import.meta.url),exe='kanade-core'+(process.platform==='win32'?'.exe':'');
export const corePath=()=>process.env.KANADE_CORE==='wasm'?null:[join(here,'..',exe),join(here,'..','core','target','release',exe)].find(existsSync)??null;
const wasmPath=join(here,'..','engine','core.wasm');
const stamp=createHash('sha1').update(readFileSync(wasmPath)).update(readFileSync(join(here,'..','engine','synth.mjs'))).update(readFileSync(join(here,'..','engine','patch.mjs'))).digest('hex');
const fileOf=id=>id.startsWith('mine:')?myFile(id):join(soundHome,'ready',id+'.pcm');
const threads=()=>Math.max(1,Math.min(10,availableParallelism()-4));
/** Run jobs on a pool of workers of this file. */
async function pool(kind,jobs,done,signal){
 let next=0;const live=new Set(),results=Array(jobs.length);
 const stop=()=>Promise.all([...live].map(w=>w.terminate()));signal?.addEventListener('abort',stop);
 try{await Promise.all(Array.from({length:Math.min(jobs.length,threads())},()=>new Promise((ok,no)=>{
   const w=new Worker(self,{workerData:{studio:kind},execArgv:[]});live.add(w);let mine;const give=()=>{if(signal?.aborted)return no(Error('中断しました'));if(next<jobs.length){mine=next++;w.postMessage(jobs[mine])}else{w.once('exit',()=>{live.delete(w);ok()});w.postMessage(null)}};
   w.on('message',m=>{if(m.error)return no(Error(m.error));results[mine]=m.result;done?.();give()});w.on('error',no);w.on('exit',()=>{if(signal?.aborted)no(Error('中断しました'))});give();
 })))}finally{await stop();signal?.removeEventListener('abort',stop)}
 return results;
}
/** Bars and kicks of a piece in seconds of its own performance. */
const landmarks=(piece,sec)=>({bars:piece.starts.slice(1,piece.bars+2).map(t=>Math.round(sec(t)*RATE)),kicks:[...new Set(piece.parts.flatMap(p=>p.notes.filter(n=>['kick','impact'].includes(n.stroke)).map(n=>n.at)))].sort((a,b)=>a-b).map(sec)});
/** options: light, from/to (bars, an excerpt), gain (of the whole piece), signal, say(progress 0–1). */
export async function renderTwo(piece,options={},each,mute=[]){
 const recorded=d=>!d.patch&&!d.synth&&(!d.strokes||Object.values(d.strokes).some(v=>!v.patch))&&!d.group;
 if(!soundsReady()&&piece.parts.some(p=>p.notes.length&&recorded(instruments[p.inst])))throw Error('音源の準備がまだです。奏の「作曲」→「音源を準備する」で取得します。');
 if(!piece.parts.length)throw Error('パートがありません');
 const {light=false,signal,say=()=>{}}=options,sec=clock(piece),{bars,kicks}=landmarks(piece,sec),part=options.from!=null,lead=2.5;
 const t0=part?Math.max(0,sec(piece.starts[options.from])-lead):0,cut=part?sec(piece.starts[options.from])-t0:0,seconds=part?sec(piece.starts[options.to+1])-t0+(options.tail??1.2):sec(piece.end)+4.5;
 if(seconds>1800)throw Error('30分を超える曲は生成できません');
 const idx=index(),home=cache(),temp=join(tmpdir(),'kanade-core-'+randomUUID());mkdirSync(home,{recursive:true});mkdirSync(temp);
 const inBars=part?[]:bars;
 try{
   const plans=piece.parts.map(p=>{
     const ends=v=>v.synth?v.when+v.dur+8:v.start+v.hold+v.release,voices=voicesOf(piece,p,idx,{light}).filter(v=>!part||(v.synth?v.when:v.start)<t0+seconds&&ends(v)>t0),h=createHash('sha1').update(stamp),j=stemJob(piece,p,voices,{from:t0,seconds,bars:inBars,kicks:piece.mix[p.id]?.duck?kicks:[]});
     h.update(Buffer.from(j.numbers.buffer));for(const s of j.sources)if(s.file)h.update(s.file+s.offset+'/'+s.frames);for(const v of voices)if(v.synth)h.update(JSON.stringify([v.synth,v.patch,v.midi,v.from,v.beat,v.dur,v.seed]));
     return {part:p,voices,file:join(home,h.digest('hex')+'.f32')};
   });
   // Parts with the same content (several silent ones, say) are one file, made once.
   const todo=[],making=new Set();for(const p of plans)if(existsSync(p.file))utimesSync(p.file,new Date(),new Date());else if(!making.has(p.file)){making.add(p.file);todo.push(p)}
   let done=0;const steps=todo.length*2+2,tick=()=>say(++done/steps);
   // Patches are played by the same code as in the browser, one worker per part.
   const played=todo.filter(p=>p.voices.some(v=>v.synth));
   await pool('synth',played.map(p=>({voices:p.voices.filter(v=>v.synth),home,to:join(temp,p.part.id+'.syn')})),tick,signal).then(r=>r.forEach((lengths,i)=>{let at=0,k=0;for(const v of played[i].voices)if(v.synth){v.pcm={length:lengths[k]*2,file:join(temp,played[i].part.id+'.syn'),offset:at};at+=lengths[k++]*8}}));
   for(const p of todo)p.job=stemJob(piece,p.part,p.voices,{from:t0,seconds,bars:inBars,kicks:piece.mix[p.part.id]?.duck?kicks:[]});
   todo.sort((a,b)=>b.job.count-a.job.count);
   const core=corePath(),out=join(temp,'mix.f32'),place=s=>s.file?[0,fileOf(s.file),s.offset,s.frames*4]:[1,s.pcm.file,s.pcm.offset,s.pcm.length*4];
   const mixIt=()=>{const sends=plans.map(p=>{const b=readHead(p.file);return b.send});return mixJob(piece,sends,{seconds,bars:inBars,mute,gain:options.gain})};
   const raw=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
   if(core){
     const takes=[],known=new Map(),lines=[];
     for(const [i,p] of todo.entries()){
       // Takes shared between parts are read once.
       const own=p.job.sources.map(s=>{const l=place(s),k=l.join('\t');if(!known.has(k)){known.set(k,takes.length);takes.push('TAKE\t'+k)}return known.get(k)});
       renumber(p.job.numbers,own);const f=join(temp,i+'.job');writeFileSync(f,raw(p.job.numbers));lines.push('STEM\t'+f+'\t'+p.file);
     }
     const list=join(temp,'list.txt');if(todo.length){writeFileSync(list,[...takes,...lines].join('\n'));await run(core,list,tick,signal)}
     writeFileSync(join(temp,'mix.job'),raw(mixIt()));writeFileSync(list,['MIX',join(temp,'mix.job'),out,...plans.map(p=>p.file)].join('\t'));await run(core,list,tick,signal);
   }else{
     await pool('stem',todo.map(p=>({numbers:p.job.numbers,takes:p.job.sources.map(place),to:p.file})),tick,signal);
     await pool('mix',[{numbers:mixIt(),stems:plans.map(p=>p.file),to:out}],tick,signal);
   }
   const stems=[];for(const p of plans){if(each){const s=openStem(p.file);each(p.part,{L:s.L,R:s.R})}stems.push({...readHead(p.file),file:p.file})}
   const end=openStem(out),{L,R,...meta}=end,skip=Math.round(cut*RATE),fade=x=>{if(!part)return x;const y=x.slice(skip),n=Math.round(.25*RATE),a=480;for(let i=0;i<a;i++)y[i]*=i/a;for(let i=0;i<n;i++)y[y.length-1-i]*=i/n;return y};
   tidy(home,new Set(plans.map(p=>p.file)));say(1);
   return {stems,out:{L:fade(L),R:fade(R),meta},seconds:part?seconds-cut:seconds,reused:plans.length-todo.length,core:core?'program':'wasm'};
 }finally{rmSync(temp,{recursive:true,force:true})}
}
function renumber(n,own){let i=1;i+=1+n[i];i+=28;i+=1+n[i];let c=n[i++];while(c--){n[i]=own[n[i]];i+=33+n[i+32]}}
function readHead(file){const f=openSync(file,'r');try{const n=Buffer.alloc(4);readSync(f,n,0,4,0);const b=Buffer.alloc(n.readUInt32LE(0));readSync(f,b,0,b.length,4);return JSON.parse(b.toString())}finally{closeSync(f)}}
function tidy(home,keep){let total=0;for(const f of readdirSync(home).map(f=>{try{return {f:join(home,f),s:statSync(join(home,f))}}catch{}}).filter(Boolean).sort((a,b)=>b.s.mtimeMs-a.s.mtimeMs)){total+=f.s.size;if(total>(thrifty()?1e9:4e9)&&!keep.has(f.f))rmSync(f.f,{force:true})}}
const run=(core,list,tick,signal)=>new Promise((ok,no)=>{
 if(signal?.aborted)return no(Error('中断しました'));const c=spawn(core,[list],{stdio:['ignore','pipe','pipe'],windowsHide:true});let e='',rest='';const stop=()=>c.kill();signal?.addEventListener('abort',stop);
 c.stdout.on('data',d=>{const l=(rest+d).split('\n');rest=l.pop();l.forEach(tick)});c.stderr.on('data',d=>{e+=d;if(process.env.KANADE_TRACE)process.stderr.write(d)});c.on('error',no);c.on('close',n=>{signal?.removeEventListener('abort',stop);signal?.aborted?no(Error('中断しました')):n?no(Error('音の核が止まりました　'+e.slice(0,300))):ok()});
});
if(!isMainThread&&workerData?.studio){
 let core;const load=()=>core??=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmPath))).exports,give=b=>{const p=core.room(b.byteLength);new Uint8Array(core.memory.buffer,p,b.byteLength).set(new Uint8Array(b.buffer,b.byteOffset,b.byteLength));return p},keep=(n,to)=>{const t=to+'.'+process.pid+randomUUID().slice(0,6);writeFileSync(t,new Uint8Array(core.memory.buffer,core.result(),n));renameSync(t,to)};
 const files=new Map(),open=f=>{if(!files.has(f))files.set(f,readFileSync(f));return files.get(f)};
 // A thread that ends by itself leaves nothing half done; stopping one from
 // outside just before the program ends can bring Node down on Windows.
 parentPort.on('message',j=>{if(!j)return parentPort.close();try{
   if(workerData.studio==='synth'){const parts=[],lengths=[];for(const v of j.voices){
     // Choirs and pads take seconds to sing; they are kept by themselves.
     const slow=v.synth!=='patch',kept=slow&&join(j.home,'syn-'+createHash('sha1').update(stamp+JSON.stringify([v.synth,v.midi,v.dur,v.release,v.seed,[...v.curve]])).digest('hex')+'.f32');
     if(slow&&existsSync(kept)){const b=readFileSync(kept);utimesSync(kept,new Date(),new Date());parts.push(b);lengths.push(b.length/8);continue}
     const [l,r]=synth(v.synth,v,RATE),x=new Float32Array(l.length*2);for(let i=0;i<l.length;i++){x[2*i]=l[i];x[2*i+1]=r[i]}const b=Buffer.from(x.buffer);if(slow){const t=kept+'.'+randomUUID().slice(0,6);writeFileSync(t,b);renameSync(t,kept)}parts.push(b);lengths.push(l.length)}writeFileSync(j.to,Buffer.concat(parts));return parentPort.postMessage({result:lengths})}
   load();
   if(workerData.studio==='stem'){core.clear();for(const [kind,file,at,n] of j.takes){const b=open(file).subarray(at,at+n);core.source(kind,give(b),b.length)}keep(core.stem(give(j.numbers),j.numbers.byteLength),j.to)}
   else{core.mix(give(j.numbers),j.numbers.byteLength);for(const f of j.stems){const b=readFileSync(f),h=b.readUInt32LE(0),at=4+h+(4-(4+h)%4)%4,d=b.subarray(at);core.add(give(d),d.length)}keep(core.finish(),j.to)}
   parentPort.postMessage({result:1});
 }catch(e){parentPort.postMessage({error:String(e.stack??e)})}});
}
