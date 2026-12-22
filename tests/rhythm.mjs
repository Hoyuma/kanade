import test from 'node:test';
import assert from 'node:assert/strict';
import {base,dots,length,total,splitGroup,divisions,duration} from '../app/rhythm.mjs';
import {tone,study,changeLength,xml} from '../app/score.mjs';
import {wholeRest,clearVoice} from '../app/voices.mjs';
import {createScore,readRecord,record,finishEdit,newMeasure} from '../app/document.mjs';
const make=()=>createScore({title:'test',genre:'',concert:'',part:'test',bass:false,bars:study(false,false,3)});
test('T04 whole rest edits one voice and rejects overrun without clearing connections',()=>{
 const c=make(),m=c.measures[0],before=structuredClone(c);
 m.events[1].slur='start';m.events[3].slur='stop';
 const snapshot=structuredClone(c);
 assert.throws(()=>wholeRest(c,0,1,1),/小節末/);
 assert.deepEqual(structuredClone(c),snapshot);
 wholeRest(c,0,3,0);
 assert.deepEqual(m.events,snapshot.measures[0].events);
 assert.ok(m.layers[3][0].r&&!m.layers[3][0].slot);
 wholeRest(c,0,1,0);finishEdit(c,before);
 assert.ok(m.events[0].r&&m.events[0].d===8&&m.events.length===1);
 assert.equal(readRecord(structuredClone(record(c))).measures[0].layers[3][0].d,8);
});
test('T01 written ratio remains 14:16 and onsets end at four',()=>{
 const c=make(),before=structuredClone(c);c.measures[0].events=[tone(30,8)];
 splitGroup(c.bars[0],0,14,16);finishEdit(c,before);
 assert.deepEqual(length(c.bars[0][0]),[2,7]);assert.deepEqual(total(c.bars[0]),[4,1]);
 const s=xml(c);assert.equal(s.match(/<actual-notes>14/g).length,14);
 assert.equal(s.match(/<tuplet type=/g).length,2);
});
test('T03 exact length and divisions for four voices × 13 durations × five dots × note/rest',()=>{
 let count=0;
 for(let v=1;v<=4;v++)for(const d of base)for(let z=0;z<=4;z++)for(const r of [false,true]){
   const n=tone(30,d*(2-2**-z),r),div=divisions([[n]]);
   assert.equal(dots(n.d),z);assert.equal(duration(n,div)/div,n.d/2);count++;
 }
 assert.equal(count,520);
});
test('T04 overwrite removes only lost endpoints and fills the uncovered tail',()=>{
 const bars=study(),b=bars[0],keep=b[2];
 b[1].slur='start';bars[1][1].slur='stop';changeLength(bars,0,0,3);
 assert.equal(b[1].r,true);assert.equal(b[1].d,1);assert.equal(b[2],keep);assert.ok(!bars[1][1].slur);
 changeLength(bars,0,0,2);assert.ok(b[1].r);assert.equal(total(b)[0],4);
 const original=structuredClone(bars);
 assert.throws(()=>changeLength(bars,0,b.length-1,3),/小節末/);assert.deepEqual(bars,original);
 changeLength(bars,0,0,8);assert.equal(b.length,1);
});
test('T04 four voices, remove one, restore without a printed rest',()=>{
 const c=make(),m=c.measures[0];
 m.layers=Object.fromEntries([2,3,4].map(v=>[v,newMeasure([tone(25+v,8)],1,'4/4',false).events]));
 const before=record(c).musicxml;
 assert.equal(before.match(/<backup>/g).length,3);
 clearVoice(c,0,2);const saved=readRecord(JSON.parse(JSON.stringify(record(c))));
 assert.ok(!saved.measures[0].layers[2]);assert.equal(saved.measures[0].layers[3][0].p,28);
 assert.ok(!xml(saved).includes('<voice>2</voice>'));
 clearVoice(saved,0,1);assert.ok(!xml(saved).replace(/<forward>.*?<\/forward>/g,'').includes('<voice>1</voice>'));
});
import {selection,applyRange} from '../app/selection.mjs';
test('T04 reverse range across a barline, reject a partial tie and invalid bulk durations',()=>{
 const c=make(),b=c.bars;
 const a=b[0][3],z=b[1][0],selected=selection(b,z.id,a);
 assert.deepEqual(selected,[a,z]);
 z.p=a.p;z.a=a.a;
 applyRange(c,selected,'tie');assert.equal(a.tie,true);
 assert.throws(()=>applyRange(c,[a],'semi',1,()=>assert.fail()),/両端/);
 applyRange(c,selected,'slur');assert.equal(z.slur,'stop');
 const before=structuredClone(c);
 assert.throws(()=>applyRange(c,selected,'dur','4'),/小節末/);
 assert.deepEqual(structuredClone(c),before);
 applyRange(c,selected,'slur');assert.ok(!a.slur&&!z.slur);
});
test('T02 range triplet keeps pitches and adds a rest; T03 manual beams',()=>{
 const c=make(),b=c.bars[0],first=b[0],last=b[1];
 applyRange(c,[first,last],'triplet');
 assert.equal(b[0],first);assert.equal(b[1],last);assert.ok(b[2].r);
 assert.deepEqual(total(b),[4,1]);
 const e=make();e.measures[0].events=Array.from({length:8},()=>tone(30,1));
 const range=e.bars[0].slice(1,5);
 applyRange(e,range,'beam','join');
 assert.equal(xml(e).match(/<beam number="1">/g).length,4);
 applyRange(e,range,'beam','break');assert.ok(!xml(e).includes('<beam'));
});
test('T04 an empty voice cannot be materialized by a range edit',()=>{
 const c=make();clearVoice(c,1,1);
 const old=structuredClone(c);
 assert.throws(()=>applyRange(c,selection(c.bars,c.bars[0][3].id,c.bars[2][0]),'dur',2),/未入力/);
 assert.deepEqual(structuredClone(c),old);
 const b=c.bars[0];
 assert.throws(()=>applyRange(c,b.slice(0,2),'dur',4),/重なり/);
 assert.deepEqual(structuredClone(c),old);
});

import {insertBefore,duplicateSelection} from '../app/engraving.mjs';
import {addTriplet} from '../app/model.mjs';
test('T04 editing may not split a chord member tie or leave an orphan across a removed voice',()=>{
 const bar=[tone(29,4),tone(32,4)];
 bar[0].chord=[{p:32,a:0,tie:true}];
 const before=structuredClone(bar);
 assert.throws(()=>addTriplet(bar,0));
 assert.throws(()=>splitGroup(bar,0,3,2));
 assert.throws(()=>duplicateSelection(bar,[bar[0]],'4/4'));
 assert.throws(()=>insertBefore(bar,1,[tone(31,2)],'4/4'));
 assert.deepEqual(bar,before);
 const c=make();
 for(const m of c.measures)m.layers={3:[tone(32,8)]};
 const start=c.measures[0].layers[3][0],end=c.measures[2].layers[3][0];
 start.slur='start';end.slur='stop';start.slurNumber=end.slurNumber=2;
 clearVoice(c,1,3);
 assert.ok(!start.slur&&!start.slurNumber&&!end.slur&&!end.slurNumber);
});
