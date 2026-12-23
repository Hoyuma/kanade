import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pitch} from '../tools/sounds-prepare.mjs';
import {electronic} from '../engine/electro.mjs';
import {instruments} from '../engine/library.mjs';
import {parse} from '../engine/notation.mjs';
import {checkPatch,mergePatch,patchVoice} from '../engine/patch.mjs';
import {RATE,kicks,stem} from '../engine/render.mjs';

const say=(p,x={})=>patchVoice(p,{midi:60,dur:.4,curve:Float32Array.of(.8,.8),seed:5,...x},RATE);
test('every built-in electronic sound is valid, finite and audible across its range',()=>{
 for(const [id,i] of Object.entries(electronic)){
   const all=i.patch?Object.entries(i.styles??{sus:{}}).map(([k,s])=>[k,mergePatch(i.patch,s)]):Object.entries(i.strokes).filter(([,v])=>v.patch).map(([k,v])=>[k,v.patch]);
   for(const [k,p] of all){checkPatch(p,id+'.'+k);for(const midi of i.patch?i.range:[60]){const [L]=say(p,{midi,dur:.25});let top=0;for(const x of L)top=Math.max(top,Math.abs(x));assert.ok(top>.015&&top<=1,id+' '+k+' '+midi+' '+top)}}
 }
});
test('plain waves and strings are in tune, low and high',()=>{
 for(const p of [{osc:[{wave:'saw'}]},{string:{damp:.8}}])for(const midi of [40,60,84]){const [L]=say(p,{midi,dur:.6}),h=pitch(L.slice(4800,4800+8192),RATE,50,2000);assert.ok(Math.abs(1200*Math.log2(h.hz/(440*2**((midi-69)/12))))<20,midi+' '+h.hz)}
});
test('a patch is only data: unknown names, wrong kinds and wild values are refused',()=>{
 for(const p of [{},{osc:[]},{osc:[{wave:'x'}]},{osc:[{wave:'saw',gain:99}]},{osc:Array(7).fill({wave:'saw'})},{osc:[{wave:'saw'}],eval:'1'},{osc:[{wave:'saw',semi:'1'}]},{osc:[{wave:'saw'}],filter:{hz:NaN}},[],null])assert.throws(()=>checkPatch(p),undefined,JSON.stringify(p));
 assert.throws(()=>checkPatch(JSON.parse('{"osc":[{"wave":"saw"}],"__proto__":{"a":1}}')));
});
test('a kick makes the ducked part step back, and nothing else does',()=>{
 const text='key C\ntempo 1 120\npart kitn\npart saws\n@kitn 1 r:4 kick r r\n@saws 1 [c4 g4]:1\nmix saws wet=0',make=more=>{const p=parse(text+more),q=p.parts.find(x=>x.id==='saws');return {p,s:stem(p,q,{groups:{}},()=>null,3)}};
 const a=make(''),b=make(' duck=.9 duckTime=.3');assert.deepEqual(kicks(a.p),[.5]);
 const rms=(s,t)=>{let e=0;for(let i=Math.round(t*RATE);i<(t+.04)*RATE;i++)e+=s.L[i]**2;return Math.sqrt(e)};
 const at=t=>rms(b.s,t)/rms(a.s,t);
 const ratios=Array.from({length:58},(_,i)=>at(i*.03));assert.ok(Math.min(...ratios)<.35,ratios.map(x=>x.toFixed(2)).join());assert.ok(ratios.filter(r=>r>.97).length>30);
});
function tone(hz,seconds,rate=44100){const n=Math.round(seconds*rate),b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(9000*Math.min(1,i/400)*(Math.sin(6.28318*hz*i/rate)+.4*Math.sin(12.56637*hz*i/rate))),44+i*2);return b}
test('an AI sends a patch and a recording, plays both without the library, and cannot remove what is in use',async()=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-sounds-')),child=spawn(process.execPath,['tools/compose-mcp.mjs'],{env:{...process.env,KANADE_COMPOSE:home,KANADE_SOUNDS:join(home,'none')},stdio:['pipe','pipe','inherit']});
 let data='',id=0;const waiting=new Map();child.stdout.on('data',part=>{data+=part;for(let k;(k=data.indexOf('\n'))>=0;data=data.slice(k+1)){const m=JSON.parse(data.slice(0,k));waiting.get(m.id)?.(m)}});
 const raw=(name,args={})=>new Promise(ok=>{waiting.set(++id,m=>ok(m.result));child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}})+'\n')}),tool=async(n,a)=>{const r=await raw(n,a);assert.ok(!r.isError,JSON.stringify(r));return JSON.parse(r.content[0].text)};
 try{
   for(const topic of ['electronic','sounds'])assert.ok((await raw('guide',{topic})).content[0].text.length>500);
   const s=await tool('make_sound',{name:'硝子の鐘',patch:{osc:[{wave:'sine'}],fm:[{to:0,ratio:3,index:2,decay:.4}],amp:{a:.001,d:1.2,s:0,r:.5}},styles:{stac:{amp:{a:.001,d:.1,s:0,r:.05}}},range:[48,96]});assert.match(s.inst,/^u_[0-9a-f]{8}$/);assert.equal(s.notes.length,3);
   assert.ok((await raw('make_sound',{name:'x',patch:{osc:[{wave:'saw'}],require:'fs'}})).isError);
   const wav=join(home,'tone c4.wav');await writeFile(wav,tone(261.63,2));const w=await tool('add_samples',{name:'自分の音',files:[{path:wav}],sustain:true});assert.deepEqual(w.notes,[60]);
   for(const files of [[{path:'tone.wav'}],[{path:join(home,'none.wav')}],[{path:join(home,'a.txt')}],[]])assert.ok((await raw('add_samples',{name:'x',files})).isError);
   await writeFile(join(home,'broken.wav'),'RIFFxxxx');assert.ok((await raw('add_samples',{name:'x',files:[{path:join(home,'broken.wav')}]})).isError);
   const p=await tool('start_piece',{title:'送られた音の曲',text:`key C\ntempo 1 120\npart bell inst=${s.inst}\npart own inst=${w.inst}\npart kitn\n@bell 1 {f} c5:4 e5 {stac} g5 c6 | c6:1\n@own 1 {mf} c4:1 | g4:1\n@kitn 1 {f} (kick:4 clap)*2 | kick:1`}),heard=await raw('listen',{piece:p.piece});
   assert.ok(!heard.isError,heard.content[0].text);assert.match(heard.content[0].text,/"bell"/);
   assert.ok((await raw('my_sounds',{action:'remove',sound:s.inst})).isError);
   const spare=await tool('make_sound',{name:'使わない音',patch:{noise:{gain:1}}});await raw('my_sounds',{action:'remove',sound:spare.inst});assert.equal((await tool('my_sounds',{action:'list'})).length,2);assert.equal((await readdir(join(home,'sounds','trash'))).length,1);
   assert.ok((await raw('my_sounds',{action:'get',sound:'../piece'})).isError);
 }finally{child.stdin.end();await new Promise(ok=>child.on('close',ok));await rm(home,{recursive:true,force:true})}
});
test('names of built-in sounds never collide with sent ones',()=>assert.ok(Object.keys(instruments).every(k=>!k.startsWith('u_'))));
