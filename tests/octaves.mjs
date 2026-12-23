import test from 'node:test';
import assert from 'node:assert/strict';
import {tone,check,xml} from '../app/score.mjs';
import {createScore,record,readRecord,newMeasure,finishEdit} from '../app/document.mjs';
import {layout,system} from '../app/system.mjs';
import {setOctave} from '../app/octaves.mjs';
import {setClef} from '../app/clefs.mjs';
import {confirmedOnly} from '../app/partial-review.mjs';
import {adjust,readyScore} from '../app/recognition-draft.mjs';
import {symbols} from '../app/notation-identity.mjs';
import {copyRange,pasteRange} from '../app/bar-ops.mjs';
import {ensemblePlan} from '../app/ensemble-play.mjs';
import {playbackCopy} from '../app/studio-copy.mjs';

const row=(p=28)=>[tone(p,4),tone(p+1,4)];
const make=(n=4)=>createScore({title:'A06',genre:'',concert:'',bass:false,part:'Flute',bars:Array.from({length:n},()=>row())});
const voices=c=>{
 for(const [i,m] of c.measures.entries())m.layers=Object.fromEntries([2,3,4].map(v=>
   [v,newMeasure(row(26+2*v),i+1,m.meter,false).events]));
 return c;
};
const play=(c,first=0)=>ensemblePlan({sheets:[{name:c.part,measures:c.measures}],sizes:c.measures.map(()=>8)},first,c.measures.length-1,undefined,60);
const midi=plan=>plan.sounds.map(s=>Math.round(2*(69+12*Math.log2(s[1]/440)))/2);
const shifts=[1,-1,2,-2],lane=(c,v)=>c.measures.flatMap(m=>v===1?m.events:m.layers[v]);

test('A06 four simultaneous octave lines across systems, a page and a middle rest',()=>{
 const c=voices(make(3));
 c.measures[1].breakBefore='system';
 c.measures[2].breakBefore='page';
 c.bars[1].forEach(n=>n.r=true);
 const before=structuredClone(record(c));
 for(const [k,shift] of shifts.entries())setOctave(lane(c,k+1).slice(1,5),shift,k+1);
 finishEdit(c,before);
 const saved=structuredClone(record(c)),copy=readRecord(saved);
 assert.equal(saved.schemaVersion,3);
 assert.equal(xml(copy),saved.musicxml);
 assert.equal(saved.musicxml.match(/<octave-shift /g).length,8);
 assert.equal(saved.musicxml.match(/<octave-shift type="stop"/g).length,4);
 for(const [k,shift] of shifts.entries()){
   const notes=lane(copy,k+1);
   assert.deepEqual(notes.map(n=>n.octavePhase),[undefined,'start','continue','continue','stop',undefined]);
   assert.ok(notes.slice(1,5).every(n=>n.manual&&n.octave===shift));
   assert.equal((saved.musicxml.match(new RegExp('octave-shift [^>]+number="'+(k+1)+'"','g'))??[]).length,2);
   assert.notDeepEqual(symbols(notes[1]),symbols({...notes[1],octavePhase:'stop'}));
 }
 for(const i of [0,1,2]){
   const g=layout(copy,[i],1);
   for(const print of [false,true]){
     g.print=print;
     const svg=system(copy,g,-1,-1,print);
     assert.equal(svg.match(/data-octave=/g).length,4);
     assert.ok(!svg.includes('NaN'));
     // Lines above the staff stack upwards, lines below it downwards.
     const rows=[1,2,3,4].map(v=>+svg.match(new RegExp('data-octave="'+v+'"[^]*?<path d="M[^ ]+ ([^H]+)H'))[1]);
     assert.ok(rows[0]<g.line-40&&rows[2]<g.line-40&&Math.abs(rows[0]-rows[2])>=12);
     assert.ok(rows[1]>g.line&&rows[3]>g.line&&Math.abs(rows[1]-rows[3])>=12&&Math.max(...rows)<g.h);
     for(const [k,label] of ['8va','8vb','15ma','15mb'].entries()){
       assert.ok(svg.includes('data-octave="'+(k+1)+'" data-shift="'+shifts[k]+'" data-opening="'+(i===0)+'" data-closed="'+(i===2)+'"'));
       assert.ok(svg.includes('>'+label+'</text>'));
     }
   }
 }
 const full=system(copy,layout(copy,[0,1,2],3),-1,-1,true);
 assert.equal(full.match(/data-opening="true" data-closed="true"/g).length,4);
 for(const [k,shift] of shifts.entries())setOctave(lane(c,k+1).slice(1,5),shift,k+1);
 finishEdit(c,saved);
 assert.equal(xml(c),before.musicxml);
});

