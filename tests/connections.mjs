import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,finishEdit,record,readRecord,newMeasure} from '../app/document.mjs';
import {setSlur,spans} from '../app/model.mjs';
import {tone,xml,changeLength,matchesXml} from '../app/score.mjs';
import {setHairpin,hairpinSteps} from '../app/ramps.mjs';
import {time} from '../app/model.mjs';
import {slurs,removeSlur} from '../app/connections.mjs';
import {setPair,setStrokes,total,levels,splitGroup} from '../app/rhythm.mjs';
import {applyBeams,metricBeams,defaultGroups} from '../app/beaming.mjs';
import {applyRange} from '../app/selection.mjs';
import {clearVoice} from '../app/voices.mjs';
import {layout,system} from '../app/system.mjs';
import {scheduleNote} from '../app/performance.mjs';

const make=(bars,meters)=>createScore({title:'T04',part:'Part',genre:'',concert:'',bass:false,bars,meters});
const same=(count,d)=>Array.from({length:count},()=>tone(32,d));
const printed=c=>system(c,layout(c,[0],1),-1,-1,true);
test('T04 shared starts and ends, overlap and a new slur at the closing note',()=>{
 const c=make([same(8,1)]),b=c.bars[0];
 for(const [a,z] of [[0,6],[0,3],[1,3],[3,5],[2,7]])setSlur(c.bars,b[a],b[z]);
 assert.equal(slurs(b[3]).length,3);
 assert.equal(spans(c.bars).length,5);
 assert.equal(printed(c).match(/data-link="1-slur"/g).length,5);
 assert.equal(xml(c).match(/<slur /g).length,10);
 assert.deepEqual(readRecord(structuredClone(record(c))).measures,c.measures);
 applyRange(c,b.slice(0,4),'slur');
 assert.deepEqual(spans(c.bars).map(pair=>pair.slice(0,2)),[[1,3],[3,5],[0,6],[2,7]]);
 changeLength(c.bars,0,2,2);
 assert.deepEqual(spans(c.bars).map(pair=>pair.slice(0,2)),[[0,5],[2,6]]);
 const before=structuredClone(c);
 assert.throws(()=>removeSlur(b[0],b[6],4));
 assert.deepEqual(structuredClone(c),before);
 b[0].slurNumber=b[5].slurNumber=1;
 assert.ok(xml(c).includes('<slur type="start" number="1"/>'));
});
test('T04 voice deletion only clears affected slurs and invalid endpoint lists are rejected',()=>{
 const c=make([same(4,2),same(4,2),same(4,2)]),b=c.bars[0];
 for(const m of c.measures)m.layers={2:newMeasure(same(4,2),1,'4/4',false).events};
 const rows=c.measures.map(m=>m.layers[2]);
 for(const [i,j] of [[0,1],[1,1],[2,2]])setSlur(rows,rows[0][0],rows[i][j]);
 clearVoice(c,1,2);
 assert.deepEqual(spans(rows),[[0,1,'slur']]);
 assert.deepEqual(readRecord(structuredClone(record(c))).measures,c.measures);
 setSlur(c.bars,b[0],b[2]);
 for(const endpoint of [['start',1],['stop',17],['bad',2],['stop','2'],null]){
   b[0].moreSlurs=[endpoint];
   assert.throws(()=>record(c));
 }
});
test('T03 compound and additive beaming, mixed exact onsets, boundary and stem conflict',()=>{
 const c=make([same(8,1)],['3+2+3/8']),b=c.bars[0];
 assert.equal(defaultGroups('6/8'),'3+3');
 assert.equal(defaultGroups('3+2+3/8'),'3+2+3');
 assert.deepEqual(metricBeams(b,'3+2+3/8'),['begin','continue','end','begin','end','begin','continue','end']);
 assert.equal(printed(c).match(/stroke-width="4.6"/g).length,3);
 assert.ok(!b.some(n=>n.beam));
 applyBeams(b,'3+2+3/8','2+2+2+2');
 assert.equal(printed(c).match(/stroke-width="4.6"/g).length,4);
 assert.equal(xml(c).match(/<beam number="1">begin/g).length,4);
 const old=structuredClone(c);
 assert.throws(()=>applyBeams(b,'3+2+3/8','3+4'));
 assert.deepEqual(structuredClone(c),old);
 b[0].stem='down';b[1].stem='up';
 applyBeams(b,'4/4');
 assert.deepEqual(b.slice(0,2).map(n=>n.beam),['none','none']);
 const oldXML=xml(c,false,false,false,'before-slot-count');
 assert.ok(!oldXML.includes('kanade/beam-break')&&matchesXml(c,oldXML,3));
 const mix=[tone(31,2),tone(32,1),tone(32,.5),tone(32,.5)];
 splitGroup(mix,0,3,2);
 assert.deepEqual(metricBeams(mix,'2/4'),['begin','continue','end','begin','continue','end']);
});
test('T02 splitting any part of a hairpin preserves the span and net dynamic change',()=>{
 for(const selected of [[0],[0,1,2]]){
   for(const k of selected){
     const c=make([same(4,2)]),b=c.bars[0],before=structuredClone(c);
     setHairpin(selected.map(i=>b[i]),'crescendo');
     splitGroup(b,k,3,2);
     finishEdit(c,before);
     const steps=hairpinSteps(c.measures,time);
     assert.equal(steps.size,selected.length+2);
     assert.ok(Math.abs([...steps.values()].reduce((a,v)=>a*v,1)-1.5)<1e-10);
     assert.equal(xml(c).match(/<wedge /g).length,2);
   }
 }
});
test('T01/T03 chord pair nested in a triplet, exact duration, alternating strikes and independent clear',()=>{
 const c=make([same(4,2)]),b=c.bars[0],before=structuredClone(c);
 splitGroup(b,0,3,2);
 b[1].p=35;
 b[0].chord=[{p:36,a:0}];b[1].chord=[{p:39,a:0}];
 setPair(b,0,4);
 finishEdit(c,before);
 assert.deepEqual(b[0].ratio,[6,2]);
 assert.deepEqual(levels(b[0]),[[3,2,true,false]]);
 assert.deepEqual(total(b),[4,1]);
 assert.equal(printed(c).match(/stroke-width="3.2"/g).length,4);
 assert.deepEqual(readRecord(structuredClone(record(c))).measures,c.measures);
 const calls=[];
 // At quarter=60 each half lasts 1/3 s. Nearest 64th-note subdivision
 // gives five attacks per half, two pitches per attack.
 for(const i of [0,1])scheduleNote((...args)=>calls.push(args),b,i,i/3,1/3,1,.5,null,0);
 assert.equal(calls.length,20);
 for(let i=0;i<20;i++){
   assert.equal(calls[i][1],calls[i%4][1]);
   assert.ok(Math.abs(calls[i][0]-Math.floor(i/2)/15)<1e-10);
 }
 assert.notEqual(calls[0][1],calls[2][1]);
 setStrokes(b,1,2);assert.equal(b[0].tremolo,2);
 setPair(b,1);
 assert.deepEqual(b[0].ratio,[3,2]);assert.equal(b[0].d,1);
 assert.deepEqual(total(b),[4,1]);
 for(const i of [2,5])assert.throws(()=>setPair(b,i));
 setStrokes(b,1,'roll');
 const rolls=[];
 scheduleNote((...args)=>rolls.push(args),b,1,0,1,1,.5,null,0);
 assert.equal(rolls.length,44);
 assert.match(printed(c),/class="buzz-roll"/);
 assert.match(xml(c),/<tremolo type="unmeasured">0<\/tremolo>/);
 setStrokes(b,1,0);assert.ok(!b[1].roll);
});
