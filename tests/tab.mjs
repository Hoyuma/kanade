import test from 'node:test';
import assert from 'node:assert/strict';
import {tone,midi,xml} from '../app/score.mjs';
import {syncFrets,readTuning,tuningLabel} from '../app/tab.mjs';
import {createScore,newMeasure,finishEdit,record,readRecord} from '../app/document.mjs';
import {scheduleNote} from '../app/performance.mjs';
import {layout,system} from '../app/system.mjs';
import {setClef} from '../app/clefs.mjs';
import {symbols,structure} from '../app/notation-identity.mjs';

const guitar='E4 B3 G3 D3 A2 E2';
const score=bar=>createScore({title:'T12',part:'Guitar',bass:false,genre:'',concert:'',bars:[bar]});
const update=(c,fn)=>{
 const before=structuredClone(c);
 fn(c.measures[0]);
 finishEdit(c,before);
};
const tune=(c,label=guitar)=>update(c,m=>{m.tuning=readTuning(label)});

test('T12 simultaneous voices and sustained notes reserve distinct strings, including at exact tuplet boundaries',()=>{
 const c=score([tone(30,8)]),m=c.measures[0];
 m.layers={2:newMeasure([tone(31,8)],1,'4/4',false).events};
 tune(c);
 const a=m.events[0],b=m.layers[2][0];
 assert.notEqual(a.string,b.string);
 for(const t of [a,b])assert.equal(m.tuning[t.string-1]+t.fret,midi(t));
 const broken=record(c);
 const other=broken.measures[0].layers[2][0];
 other.string=a.string;other.fret=a.fret+1;
 assert.throws(()=>readRecord(broken));
 assert.throws(()=>update(c,()=>{b.string=a.string;b.fret=a.fret+1}),/同時/);
 const d=score([tone(30,4),{...tone(30,4),r:true}]),bar=d.measures[0];
 bar.layers={2:newMeasure([...Array.from({length:3},(_,i)=>({...tone(31,2),tri:i+1,r:i===0})),tone(30,4)],1,'4/4',false).events};
 tune(d);
 assert.equal(bar.events[0].string,1);
 assert.deepEqual(bar.layers[2].map(t=>t.string),[undefined,2,2,1]);
 assert.deepEqual(readRecord(structuredClone(record(d))).measures,d.measures);
 const conflict=structuredClone(record(d));
 Object.assign(conflict.measures[0].layers[2][1],{string:1,fret:1});
 assert.throws(()=>readRecord(conflict));
 assert.throws(()=>update(d,()=>{bar.layers[2][2].string=1}),/同時/);
});

test('T11/T12 active string, fret and staff edits use sounding pitch once, including a transposition',()=>{
 const c=score([tone(37,8)]),n=c.bars[0][0];
 c.measures[0].chromatic=-12;
 tune(c);
 assert.deepEqual([n.string,n.fret],[1,0]);
 update(c,()=>{n.fret=5});
 assert.equal(midi(n),81);
 update(c,()=>{n.p--});
 assert.equal(n.fret,3);
 update(c,()=>{n.string=2});
 assert.equal(midi(n)-12,62);
 const calls=[];
 scheduleNote((...args)=>calls.push(args),[n],0,1,4,1,.5,null,-12);
 assert.ok(Math.abs(calls[0][1]-293.66477)<.0001);
 const before=structure(c.measures[0]);
 const old=structuredClone(c);
 c.measures[0].tuning=readTuning('E4 A3 G3 D3 A2 E2');
 assert.throws(()=>syncFrets(c,old),/手修正/);
 assert.equal(n.fret,3);
 syncFrets(c,old,changes=>changes.length===1&&changes[0].from.join()==='2,3'&&changes[0].to.join()==='2,5');
 finishEdit(c,old);
 assert.equal(midi(n)-12,62);
 assert.notDeepEqual(before,structure(c.measures[0]));
 const reopened=readRecord(structuredClone(record(c)));
 assert.deepEqual(reopened.measures,c.measures);
 const invalid=record(c);
 invalid.measures[0].events[0].fret=8;
 assert.throws(()=>readRecord(invalid));
});

