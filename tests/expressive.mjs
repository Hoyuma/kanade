import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Q,beats,clock,format,parse,placeOf} from '../engine/notation.mjs';
import {accept,merge,midi} from '../engine/piece.mjs';
import {ensemble,interpret,leadersOf,phrasesOf} from '../engine/express.mjs';
import {fingering,shapesFor} from '../engine/fret.mjs';
import {tunings} from '../engine/band.mjs';
import {inspect,midiErrors} from '../engine/inspect.mjs';
import {plain,shape,smoothCurve} from '../engine/shape.mjs';
import {learn,nextPair,scaled} from '../engine/prefer.mjs';
import {mixJob,stemJob} from '../engine/job.mjs';
import {chosenFor,voicesOf} from '../engine/play.mjs';
import {perform as performed} from '../engine/perform.mjs';
import {instruments} from '../engine/library.mjs';
import {random} from '../engine/dsp.mjs';
import {sourceOf} from '../tools/core-build.mjs';
import {corePath,renderTwo} from '../tools/studio.mjs';
import {restorePart} from '../tools/pieces.mjs';
import {flac} from '../tools/flac.mjs';
import {label} from '../tools/sounds-prepare.mjs';
import {stages} from '../tools/compose-guide.mjs';
const sample=n=>readFileSync(new URL('../engine/pieces/'+n+'.txt',import.meta.url),'utf8'),dawn=()=>parse(sample('dawn-fleet')+'\nsound 2');
const RATE=48000,rms=(x,a,n)=>{let s=0;for(let i=a;i<a+n;i++)s+=x[i]*x[i];return Math.sqrt(s/n)};
function core(){
 const e=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('../engine/core.wasm',import.meta.url)))).exports,give=b=>{const p=e.room(b.byteLength);new Uint8Array(e.memory.buffer,p,b.byteLength).set(new Uint8Array(b.buffer,b.byteOffset,b.byteLength));return p};
 const out=n=>{const b=Buffer.from(new Uint8Array(e.memory.buffer,e.result(),n)),h=b.readUInt32LE(0),meta=JSON.parse(b.toString('utf8',4,4+h)),at=4+h+(4-(4+h)%4)%4,f=new Float32Array(b.buffer.slice(b.byteOffset+at,b.byteOffset+at+meta.length*8));return {meta,L:f.subarray(0,meta.length),R:f.subarray(meta.length)}};
 return {stem(numbers,takes){e.clear();for(const t of takes)e.source(t instanceof Int16Array?0:1,give(t),t.byteLength);return out(e.stem(give(numbers),numbers.byteLength))},mix(numbers,stems){e.mix(give(numbers),numbers.byteLength);for(const s of stems){const f=new Float32Array(s.L.length*2);f.set(s.L);f.set(s.R,s.L.length);e.add(give(f),f.byteLength)}return out(e.finish())}};
}
/** A sine recorded at 44.1 kHz, looped, as one take. */
const tone=(hz,seconds=2)=>{const r=44100,n=r*seconds,d=new Int16Array(n*2);for(let i=0;i<n;i++)d[2*i]=d[2*i+1]=Math.round(16000*Math.sin(2*Math.PI*hz*i/r));const p=r/hz,a=Math.round(Math.round(.5*r/p)*p),b=Math.round(Math.round(1.5*r/p)*p);return {data:d,take:{rate:r,frames:n,offset:0,loop:[a,b],onset:0,level:.35}}};
const voice=(t,x={})=>({take:t.take,file:'x',start:.1,skip:.05,ratio:1,cents:0,settle:0,hold:1.5,release:.1,fadeIn:.01,glide:0,vib:0,curve:Float32Array.of(1,1),curveFrom:0,curveDur:3,fade:null,gain:0,range:20,spread:0,seed:5,move:false,...x});
const flat=(inst='vnsolo',mix='wet=0 width=1 pan=0 depth=0 cut=20')=>{const p=parse('sound 2\npart a inst='+inst+'\nmix a '+mix+'\n@a 1 a4:1');return [p,p.parts[0]]};
/** Power that is not at the wanted frequencies, against the power that is. */
function residue(x,list){let y=Float64Array.from(x);const all=y.reduce((s,v)=>s+v*v,0);for(const hz of list){const w=2*Math.PI*hz/RATE;for(let pass=0;pass<2;pass++){let a=0,b=0,ss=0,cc=0,sc=0;y.forEach((v,i)=>{const s=Math.sin(w*i),c=Math.cos(w*i);a+=v*s;b+=v*c;ss+=s*s;cc+=c*c;sc+=s*c});const d=ss*cc-sc*sc,p=(a*cc-b*sc)/d,q=(b*ss-a*sc)/d;y=y.map((v,i)=>v-p*Math.sin(w*i)-q*Math.cos(w*i))}}return 10*Math.log10(y.reduce((s,v)=>s+v*v,0)/all)}

