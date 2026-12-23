import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tone,midi,check} from '../app/score.mjs';
import {sum} from '../app/model.mjs';
import {layout,system} from '../app/system.mjs';
import {setFormat,regroup,insertBefore,duplicateSelection,shiftPitch,rangeLabel,concertSheet} from '../app/engraving.mjs';
import {scheduleNote} from '../app/performance.mjs';
import {tempoMap} from '../app/tempo.mjs';
import {openNotebook} from '../tools/notebook.mjs';

test('T04 insertion preserves following pitches and duplicate uses distinct IDs',()=>{
 const b=[{...tone(30),id:'n1',chord:[{id:'n2',p:32,a:0}]},tone(33),tone(30,4,true)];
 const i=duplicateSelection(b,[b[0]],'4/4');
 assert.equal(i,1);assert.equal(sum(b),8);
 assert.notEqual(b[1].id,b[0].id);assert.notEqual(b[1].chord[0].id,b[0].chord[0].id);
 insertBefore(b,0,[tone(31)],'4/4');assert.deepEqual(b.map(n=>n.p),[31,30,30,33]);
 const before=structuredClone(b);assert.throws(()=>insertBefore(b,1,[tone(31)],'4/4'));assert.deepEqual(b,before);
});
test('T11 transposition projects all chord members without modifying originals',()=>{
 const a={...tone(28),chord:[{p:30,a:0}]},b=tone(56);
 assert.throws(()=>shiftPitch([a,b],12));assert.equal(a.p,28);
 const c={measures:[{events:[a],chromatic:-2,layers:{2:[tone(29)]}}]};
 const result=concertSheet(c);
 assert.equal(midi(result.bars[0][0]),58);assert.equal(midi(result.bars[0][0].chord[0]),62);
 assert.equal(midi(result.measures[0].layers[2][0]),60);
 assert.equal(rangeLabel([[a]]),'ド4 〜 ミ4');assert.equal(a.p,28);
});
test('T11 tempo ramp integral, a tempo and partial starts use the same clock',()=>{
 const a={events:[{...tone(32),curve:'rit'},tone(33)]},b={events:[{...tone(31),words:'a tempo'}]};
 const v=[a,b].map((measure,index)=>({measure,index}));
 const all=tempoMap(v,0,2,60);
 assert.ok(Math.abs(all.bars[0](.5)+Math.log(.9)/.2)<1e-8);
 assert.equal(all.lengths[1],1.25);assert.equal(all.lengths[2],1);
 assert.equal(tempoMap(v,1,1,60).lengths[0],1);
});
test('T11 performed ornament, octave, glide, pedal, after grace and vibrato',()=>{
 function run(props){const sounds=[],events=[{...tone(33),...props},tone(34)];
 scheduleNote((...a)=>sounds.push(a),events,0,0,1,1,.3,null,0);return sounds}
 const s=run({octave:1,glide:true,pedal:'line',vibrato:true,afterGrace:true,grace:1}).sort((a,b)=>a[0]-b[0]);
 assert.equal(s[0][1],880);assert.ok(s[0][2]>1);assert.equal(s[0][5].vibrato,true);
 assert.ok(s[0][5].glideTo>490);assert.ok(s[1][0]>.8);
 for(const [k,n] of Object.entries({prall:3,up:4,down:4,trill:12,picking:8}))assert.equal(run({ornament:k}).length,n);
 assert.ok(run({short:'stroke'})[0][2]<.3);
 assert.ok(!check([[{...tone(30,8),glide:true}]]));
});
test('T12 section, joining, width and frame storage remain distinct from scan geometry',()=>{
 const measures=Array.from({length:4},()=>({events:[tone(32,8)]}));
 const c={measures,bars:measures.map(m=>m.events),meters:Array(4).fill('4/4'),clefs:Array(4).fill(false)};
 const original=layout(c,[0],1).bars[0];
 setFormat(measures[0],'scale','150');setFormat(measures[0],'horizontal','20');setFormat(measures[0],'caption','A < B');
 const g=layout(c,[0],1);
 assert.equal(g.bars[0].width,original.width*1.5);assert.equal(g.bars[0].x,original.x+20);
 assert.match(system(c,g,0,0),/A &lt; B/);
 const raw=layout(c,[0],1,{sourceWidths:new Map([[0,120]])}).bars[0];assert.equal(raw.width,120);assert.equal(raw.x,original.x);
 setFormat(measures[1],'section');setFormat(measures[2],'join');
 assert.deepEqual(regroup([[0,1],[2,3]],measures),[[0],[1,2,3]]);
 assert.throws(()=>setFormat(measures[1],'fixed','999'));setFormat(measures[0],'reset');assert.ok(!measures[0].format);
});
test('T13 local notebook launches only a configured application and never overwrites notes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'notebook-test-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const exe=join(dir,'tuzuri.exe');await writeFile(exe,'synthetic');
 let file;
 function launch(cmd,args,opts){
   assert.equal(cmd,exe);assert.equal(opts.shell,false);assert.equal(args.length,1);file=args[0];
   const child=new EventEmitter();child.unref=()=>{};queueMicrotask(()=>child.emit('spawn'));return child;
 }
 assert.equal(await openNotebook(dir,'s-111',exe,launch),true);
 const saved=file;await writeFile(saved,'test');
 assert.equal(await openNotebook(dir,'s-111',exe,launch),true);assert.equal(file,saved);assert.equal(await readFile(file,'utf8'),'test');
 await assert.rejects(openNotebook(dir,'../escape',exe,launch));
 assert.equal(await openNotebook(dir,'s-111',join(dir,'other.exe'),launch),false);
});

