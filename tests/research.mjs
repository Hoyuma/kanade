import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createScore,digest,insertMeasure} from '../app/document.mjs';
import {study,tone} from '../app/score.mjs';
import {position} from '../app/practice.mjs';
import {difficulty,entry,locateEntry,journalCsv,validEntry} from '../app/journal.mjs';
import {inspectNote,fingerOptions,slideOptions,doubleStops} from '../app/research.mjs';
import {analyze,wav,timeline} from '../app/take.mjs';
import {listPractice,readTake,savePracticeEntry} from '../tools/practice.mjs';

const score=()=>createScore({title:'=1+1',genre:'',part:'vn',concert:'test',bass:false,bars:study()});
const silence=new Int16Array(16000);
function tones(rate){
 return Int16Array.from({length:rate},(_,i)=>{
   const t=i/rate;
   return t>=.1&&t<.35||t>=.6&&t<.9?Math.round(14000*Math.sin(2*Math.PI*t*(t<.5?440:220*2**(.25/12)))):0;
 });
}

test('history follows measure and note IDs, protecting missing and noncontiguous ranges',()=>{
 const c=score(),bars=c.measures.slice(1,4),focus=bars[1];
 const row=entry(c,'stop',bars,60,90,focus,focus.events[2]);
 assert.ok(validEntry(row));
 assert.deepEqual(locateEntry(c,row),{i:2,j:2});
 insertMeasure(c,0,study()[0]);
 assert.deepEqual(locateEntry(c,row),{i:3,j:2});
 assert.equal(position(c,row).label,'3〜5');
 insertMeasure(c,3,study()[0]);
 assert.equal(position(c,row),undefined);
 assert.equal(locateEntry(c,row).i,4);
 focus.events.splice(2,1);
 assert.equal(locateEntry(c,row).j,-1);
 c.measures.splice(4,1);
 assert.equal(locateEntry(c,row),null);
});

test('difficulty counts only stops and manual retries, CSV is labeled and quotes formulas',()=>{
 const c=score(),bars=c.measures.slice(1,4);
 bars[1].rehearsal='A,"B"';
 const rows=['stop','played','retry','complete','stop'].map(k=>entry(c,k,bars,72,100,bars[1]));
 const map=difficulty(rows);
 assert.equal(map.size,1);
 assert.deepEqual(map.get(bars[1].id),{stop:2,retry:1,total:3});
 const csv=journalCsv(rows);
 assert.match(csv,/"'=1\+1"/);
 assert.match(csv,/"A,""B"""/);
 assert.match(csv,/"2","4"/);
 assert.equal(validEntry({...rows[0],bpm:0}),false);
 assert.equal(validEntry({...rows[0],ids:['missing']}),false);
});

test('transposition, interval across a rest, compound beat, harmony, chord',()=>{
 const c=score(),m=c.measures[1];
 c.measures[0].events=[tone(32,8)];
 m.chromatic=-2;m.meter='6/8';
 m.events=[tone(31,3,true),{...tone(33,3),chord:[tone(35)]}];
 assert.equal(inspectNote(c,1,0).written,'休符');
 const result=inspectNote(c,1,1,0);
 assert.equal(result.beat,2);
 assert.equal(result.sounding,'ソ4');
 assert.equal(result.written,'ラ4');
 assert.equal(result.hz,392);
 assert.equal(result.role,'完全5度');
 assert.equal(result.previous,67);
 assert.deepEqual(result.chord,[70]);
});

test('violin open strings, alternative fingers, double stops and trombone partials',()=>{
 assert.ok(fingerOptions(62).some(x=>x.string==='D'&&x.position===0));
 assert.ok(fingerOptions(62).some(x=>x.string==='G'&&x.finger==='4'));
 assert.equal(fingerOptions(54).length,0);
 assert.ok(doubleStops(62,69).some(pair=>pair.every(x=>x.position===0)));
 assert.deepEqual(slideOptions(46)[0],{position:1,harmonic:2,cents:0});
 assert.ok(slideOptions(58).some(x=>x.position===1&&x.harmonic===4));
 assert.ok(slideOptions(58).some(x=>x.position===5&&x.harmonic===5));
 assert.equal(slideOptions(1).length,0);
});

test('PCM analysis detects two attacks, pitch, signed cents and silence at common rates',()=>{
 assert.deepEqual(analyze(silence,16000),[]);
 for(const rate of [16000,44100,48000]){
   const a=analyze(tones(rate),rate);
   assert.equal(a.length,2);
   assert.ok(Math.abs(a[0].ms-100)<=10);
   assert.ok(Math.abs(a[1].ms-a[0].ms-500)<=10);
   assert.deepEqual(a.map(x=>x.pitch),[69,57]);
   assert.ok(Math.abs(a[0].cents)<=1&&Math.abs(a[1].cents-25)<=1);
 }
});

test('take offsets use actual written durations including initial rests and tuplets',()=>{
 const bars=[{id:'a',chromatic:-2,events:[tone(30,2,true),tone(33,1)]},
   {id:'b',events:[1,2,3].map(tri=>({...tone(33,1),tri}))},{id:'c',events:[tone(31)]}];
 const t=timeline(bars,60,[{ms:1500}]);
 assert.equal(t.expected,67);
 assert.deepEqual(t.points.map(p=>p.ms),[500,2000,3000]);
});

test('practice archive retries, rejects changed metadata, missing audio and corruption',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'kanade-practice-'));
 try{
   const c=score(),bars=c.measures.slice(0,2);
   const row=entry(c,'take',bars,80,100),blob=wav(silence,16000),bytes=Buffer.from(await blob.arrayBuffer());
   row.audio={hash:await digest(blob),duration:1000,attacks:[],...timeline(bars,80,[])};
   assert.equal(bytes.toString('ascii',0,4),'RIFF');
   assert.equal(bytes.readUInt32LE(24),16000);
   assert.equal(bytes.readUInt32LE(40),32000);
   await assert.rejects(savePracticeEntry(dir,row,bytes.subarray(1)));
   await assert.rejects(savePracticeEntry(dir,{...row,id:'../other'},bytes));
   assert.deepEqual(await listPractice(dir,c.id),[]);
   for(let n=0;n<2;n++)assert.equal(await savePracticeEntry(dir,row,bytes),row.id);
   await assert.rejects(savePracticeEntry(dir,{...row,target:130},bytes));
   assert.deepEqual(await listPractice(dir,c.id),[row]);
   assert.deepEqual(await readTake(dir,c.id,row.id),bytes);
   assert.deepEqual(await listPractice(dir,'other'),[]);
   const root=join(dir,'Practice'),song=join(root,(await readdir(root))[0]);
   const record=join(song,(await readdir(song))[0]);
   await writeFile(join(record,row.id+'.wav'),'corrupt');
   await assert.rejects(readTake(dir,c.id,row.id));
   await assert.rejects(listPractice(dir,c.id));
   await assert.rejects(savePracticeEntry(dir,row,bytes));
 }finally{await rm(dir,{recursive:true,force:true})}
});
