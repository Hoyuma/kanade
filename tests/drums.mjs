import test from 'node:test';
import assert from 'node:assert/strict';
import {tone,name,xml} from '../app/score.mjs';
import {drumNames,drumSound,drumPosition} from '../app/drums.mjs';
import {createScore,record,readRecord,newMeasure,finishEdit} from '../app/document.mjs';
import {scheduleNote} from '../app/performance.mjs';
import {layout,system} from '../app/system.mjs';
import {symbols,structure} from '../app/notation-identity.mjs';

const score=(bar,staffLines)=>createScore({title:'T12',part:'Drumset',bass:false,genre:'',concert:'',
 bars:[bar],attributes:[{staffKind:'percussion',...(staffLines===1?{staffLines}:{})}]});
const hit=(drum,d=8)=>({...tone(drumPosition(drum),d),drum});

test('T12 all 47 GM percussion sounds choose their own instrument and export one-based numbers',()=>{
 assert.equal(Object.keys(drumNames).length,47);
 for(let drum=35;drum<=81;drum++){
   const c=score([hit(drum)]),n=c.bars[0][0];
   const calls=[];
   scheduleNote((...args)=>calls.push(args),[n],0,0,4,1,.5,null,0);
   assert.equal(calls.length,1);
   assert.equal(calls[0][4],drumSound(drum));
   assert.equal(calls[0][4].name,name(n));
   assert.ok(Number.isFinite(calls[0][4].decay)&&Number.isFinite(calls[0][4].dark));
   const exported=xml(c);
   assert.ok(exported.includes('<midi-unpitched>'+(drum+1)+'</midi-unpitched>'));
   assert.ok(exported.includes('<unpitched>')&&!exported.includes('<pitch>'));
   assert.deepEqual(readRecord(structuredClone(record(c))).measures,c.measures);
 }
});

test('T12 one-line chord and secondary voice distinguish instruments at the same staff position',()=>{
 const c=score([{...hit(38),p:34,chord:[{p:34,a:0,drum:42}]}],1);
 const m=c.measures[0],n=m.events[0],calls=[];
 const before=structuredClone(c);
 m.layers={2:newMeasure([{...hit(36),p:34}],1,'4/4',false).events};
 finishEdit(c,before);
 for(const row of [m.events,m.layers[2]])scheduleNote((...args)=>calls.push(args),row,0,0,4,1,.5,null,0);
 assert.deepEqual(calls.map(args=>args[4].name),['小太鼓','閉じたハイハット','バスドラム']);
 const svg=system(c,layout(c,[0],1),-1,-1,true);
 for(const text of ['data-staff-lines="1"','小太鼓','閉じたハイハット','バスドラム'])assert.ok(svg.includes(text));
 for(const out of [svg,system(c,layout(c,[0],1),0,0)]){
   const heads=[...out.matchAll(/<ellipse cx="([^"]+)"/g)].map(match=>+match[1]);
   assert.equal(heads.length,2);
   assert.ok(Math.abs(heads[0]-heads[1])>=30);
   assert.ok(out.includes('>1声 小太鼓</text>')&&out.includes('>1声 閉じたハイハット</text>')&&out.includes('>2声 バスドラム</text>'));
   assert.equal(new Set([...out.matchAll(/y="([^"]+)" font-size="11" data-drum=/g)].map(hit=>hit[1])).size,3);
 }
 const data=xml(c);
 assert.equal(data.match(/<midi-unpitched>/g).length,3);
 assert.equal(data.match(/<instrument id=/g).length,3);
 assert.equal(data.match(/<display-step>B<\/display-step>/g).length,3);
 assert.deepEqual(readRecord(structuredClone(record(c))).measures,c.measures);
 const label=symbols(n),oldStaff=structure(m);
 n.chord[0].drum=46;delete m.staffLines;
 assert.notDeepEqual(symbols(n),label);
 assert.notDeepEqual(structure(m),oldStaff);
 assert.ok(!system(c,layout(c,[0],1),-1,-1,true).includes('data-staff-lines="1"'));
});

test('T12 unsupported instrument numbers, pitched chord members and altered unpitched notes cannot be committed',()=>{
 for(const patch of [{drum:34},{drum:82},{drum:'42'},{a:1},{r:true},{grace:1},{tie:true},{octave:1},
   {chord:[{p:38,a:0}]},{string:2,fret:3}])assert.throws(()=>score([{...hit(38),...patch}]));
 const c=score([hit(38)]);
 const bad=structuredClone(record(c));delete bad.measures[0].staffKind;
 assert.throws(()=>readRecord(bad));
});