test('T12 chord strings, secondary voice, linked TAB rendering and all-member export',()=>{
 const c=score([{...tone(30,8),chord:[{p:32,a:0},{p:34,a:0}]}]);
 c.measures[0].layers={2:newMeasure([tone(21,8)],1,'4/4',false).events};
 tune(c);
 const n=c.bars[0][0];
 assert.equal(new Set([n,...n.chord].map(t=>t.string)).size,3);
 for(const t of [n,...n.chord])assert.equal(c.measures[0].tuning[t.string-1]+t.fret,midi(t));
 const before=symbols(n);
 update(c,()=>{n.chord[0].fret++});
 assert.notDeepEqual(symbols(n),before);
 const svg=system(c,layout(c,[0],1),0,0);
 assert.ok(svg.includes('data-tab-lines="6"')&&svg.includes('class="event"'));
 assert.equal(svg.match(/data-string=/g).length,4);
 update(c,m=>setClef(m,'TAB'));
 const tab=system(c,layout(c,[0],1),-1,-1,true);
 assert.ok(!tab.includes('data-tab-lines')&&!tab.includes('class="event"'));
 assert.equal(tab.match(/data-string=/g).length,4);
 const data=xml(c);
 assert.equal(data.match(/<staff-tuning/g).length,6);
 assert.equal(data.match(/<fret>/g).length,4);
 assert.equal(data.match(/<string>/g).length,4);
});

test('T12 manual E4 on string 3 stays put when linking or retuning string 6',()=>{
 const c=score([{...tone(30,8),manual:true,string:3,fret:9}]),n=c.bars[0][0];
 tune(c);
 assert.deepEqual([n.string,n.fret],[3,9]);
 tune(c,'E4 B3 G3 D3 A2 D2');
 assert.deepEqual([n.string,n.fret],[3,9]);
 const before=structuredClone(c);
 c.measures[0].tuning=readTuning('E4 B3 F3 D3 A2 D2');
 assert.throws(()=>syncFrets(c,before,()=>false),/手修正/);
 assert.deepEqual([n.string,n.fret],[3,9]);
});

test('T12 TAB-only view places a single string on its line and retains directions and repeated beats',()=>{
 const c=score([{...tone(30,8),tempo:120,words:'a tempo',dyn:'mp',lyric:'song'}]);
 tune(c,'E4');
 update(c,m=>setClef(m,'TAB'));
 const g=layout(c,[0],1),svg=system(c,g,0,0);
 assert.ok(svg.includes('y="'+(g.line-16)+'" font-size="12" data-string="1"'));
 for(const label of ['♩=120 a tempo','>mp<','>song<'])assert.ok(svg.includes(label),label);
 const d=score([tone(30,8)]);
 d.measures[0].layers={2:newMeasure([tone(28,2),{...tone(28,2),beatPattern:1},tone(29,4)],1,'4/4',false).events};
 tune(d);
 update(d,m=>setClef(m,'TAB'));
 const printed=system(d,layout(d,[0],1),-1,-1,true);
 assert.ok(printed.includes('𝄎 1拍'));
});

test('T12 legacy coordinates stay unlinked. Refuse ambiguous and unreachable linked edits atomically',()=>{
 const c=score([{...tone(30,4),string:4,fret:0},tone(31,4)]);
 const [a,b]=c.bars[0];
 update(c,()=>{a.fret=3});
 assert.equal(midi(a),64);
 const legacy=structuredClone(c);
 c.measures[0].tuning=readTuning(guitar);
 assert.throws(()=>syncFrets(c,legacy),/手修正/);
 syncFrets(c,legacy,changes=>changes[0].from.join()==='4,3'&&changes[0].to.join()==='4,14');
 finishEdit(c,legacy);
 const before=structuredClone(c);
 a.fret=5;b.fret=4;b.p++;
 const invalid=structuredClone(c);
 assert.throws(()=>syncFrets(c,before),/一致/);
 assert.deepEqual(structuredClone(c),invalid);
 const high=score([tone(30,4),tone(56,4)]);
 high.measures[0].tuning=readTuning(guitar);
 assert.throws(()=>syncFrets(high,{measures:[]}),/音域/);
 assert.ok(!high.bars[0][0].string);
 const chord=score([{...tone(30,8),chord:[{p:31,a:0}]}]);
 assert.throws(()=>tune(chord,'D4'),/同時/);
 assert.ok(!chord.bars[0][0].string);
 for(const label of ['','E4 ??','C#10','E4 B3 G3 D3 A2 E2 '.repeat(3)])assert.throws(()=>readTuning(label));
 assert.equal(tuningLabel(readTuning('Eb4, A♯3 D3 G2')),'D#4 A#3 D3 G2');
});