test('T04 preserve tie and glide endpoints and reject out-of-range octave or duplicate marks',()=>{
 for(const key of ['glide','tie']){
   const b=[{...tone(31),[key]:true},tone(31),tone(30,4,true)];
   assert.throws(()=>insertBefore(b,1,[tone(31)],'4/4'));
 }
 for(const props of [{p:8,octave:-2},{p:56,octave:2},{p:55,grace:1,octave:2},
   {octave:2,chord:[{p:56,a:0}]},{ornament:'picking',tremolo:2},{art:'trill',ornament:'trill'},{art:'staccatissimo',short:'stroke'}])
   assert.equal(check([[{...tone(33,8),...props}]]),false,JSON.stringify(props));
 assert.equal(check([[{...tone(31,4),tie:true},{...tone(31,4),octave:1}]]),false);
});

import {applyRange} from '../app/selection.mjs';
import {xml} from '../app/score.mjs';
test('T03 mixed beams span short groups and draw isolated secondary hooks',()=>{
 const b=[.5,1,.25,.25,1,1,4].map(d=>tone(33,d));
 const c={bars:[b],meters:['4/4'],clefs:[false],part:'test',title:'test'};
 applyRange(c,b.slice(0,5),'beam','join');
 const raw=xml(c);
 assert.match(raw,/<beam number="2">forward hook/);
 for(const level of [2,3])for(const role of ['begin','end'])assert.ok(raw.includes('<beam number="'+level+'">'+role+'</beam>'));
 assert.doesNotMatch(system(c,layout(c,[0],1),0,0),/NaN|undefined/);
 applyRange(c,b.slice(2,4),'beam','break');
 assert.ok(!xml(c).includes('<beam '));
});

import {printPlan} from '../app/annotated-pdf.mjs';
test('T12 edited part PDF groups systems, honors page breaks and excludes private notes',()=>{
 const bars=Array.from({length:10},()=>[tone(32,8)]);
 const measures=bars.map((events,i)=>({events,number:i===0?'0':String(i),meter:'4/4',id:'m'+i}));
 const c={title:'<x/>',part:'A & B',measures,bars,meters:bars.map(()=>'4/4'),clefs:bars.map(()=>false),notes:[{text:'private'}]};
 measures[1].breakBefore="system";measures[1].breakManual=true;measures[2].format={above:12,below:6};
 measures[3].breakBefore="page";measures[3].breakManual=true;measures[3].layers={2:[tone(22,8)]};
 const plan=printPlan(c,{cols:4,rows:2});
 assert.deepEqual(plan.pages.map(page=>page.map(line=>line.ids)),[[[0],[1,2]],[[3,4,5,6],[7,8,9]]]);
 const a=plan.svg(0),b=plan.svg(1);
 assert.match(a,/&lt;x\/&gt;　A &amp; B/);assert.match(a,/>0<\/text>/);
 assert.match(b,/data-voice="2"/);assert.doesNotMatch(a+b,/data-do|private|NaN|原譜/);
 assert.throws(()=>printPlan(c,{cols:0}));
});

test('T08 a direction on a rest is printed even with multirests collapsed',()=>{
 const bars=[[tone(30,8,true)],[{...tone(30,8,true),words:'Andante',tempo:80,art:'caesura'}]];
 const measures=bars.map((events,i)=>({events,id:'m'+i,number:String(i+1),meter:'4/4'}));
 measures[0].restSpan=2;
 const c={title:'Rest',measures,bars,meters:['4/4','4/4'],clefs:[false,false]};
 for(const openRests of [true,false]){
   const svg=printPlan(c,{openRests}).svg(0);
   assert.ok(svg.includes('Andante')&&svg.includes('=80')&&svg.includes('data-art="caesura"'));
   assert.ok(!svg.includes('data-rest-count'));
 }
});
