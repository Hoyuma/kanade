import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,finishEdit,record,readRecord} from '../app/document.mjs';
import {tone} from '../app/score.mjs';
import {planInstrument} from '../app/instrument-range.mjs';
const sample=()=>createScore({title:'Control',genre:'',part:'Voice',concert:'',bass:false,
 bars:[[tone(28,8)],[tone(29,8)],[tone(30,8)]]});

test('I05 transposition retains manual pitches and resets at the next measure',()=>{
 const c=sample();
 c.bars[1][0].manual=true;
 const before=structuredClone(c);
 const plan=planInstrument(c,2,2,1);
 assert.match(plan.summary,/手修正/);
 assert.deepEqual(c.measures,before.measures);
 plan.apply(c);finishEdit(c,before);
 const raw=record(c),saved=readRecord(raw);
 assert.equal(saved.measures[1].chromatic,-2);
 assert.equal(saved.measures[1].diatonic,-1);
 assert.ok(saved.measures[1].routeEdited);
 assert.ok(saved.bars[1][0].manual);
 assert.equal(saved.bars[1][0].p,29);
 assert.match(raw.musicxml,/<chromatic>-2<\/chromatic>.*<chromatic>0<\/chromatic>/s);
 assert.throws(()=>planInstrument(c,1,3,2),/途中/);
});
test('I05 old selections, invalid intervals and severed ties cannot change the document',()=>{
 const c=sample(),plan=planInstrument(c,1,3,1);
 assert.throws(()=>plan.apply(sample()),/変わりました/);
 c.bars[0][0].p++;
 assert.throws(()=>plan.apply(c),/変わりました/);
 for(const values of [[1,0,1],[0,1,1],[1,4,1],[1,2,-1],[1,2,1.2],[1,2,0]])
   assert.throws(()=>planInstrument(c,...values));
 c.bars[0][0].tie=true;
 assert.throws(()=>planInstrument(c,2,3,1),/タイ/);
 assert.throws(()=>planInstrument(c,1,1,1),/タイ/);
 assert.doesNotThrow(()=>planInstrument(c,1,2,1));
 c.measures[1].tuning=[64,59,55];
 assert.throws(()=>planInstrument(c,1,2,1),/TAB/);
 assert.ok(c.measures.every(m=>!m.chromatic));
});

test('I05 checks harmonic partials and octave effects before applying an instrument',()=>{
 for(const mark of [{partial:4,overtone:'natural',tech:'harmonic'},{effect:'harmonics',octave:1}]){
   const c=sample();
   Object.assign(c.bars[0][0],{p:49},mark);
   assert.doesNotThrow(()=>record(c));
   assert.throws(()=>planInstrument(c,1,3,8),/発音域/);
   assert.ok(c.measures.every(m=>!m.chromatic));
 }
});

test('I05 percussion clefs remain protected even when all events are rests',()=>{
 for(const r of [false,true]){
   const c=sample();
   c.measures[0].staffKind='percussion';
   c.bars[0][0].r=r;
   assert.throws(()=>planInstrument(c,1,2,1),/打楽器/);
 }
});