test('A06 shift exactly once despite octave clef, transpose, grace, chromatic alteration and chord',()=>{
 const c=make(2);
 for(const m of c.measures){m.chromatic=-2;setClef(m,'G-1')}
 Object.assign(c.bars[0][0],{grace:1,chord:[{id:'e4',p:30,a:0}]});
 c.bars[0][1].a=.5;
 c.bars[1][1].inline={clef:'F1'};
 const original=layout(c,[0,1],2);
 setOctave(c.bars.flat(),2);
 const g=layout(c,[0,1],2);
 assert.deepEqual(g.notes.map(p=>p.level),original.notes.map(p=>p.level));
 assert.deepEqual(midi(play(c)),[84,82,86,84.5,82,84]);
 assert.deepEqual(midi(play(c,1)),[82,84]);
 assert.match(xml(c),/<pitch><step>C<\/step><alter>0<\/alter><octave>6<\/octave><\/pitch>/);
 assert.equal(xml(c).match(/<octave-shift /g).length,2);
 assert.deepEqual(c.bars.flat().map(n=>n.p),[28,29,28,29]);
});

test('A06 changing or deleting just part of a line, including a silent middle bar, is rejected',()=>{
 const c=make(5);
 c.bars[1].forEach(n=>n.r=true);
 setOctave(c.bars.flat().slice(1,5),1);
 const snapshot=structuredClone(record(c));
 for(const notes of [c.bars.flat().slice(1,4),c.bars[0],c.bars.flat().slice(0,5),c.bars.flat().slice(2,5)]){
   assert.throws(()=>setOctave(notes,-1));
   assert.deepEqual(record(c),snapshot);
 }
 assert.throws(()=>copyRange(c,0,2));
 assert.throws(()=>copyRange(c,1,3));
 assert.throws(()=>pasteRange(c,1,copyRange(c,3,4)));
 for(const patch of [{octavePhase:'stop'},{octave:undefined},{octave:-1},{octaveNumber:4},{slot:true}]){
   const bad=structuredClone(snapshot);
   Object.assign(bad.measures[1].events[0],patch);
   assert.throws(()=>readRecord(bad));
 }
 const old=readRecord(structuredClone(snapshot));
 old.measures.splice(1,1);
 assert.ok(check(old.bars));
 assert.throws(()=>finishEdit(old,snapshot),/オクターブ/);
 const changed=readRecord(structuredClone(snapshot));
 setOctave(changed.bars.flat().slice(1,5),-2);
 finishEdit(changed,snapshot);
 assert.deepEqual(midi(play(changed)).slice(0,4),[60,38,36,62]);
});
test('A06 prevent crossing sparse voices, incomplete ties and invalid octave numbers',()=>{
 const c=voices(make(3));
 setOctave(lane(c,3),1,3);
 delete c.measures[1].layers[3];
 assert.throws(()=>record(c));
 for(const shift of [-3,0,1.5,3])assert.throws(()=>setOctave(row(),shift));
 for(const number of [-1,0,1.5,17,'2'])assert.throws(()=>setOctave(row(),1,number));
 const tied=make(1),[a,b]=tied.bars[0];
 a.tie=true;b.p=a.p;
 setOctave([a],-1);
 assert.throws(()=>record(tied));
 setOctave([b],-1);
 assert.deepEqual(midi(play(tied)),[48]);
 assert.match(xml(tied),/<octave-shift type="up" size="8"\/>/);
 assert.equal(xml(tied).match(/<octave-shift /g).length,4);
});
test('T07/A06 repeat entrances use their own written shifts and a cut line cannot be silently reattached',()=>{
 const c=make();
 c.measures[1].repeatStart=true;c.measures[2].repeatEnd=2;
 setOctave(c.bars.flat().slice(1,7),1);
 assert.deepEqual(midi(play(c)),[60,74,72,74,72,74,72,74,72,74,72,62]);
 assert.throws(()=>playbackCopy(c),/接続線/);
 setOctave(c.bars.flat().slice(1,7),1);
 setOctave(c.bars.flat().slice(2,6),-1);
 assert.equal(playbackCopy(c).xml.match(/<octave-shift /g).length,4);
});
test('A06 partial adoption and draft edits retain the entire line around a hand-corrected measure',()=>{
 const base=make(),candidate=readRecord(structuredClone(record(base)));
 setOctave(candidate.bars.flat().slice(1,5),1);
 base.bars[1][0].manual=true;
 const partial=confirmedOnly(base,candidate,{global:[],local:new Map()});
 assert.deepEqual(partial.adopted,[4]);
 const music={bars:candidate.bars,meters:candidate.meters,clefs:candidate.clefs,attributes:candidate.measures.map(()=>({}))};
 const draft={music,groups:[],missing:{},state:{changes:{},counts:{}}};
 adjust(draft,0,0,'step',2);
 assert.equal(readyScore(draft).bars[0][0].p,30);
 assert.throws(()=>adjust(draft,1,0,'silence'),/オクターブ/);
 assert.throws(()=>adjust(draft,2,0,'rest'),/オクターブ/);
});