test('the kept WebAssembly was made from the source beside it',()=>{
 const j=JSON.parse(readFileSync(new URL('../engine/core.json',import.meta.url)));
 assert.equal(j.source,sourceOf(),'core/ を変えたら node tools/core-build.mjs を実行してください');assert.equal(j.sha256,createHash('sha256').update(readFileSync(new URL('../engine/core.wasm',import.meta.url))).digest('hex'));
});
test('core: a take moved in pitch stays clean up to the highs, and is in tune',()=>{
 const c=core(),[p,part]=flat();for(const hz of [440,2000,6000,9000]){const t=tone(hz),ratio=2**(1/12),r=c.stem(stemJob(p,part,[voice(t,{ratio,hold:.8})],{seconds:1}).numbers,[t.data]).L.slice(14400,30784),d=residue(r,[hz*ratio]);assert.ok(d<-80,hz+' Hz '+d.toFixed(1)+' dB')}
});
test('core: a loop has no gap, a curve is followed, distortion does not fold back',()=>{
 const c=core(),[p,part]=flat(),t=tone(330),long=c.stem(stemJob(p,part,[voice(t,{hold:6,move:true,curve:Float32Array.of(.4,1),curveFrom:.1,curveDur:6})],{seconds:7}).numbers,[t.data]).L;
 const w=Array.from({length:55},(_,i)=>20*Math.log10(rms(long,9600+i*4800,4800)));for(let i=1;i<w.length;i++)assert.ok(Math.abs(w[i]-w[i-1])<1.2,'step at '+i);assert.ok(w.at(-1)-w[0]>9&&w.at(-1)-w[0]<14);
 const [g,gp]=flat('rgd','wet=0 cut=20 players=1'),hz=1378.125,s=tone(hz);s.data=Float32Array.from({length:s.take.frames*2},(_,i)=>.5*Math.sin(2*Math.PI*hz*(i>>1)/44100));const x=c.stem(stemJob(g,gp,[voice(s,{hold:1.6})],{seconds:2}).numbers,[s.data]).L.slice(24000,56768),harmonics=Array.from({length:17},(_,i)=>(i+1)*hz);assert.ok(rms(x,0,4096)>.001);assert.ok(residue(x,harmonics)<-80,'alias '+residue(x,harmonics).toFixed(1));
});
test('core: the mix meets its loudness and never passes its ceiling',()=>{
 const c=core(),[p,part]=flat(),t=tone(220),s=c.stem(stemJob(p,part,[voice(t,{hold:3.5,move:true})],{seconds:4}).numbers,[t.data]);p.master={target:-12,ceiling:-1};const m=c.mix(mixJob(p,[.2],{seconds:4}),[s]);
 assert.ok(Math.abs(m.meta.integrated+12)<.6,m.meta.integrated);assert.ok(m.meta.peak<-.8,m.meta.peak);const quiet=c.mix(mixJob(p,[.2],{seconds:4,mute:['a']}),[s]);assert.ok(rms(quiet.L,0,48000)<1e-6);
});
test('the program and the WebAssembly give the same samples; an excerpt is the piece itself',{skip:!corePath()&&'この PC には音の核のプログラムがない（node tools/core-build.mjs で作る）'},async t=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-two-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const make=async(way,options={})=>{const src=`const {renderTwo}=await import(${JSON.stringify(new URL('../tools/studio.mjs',import.meta.url).href)}),{parse}=await import(${JSON.stringify(new URL('../engine/notation.mjs',import.meta.url).href)});const r=await renderTwo(parse(process.argv[1]),${JSON.stringify(options)});process.stdout.write(Buffer.from(r.out.L.buffer,r.out.L.byteOffset,r.out.L.byteLength));`;
   const c=spawn(process.execPath,['--input-type=module','-e',src,'title s\nsound 2\ntempo 1 120\npart slead\npart kitn\n@slead 1 {leg mf} c5:4 d5 e5 g5 | a5:1 | g5:2 e5 | c5:1\n@kitn 1 (kick:4 hat snare hat |)*4'],{env:{...process.env,KANADE_SOUNDS:join(home,way+JSON.stringify(options).length),KANADE_CORE:way},stdio:['ignore','pipe','inherit']}),b=[];c.stdout.on('data',d=>b.push(d));await new Promise((ok,no)=>c.on('close',n=>n?no(Error('stopped')):ok()));const all=Buffer.concat(b);return new Float32Array(all.buffer.slice(all.byteOffset,all.byteOffset+all.length))};
 const [a,b,cut]=await Promise.all([make('program'),make('wasm'),make('program',{from:2,to:3})]);assert.equal(a.length,b.length);assert.ok(a.every((v,i)=>v===b[i]));
 const at=Math.round((.12+2)*RATE);let xy=0,xx=0,yy=0;for(let i=4800;i<96000;i++){xy+=a[at+i]*cut[i];xx+=a[at+i]**2;yy+=cut[i]**2}assert.ok(xy/Math.sqrt(xx*yy)>.98,'correlation '+xy/Math.sqrt(xx*yy));
});
test('an old piece keeps the old player, to the last voice',()=>{
 const old=parse(sample('dawn-fleet'));assert.equal(old.sound,undefined);assert.ok(!format(old).includes('sound'));const at=clock(old),w=beats(old);for(let t=0;t<old.end;t+=Q*3)assert.equal(at(t),w(t));
});
test('ensemble: the spread is the one asked for, it lasts, and the leader leads',()=>{
 const p=dawn(),spread=q=>{const all=[...interpret(q,clock).notes.values()].flat(),g=Map.groupBy(all,x=>x.n.at);let s=0,c=0;for(const l of g.values()){const u=[...new Map(l.map(x=>[x.part,x.why.ensemble])).values()];for(let i=0;i<u.length;i++)for(let j=i+1;j<u.length;j++){s+=(u[i]-u[j])**2;c++}}return Math.sqrt(s/c)};
 for(const want of [6,14,30]){const q=parse('play 1-38 spread='+want,p);assert.ok(Math.abs(spread(q)/want-1)<.1,want+' → '+spread(q))}
 const e=ensemble(p,clock(p),leadersOf(p)).offsets.get('vla'),v=[...e.values()],m=v.reduce((a,b)=>a+b,0)/v.length;let up=0,all=0;v.forEach((x,i)=>{all+=(x-m)**2;if(i)up+=(x-m)*(v[i-1]-m)});assert.ok(up/all>.3,'neighbouring notes should share their lag '+up/all);
 const q=parse('lead 25-32 hn\nplay 25-32 lead=20 spread=0 swing=1',p),x=interpret(q,clock).notes.get('hn').filter(x=>x.n.at>=q.starts[25]&&x.n.at<q.starts[33]);assert.ok(x.every(x=>x.lead&&x.why.lead===-20));
});
test('layers: all off is the page itself, and the same piece is always played the same',()=>{
 const p=plain(dawn()),r=interpret(p,clock),w=beats(p);for(const l of r.notes.values())for(const x of l){assert.ok(Math.abs(x.at-w(x.n.at)-.12)<1e-6,x.n.id+' '+(x.at-w(x.n.at)));assert.equal(x.gap,0)}
 const a=interpret(dawn(),clock).notes.get('vln1').map(x=>[x.at,...x.curve]),b=interpret(dawn(),clock).notes.get('vln1').map(x=>[x.at,...x.curve]);assert.deepEqual(a,b);
});
test('time: holds and flows stretch it, and it never runs backwards',()=>{
 const p=parse('sound 2\nflow 5-7 1>0.5\nflow 9 hold=1.5\nplay 1-38 rubato=3 final=3',dawn()),at=clock(p);for(let t=0,last=-1;t<p.end;t+=Q/8){assert.ok(at(t)>last);last=at(t)}
 const q=dawn(),h=parse('flow 9 hold=1.5',q);assert.ok(Math.abs(clock(h)(h.end)-clock(q)(q.end)-1.5)<1e-9);assert.equal(clock(h)(h.starts[9]),clock(q)(q.starts[9]));
});
test('directions survive the text, the screen and two writers, and wrong ones are refused',()=>{
 const p=parse('play 9-16 vln1,hn phrase=1.6 rubato=1.2\nplay 1-38 spread=10\nlead 9-16 hn\nphrase vln1 9 13.5 17\nflow 15.5-17 1>0.8\nflow 16.75 hold=0.4\nbus low vc,cb para=0.4 sat=0.1',dawn()),text=format(p);
 assert.equal(format(parse(text)),text);const plainCopy=JSON.parse(JSON.stringify(p));delete plainCopy.written;assert.deepEqual(JSON.parse(JSON.stringify(accept(plainCopy))),plainCopy);
 for(const bad of [q=>q.play[0].phrase=99,q=>q.play[0].evil=1,q=>q.leads[0].part='zz',q=>q.flows[0].from='x',q=>q.buses.low.parts=['zz'],q=>q.buses={'__proto__x':{parts:['vc']}}]){const q=JSON.parse(JSON.stringify(p));bad(q);assert.throws(()=>accept(q))}
 for(const line of ['play 9-16 phrase=9','play 9-16 kazoo=1','lead 1-4 zz','flow 5 hold=60','flow 7-5 1>0.5','bus x','sound 3'])assert.throws(()=>parse(line,dawn()),undefined,line);
 const base=dawn(),r=merge(base,parse('play 1-8 phrase=2',base),parse('@vc 1 d3:1',base));assert.deepEqual(r.conflicts,[]);assert.equal(r.piece.play[0].phrase,2);
 assert.equal(parse('drop play 1\ndrop lead 9\ndrop bus low',p).buses.low,undefined);assert.equal(phrasesOf(p,p.parts.find(q=>q.id==='vln1')).some(f=>placeOf(p,f.from)===13.5),true);
});
test('guitar: every chord fits a hand, and what does not is named',()=>{
 for(const c of [[40,47,52,56,59,64],[45,52,57,60,64],[50,57,62,66]])for(const s of shapesFor(c,tunings.guitar)){assert.ok(s.hi-s.lo<=5);assert.equal(new Set(s.held.map(h=>h.string)).size,c.length);for(const h of s.held)assert.equal(tunings.guitar[h.string]+h.fret,h.midi)}
 assert.ok(shapesFor([40,47,52,56,59,64],tunings.guitar).length);const line=[40,41,43,45].map((midi,i)=>({at:i*Q,midi,dur:Q})),bad=[{at:0,midi:40,dur:Q},{at:0,midi:41,dur:Q},{at:0,midi:42,dur:Q}];
 const f=fingering(line,'guitar',t=>t/Q*.5);assert.deepEqual(f.wrong,[]);for(const n of line)assert.ok(f.at(n));assert.equal(fingering(bad,'guitar',t=>t/Q).wrong.length,1);
 const jump=[{at:0,midi:41,dur:Q},{at:Q/8,midi:88,dur:Q}];assert.match(fingering(jump,'guitar',t=>t/Q*.4).wrong[0].why,/速すぎ/);
});
test('audit: planted faults are found, and one fix removes each',()=>{
 const p=parse(`title f\nsound 2\nkey C\ntempo 1 84\npart vln1\npart vc\npart hn\n@vln1 1 {f} ${Array(12).fill('c5:4 d5 e5 f5').join(' | ')}\n@vc 1 {p} ${Array(12).fill('c3:16*').join(' | ').replaceAll('c3:16*','(c3:16)*16')}\n@hn 1 {mf} ${Array(12).fill('g4:2 a4').join(' | ')}`);
 const kinds=l=>new Set(l.map(f=>f.kind+' '+f.part)),first=kinds(inspect(p));for(const k of ['切れた旋律 vln1','重い連打 vc','息が続かない hn','平坦 vln1'])assert.ok(first.has(k),k+' in '+[...first]);
 for(const f of inspect(p).filter(f=>f.fix)){const q=shape(p,{op:'fix',id:f.id}).piece;assert.ok(!kinds(inspect(q)).has(f.kind+' '+f.part),f.kind+' '+f.part);assert.equal(format(parse(format(q))),format(q))}
 assert.throws(()=>shape(p,{op:'fix',id:'zzzz'}),/今の版/);for(const n of ['dawn-fleet','neon-rain','afternoon-highway'])assert.deepEqual(midiErrors(parse(sample(n)+'\nsound 2')),[]);assert.ok(midi(p).length);
});
test('shape: curves never overshoot, cuts and glides stay in the bar',()=>{
 const f=smoothCurve([[0,0],[1,10],[2,10],[3,0]]);for(let x=0;x<=3;x+=.05)assert.ok(f(x)>=-1e-9&&f(x)<=10+1e-9);const p=dawn();
 const q=shape(p,{op:'curve',select:{parts:['hn'],from:9,to:16},points:[[9,0],[13,20],[17,0]]});assert.ok(q.changed);assert.throws(()=>shape(p,{op:'curve',select:{from:9,to:16},points:[[1,0]]}),/小節/);
 const c=shape(p,{op:'cut',at:26.5,gap:.25}).piece,t=c.starts[26]+2*Q-Q/4;assert.ok(!c.parts.some(p=>p.notes.some(n=>n.at<t&&n.at+n.dur>t)));assert.throws(()=>shape(p,{op:'direct',text:'@hn 1 r:1'}),/direct/);
});
test('taste: answers move the settings toward what the listener likes',()=>{
 const want={spread:6,lead:20,legato:1.6,phrase:2.1,final:.4,rubato:.2},far=v=>Object.keys(want).reduce((s,k)=>s+(scaled(k,v[k])-scaled(k,want[k]))**2,0),a=[],r=random(3);assert.equal(learn([]).settings.spread.value,14);const before=far(Object.fromEntries(Object.entries(learn([]).settings).map(([k,v])=>[k,v.value])));
 for(let i=0;i<24;i++){const q=nextPair(a,i+50);assert.notDeepEqual(q.a,q.b);a.push({...q,pick:r()<1/(1+Math.exp(3*(far(q.a)-far(q.b))))?'a':'b'})}
 const l=learn(a);assert.ok(far(Object.fromEntries(Object.entries(l.settings).map(([k,v])=>[k,v.value])))<before*.5);assert.ok(l.steady!=null);
 assert.equal(learn([{a:{spread:5},b:{spread:30},pick:'neither'}]).settings.spread.value,14);
});
test('some bars of one part come back from an older version',()=>{
 const old=dawn(),now=parse('@hn 9 {p} c4:1 | c4:1\n@vc 9 d3:1',old),r=restorePart(now,old,{parts:['hn'],from:9,to:10}),get=(p,id)=>p.parts.find(q=>q.id===id);assert.deepEqual(get(r,'hn').notes,get(old,'hn').notes);assert.deepEqual(get(r,'vc').notes,get(now,'vc').notes);assert.throws(()=>restorePart(now,old,{parts:['zz']}));
});
test('FLAC: a frame made here reads back, and a damaged one is refused',()=>{
 // One stereo block of constant and verbatim values, 16 bits, written by hand.
 const bits=[],put=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push(Math.floor(v/2**i)%2)},crc=(b,poly,n)=>{let c=0;for(const x of b){c^=x<<(n-8);for(let k=0;k<8;k++)c=c&(1<<(n-1))?((c<<1)^poly)&(2**n-1):(c<<1)&(2**n-1)}return c},bytes=()=>{const o=[];for(let i=0;i<bits.length;i+=8)o.push(parseInt(bits.slice(i,i+8).join('').padEnd(8,'0'),2));return o};
 const x=Array.from({length:16},(_,i)=>i*100-800);put(0x3ffe,14);put(0,2);put(6,4);put(0,4);put(1,4);put(4,3);put(0,1);put(0,8);put(15,8);put(crc(bytes(),7,8),8);put(0,1);put(0,6);put(0,1);put(1234,16);put(0,1);put(1,6);put(0,1);for(const v of x)put((v+65536)%65536,16);const f=bytes(),c=crc(f,0x8005,16),head=Buffer.alloc(42);head.write('fLaC');head[4]=128;head.writeUIntBE(34,5,3);head.writeUIntBE(44100*16,18,3);head[20]|=1<<1;head[21]=15<<4;head.writeUInt32BE(16,22);
 const file=Buffer.concat([head,Buffer.from([...f,c>>8,c&255])]),a=flac(file);assert.equal(a.rate,44100);assert.equal(a.frames,16);assert.ok(a.L.every(v=>v===Math.fround(1234/32768)));assert.deepEqual([...a.R].map(v=>Math.round(v*32768)),x);file[50]^=4;assert.throws(()=>flac(file));assert.throws(()=>flac(Buffer.from('RIFFxxxx')));
 assert.deepEqual(label('A#5_s6_soft_01.wav'),{name:82,layer:1,take:1,string:5});assert.equal(label('gb4_ff_rr1.wav').name,66);
});
test('the tools stay small, and every stage has its card',async()=>{
 const c=spawn(process.execPath,['tools/compose-mcp.mjs'],{stdio:['pipe','pipe','inherit'],env:{...process.env,KANADE_COMPOSE:join(tmpdir(),'kanade-none')}});let b='';c.stdout.on('data',d=>b+=d);c.stdin.end('{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n');await new Promise(ok=>c.on('close',ok));const r=JSON.parse(b).result;assert.ok(JSON.stringify(r).length<=9000,JSON.stringify(r).length+' 字');for(const [k,f] of Object.entries(stages))assert.ok(f().length>150&&f().length<1500,k);
});
test('three ways to hear the same bars are equally loud, the old sound among them',async t=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-ab-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const src=`const [{pieceStore},{hearings},{parse},{loudness},{wav}]=await Promise.all(['tools/pieces','tools/taste','engine/notation','engine/dsp','tools/sounds-prepare'].map(f=>import(new URL(f+'.mjs',process.argv[1]).href))),{readFileSync}=await import('node:fs'),s=pieceStore(),m=await s.create(parse('sound 1\\ntempo 1 120\\npart slead\\npart sbass\\n@slead 1 {leg mf} c5:4 d5 e5 g5 | a5:1 | g5:1 | c5:1\\n@sbass 1 c2:1 | f2:1 | g2:1 | c2:1'),{by:'t'});await s.edit(m.id,1,p=>parse('sound 2',p),{by:'t'});const f=(await hearings(s,m.id,{a:1,b:2,from:2,to:4})).files;console.log(JSON.stringify(Object.values(f).map(x=>{const a=wav(readFileSync(x));return loudness(a.L,a.R,48000).integrated})));`;
 const c=spawn(process.execPath,['--input-type=module','-e',src,new URL('../',import.meta.url).href],{env:{...process.env,KANADE_COMPOSE:join(home,'p'),KANADE_SOUNDS:join(home,'s')},stdio:['ignore','pipe','inherit']});let b='';c.stdout.on('data',d=>b+=d);const end=await new Promise(ok=>c.on('close',(n,s)=>ok([n,s])));assert.deepEqual(end,[0,null]);const l=JSON.parse(b);assert.equal(l.length,3);assert.ok(Math.max(...l)-Math.min(...l)<.1,l.join());
});
void renderTwo;
test('a timpani roll stops where it is written to stop, and a single stroke still rings',()=>{
 const take=file=>({file,layers:1,takes:[{root:45,layer:0,level:.1,frames:RATE*7,rate:RATE,onset:.01,loop:null,offset:0}]}),index={groups:{}};
 for(const id of Object.values(instruments.timp.arts))index.groups[id]={id,...take(id)};
 const p=parse('title t\nsound 2\nmeter 1 4/4\ntempo 1 120\npart timp\n@timp 1 {roll f} a2:2 {sus} a2:4 r'),sec=clock(p),[roll,hit]=voicesOf(p,p.parts[0],index),end=sec(p.parts[0].notes[0].at+p.parts[0].notes[0].dur);
 assert.ok(Math.abs(roll.start+roll.hold-end)<.1,'止まる所 '+(roll.start+roll.hold)+' 譜面 '+end);assert.ok(roll.release>=.3&&roll.release<=.7);
 assert.ok(hit.hold>6);
 const old=performed({...p,sound:undefined},p.parts[0],index);assert.ok(Math.abs(old[0].start+old[0].hold-1)<.1);assert.ok(old[1].hold>6);
});
test('joined notes change cleanly; a slide is heard only where one is asked for',()=>{
 const index={groups:{}},of=id=>new Set(Object.values(instruments[id].arts));
 for(const i of ['vln1','cl'])for(const id of of(i))index.groups[id]={id,file:id,layers:1,takes:[{root:67,layer:0,level:.1,frames:RATE*4,rate:RATE,onset:.03,loop:[RATE,RATE*3],offset:0}]};
 const play=(head='',change=()=>{},i='vln1')=>{const p=parse('title t\nsound 2\npart '+i+'\n@'+i+' 1 {leg mf} c5:4 a5 c5 a5\n'+head);change(p.parts[0].notes);return voicesOf(p,p.parts[0],index).filter(v=>v.joined).map(v=>v.glide)};
 for(const i of ['vln1','cl']){const none=play('',undefined,i);assert.ok(none.length>=3,i);assert.ok(none.every(g=>g===0),i)}
 assert.ok(play('play 1 glide=1').every(g=>Math.abs(g)===9));
 const one=play('',n=>n[1].play={glide:30});assert.ok(one.some(g=>g===-9));assert.equal(new Set(one.map(Math.abs)).size,2);
 assert.ok(play('play 1 glide=1',n=>n.forEach(x=>x.play={glide:0})).every(g=>Math.abs(g)===0));
});
test('silent parts with the same content are made once, and the sound is finished',async t=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-same-'));t.after(()=>rm(home,{recursive:true,force:true}));
 const src=`const {renderTwo}=await import(new URL('tools/studio.mjs',process.argv[1]).href),{parse}=await import(new URL('engine/notation.mjs',process.argv[1]).href);const r=await renderTwo(parse('title s\\nsound 2\\npart slead\\n'+[1,2,3,4,5,6,7,8].map(n=>'part q'+n+' inst=sbass').join('\\n')+'\\n@slead 1 c5:1'));console.log(r.stems.length,new Set(r.stems.map(s=>s.file)).size);`;
 for(const way of ['program','wasm'])if(way==='wasm'||corePath()){const c=spawn(process.execPath,['--input-type=module','-e',src,new URL('../',import.meta.url).href],{env:{...process.env,KANADE_SOUNDS:join(home,way),KANADE_CORE:way},stdio:['ignore','pipe','inherit']});let b='';c.stdout.on('data',d=>b+=d);assert.equal(await new Promise(ok=>c.on('close',ok)),0,way);assert.equal(b.trim(),'9 2',way)}
});
test('one phrase keeps to one set of recordings, dots included; a real crescendo moves across',()=>{
 // Soft and loud takes of a note whose measured pitches differ by a hair, as in the real library.
 const index={groups:{}},A=instruments.tp.arts;for(const [name,id] of Object.entries(A))index.groups[id]={id,file:id,layers:2,takes:[60,64,67,70,74,77].flatMap((r,i)=>[0,1].map(layer=>({root:r+(i%2^layer?.021:-.018),layer,level:.1,frames:RATE*4,rate:RATE,onset:.03,loop:name==='stac'?null:[RATE,RATE*3],offset:0})))};
 const play=body=>{const p=parse('title t\nsound 2\ntempo 1 120\npart tp\nmix tp players=1\n'+body);return voicesOf(p,p.parts[0],index)},sets=v=>[...new Set(v.map(x=>x.file.split('/').at(-1)+x.take.layer))].join();
 assert.equal(sets(play('@tp 1 {ff} f4:8 g4 a4 bb4 c5 d5 e5 f5 | e5:8 d5 c5 bb4 a4 g4 f4:4')),'sus1');
 assert.equal(sets(play('@tp 1 {p} f4:8 g4 a4 bb4 c5 d5 e5 f5')),'sus0');
 const mixed=play("@tp 1 {ff} f4:4 g4:8' a4' bb4:4 c5:8' d5'");assert.equal(sets(mixed),'sus1');assert.ok(mixed[1].hold<mixed[0].hold*.4&&mixed[1].hold>.05);
 assert.match(sets(play("@tp 1 {ff} f4:8' g4' a4' bb4' c5' d5' e5' f5'")),/^stac/);assert.match(sets(play('@tp 1 {ff stac} f4:8 g4 {sus} a4:4 bb4 c5')),/stac/);
 assert.ok(play('@tp 1 {p <} f4:4 g4 a4 bb4 | c5 d5 e5 {ff} f5').some(v=>v.fade));
});
test('a line that never rests keeps its living choices: no phrase decides the recordings, and a guessed break is not heard',()=>{
 const index={groups:{}},A=instruments.tp.arts;for(const [name,id] of Object.entries(A))index.groups[id]={id,file:id,layers:2,takes:[60,64,67,70,74,77].flatMap(root=>[0,1].flatMap(layer=>[1,2].map(take=>({root,layer,take,level:.1,frames:RATE*4,rate:RATE,onset:.09,attack:{from:0,e:Array.from({length:60},(_,i)=>i<6?0:Math.min(1,(i-5)/12))},loop:name==='stac'?null:[RATE,RATE*3],offset:layer*10+take}))))};
 const make=(body,more='')=>parse('title t\nsound 2\ntempo 1 120\npart tp\nmix tp players=1\n'+more+'\n'+body),play=(b,m)=>{const p=make(b,m);return voicesOf(p,p.parts[0],index)},file=v=>v.file.split('/').at(-1);
 // Sixteen bars without a rest, tongued runs between held notes: the runs are strokes, a pair among held notes is not.
 const run=Array.from({length:16},()=>"f4:8' g4' a4' bb4' c5:2").join(' | '),v=play('@tp 1 {ff} '+run);assert.equal(v.filter(x=>/^stac/.test(file(x))).length,64);
 assert.ok(play("@tp 1 {ff} f4:4 g4:8' a4' bb4:2").every(x=>/^sus/.test(file(x))));
 assert.ok(play("@tp 1 {ff} f4:4 g4:8' a4' bb4:2",'play 1 tp dots=2').filter(x=>/^stac/.test(file(x))).length===2);
 assert.ok(play('@tp 1 {ff} '+run,'play 1-16 tp dots=1').every(x=>/^sus/.test(file(x))));
 // The set follows the music through one long line, and small changes do not make it jump.
 const tone=(b,m)=>{const p=make(b,m);return chosenFor(p,p.parts[0],index).map(x=>x.tone)},grow=tone('@tp 1 {p <} '+Array.from({length:7},()=>'f4:4 g4 a4 g4').join(' | ')+' | f4:4 g4 a4 {ff} g4');
 assert.ok(grow[0]<.1&&grow.at(-1)>.9);assert.ok(Math.max(...grow.slice(1).map((t,i)=>Math.abs(t-grow[i])))<.5);
 const calm=tone('@tp 1 {mf} '+Array.from({length:12},()=>'f4:8 g4 a4 g4 f4 g4 a4 g4').join(' | '));assert.ok(Math.max(...calm.slice(1).map((t,i)=>Math.abs(t-calm[i])))<.35);
 assert.ok(tone('@tp 1 {mf} f4:4 g4 a4 g4','play 1 tp bright=40').every((t,i)=>t>calm[i]));
 // A subito is followed at once.
 const sub=tone('@tp 1 {p} f4:4 g4 a4 g4 | {ff} f4 g4 a4 g4');assert.ok(sub[3]<.1&&sub[4]>.8);
 // The recorded tongue is kept: reading begins where the sound does, without a long fade over it.
 for(const x of v.filter(x=>!x.joined&&x.start>.2)){assert.ok(x.skip<=.045,x.skip);assert.ok(x.fadeIn<.02)}
 // An endless even line has to be cut to be read, but its cuts are doubtful and open no gap.
 const p=make('@tp 1 '+Array.from({length:24},()=>'f4:8 g4 a4 g4 f4 g4 a4 g4').join(' | ')),cuts=phrasesOf(p,p.parts[0]);assert.ok(cuts.length>1&&cuts.slice(1).every(c=>c.sure<.1));
 const gaps=interpret(p,clock).notes.get('tp').map(x=>x.gap);assert.ok(Math.max(...gaps.slice(0,-1))<=40);
 const told=make('@tp 1 '+Array.from({length:8},()=>'f4:4 g4 a4 g4').join(' | '),'phrase tp 1 5');assert.ok(interpret(told,clock).notes.get('tp')[15].gap>=79);
});
test('the audit names the recordings that were used, only where they are known',()=>{
 const p=parse("title t\nsound 2\npart tp\n@tp 1 f4:4 g4:8' a4' f4:4 g4 | f4:8' g4' a4' bb4' f4:2");assert.equal(inspect(p).filter(f=>f.look==='takes').length,0);assert.equal(inspect(p,{look:['takes']})[0].kind,'録音が分からない');
 const index={groups:{}};for(const [name,id] of Object.entries(instruments.tp.arts))index.groups[id]={id,layers:1,takes:[60,65,70].map(root=>({root,layer:0,take:1,level:.1,frames:RATE*4,rate:RATE,onset:.03,loop:name==='stac'?null:[RATE,RATE*3],offset:0}))};
 assert.ok(chosenFor(p,p.parts[0],index).some(x=>x.dot==='held')&&chosenFor(p,p.parts[0],index).some(x=>x.dot==='stroke'));assert.doesNotThrow(()=>inspect(p,{look:['takes'],index}));
});
test('where the strong recordings end, the whole line moves to another set, not one note at a time',()=>{
 // As in the real horn: soft takes reach high, strong ones stop at c4.
 const index={groups:{}},A=instruments.hn.arts;for(const [name,id] of Object.entries(A))index.groups[id]={id,file:id,layers:2,takes:[[0,[43,46,50,53,57,60,74,77]],[1,[43,46,50,53,57,60]]].flatMap(([layer,l])=>l.map(root=>({root,layer,take:1,level:.1,frames:RATE*4,rate:RATE,onset:.03,loop:name==='stac'?null:[RATE,RATE*3],offset:layer*100+root})))};
 const tones=body=>{const p=parse('title t\nsound 2\ntempo 1 120\npart hn\nmix hn players=1\n'+body);return chosenFor(p,p.parts[0],index).map(x=>x.tone)},steps=t=>t.slice(1).filter((x,i)=>Math.abs(x-t[i])>.5).length;
 assert.equal(steps(tones('@hn 1 {ff} g4:4 a4 g4 a4 | bb4 a4 g4 a4 | g4 bb4 a4 g4')),0);
 assert.ok(tones('@hn 1 {ff} c4:4 d4 c4 bb3').every(t=>t>.9));
});
