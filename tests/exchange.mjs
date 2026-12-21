import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {study,xml,resize} from '../app/score.mjs';
import {ticks,keyAlter,expandRepeats,changeMeter,metronomeStep} from '../app/model.mjs';
import {createScore,record,readRecord,validate,annotation,finishEdit} from '../app/document.mjs';
import {insertEmpty,removeMeasure,splitMeasure,joinMeasures,copyRange,pasteRange} from '../app/bar-ops.mjs';
import {add,fraction,compareReturn} from '../app/exchange.mjs';
import {muse} from '../tools/muse.mjs';

const make=()=>createScore({title:'Synthetic',concert:'A',part:'Violin',genre:'sample',bars:study(false,false,2),bass:false});
const strip=c=>({bars:structuredClone(c.bars).map(bar=>bar.map(({id,...n})=>n)),numbers:c.measures.map(m=>m.number),meters:c.meters,clefs:c.clefs,measureIds:[]});
test('exact rational onset including compound tuplets and integral ticks',()=>{
 assert.deepEqual(add(fraction(2,6),fraction(7,14)),[5,6]);
 assert.deepEqual(add(fraction(1,3),fraction(-1,3)),[0,1]);
 assert.throws(()=>fraction(1,0));
 assert.equal(ticks({d:.5,tri:1}),2);
 assert.equal(keyAlter(2,31),1);
 assert.equal(keyAlter(-1,34),-1);
});
test('key, transposition and pickup survive storage and MusicXML',()=>{
 const c=make(),m=c.measures[0];
 m.events=m.events.slice(0,1);Object.assign(m,{pickup:12,fifths:2,chromatic:-2});
 const s=record(c);
 assert.match(s.musicxml,/implicit="yes"/);
 assert.match(s.musicxml,/<fifths>2/);
 assert.match(s.musicxml,/<chromatic>-2/);
 assert.match(s.musicxml,/<chromatic>0/);
 assert.deepEqual(readRecord(s).measures,c.measures);
 m.pickup=13;assert.throws(()=>validate(c));m.pickup=12;
 m.chromatic='bad';assert.throws(()=>xml(c));
});
test('small values, repeat boundaries and rehearsal marks survive exact MusicXML export',()=>{
 const c=make();
 changeMeter(c,0,'12/8');
 resize(c.bars[0],0,.125);
 Object.assign(c.bars[0][0],{a:-2,courtesy:true,tremolo:2});
 Object.assign(c.measures[0],{repeatStart:true,rehearsal:'B & C'});
 c.measures[1].repeatEnd=3;
 const text=xml(c);
 for(const tag of ['<beats>12','<beat-type>8','<divisions>48','<duration>3','<type>64th','flat-flat','tremolo','B &amp; C','direction="forward"','times="3"'])assert.ok(text.includes(tag));
 assert.equal(metronomeStep('12/8'),1.5);
 assert.deepEqual(expandRepeats(c.measures),[...c.measures,...c.measures,...c.measures]);
 c.measures[1].repeatStart=true;assert.throws(()=>expandRepeats(c.measures));
});
test('insert, delete, split and join keep IDs and do not guess how to move marks',()=>{
 const c=make(),ids=c.bars.flat().map(n=>n.id);
 insertEmpty(c,0);removeMeasure(c,0);
 splitMeasure(c,0,1);validate(c);
 assert.equal(c.measures[0].pickup,12);
 joinMeasures(c,0);validate(c);
 assert.deepEqual(c.bars.flat().map(n=>n.id),ids);
 c.notes=annotation(c,{at:1,j:0,bpm:88,text:'弓'});
 assert.throws(()=>splitMeasure(c,1,1));
 assert.throws(()=>removeMeasure(c,1));
 const clip=copyRange(c,1,2);
 assert.throws(()=>pasteRange(c,1,clip));
 assert.throws(()=>pasteRange(make(),0,clip));
 const before=structuredClone(c);
 pasteRange(c,0,clip);finishEdit(c,before);
 assert.notEqual(c.measures[0].events[0].id,c.measures[1].events[0].id);
});
test('changed pitch at identical onset keeps note ID, memo and region; edited notes are protected',()=>{
 const c=make(),p=strip(c);
 const m=c.measures[1],n=m.events[0];
 c.notes.push(...annotation(c,{at:1,j:0,bpm:88,text:'弓'}));
 p.bars[1][0].p++;
 const result=compareReturn(c,p);
 assert.deepEqual(result.blocked,[]);
 assert.equal(result.differences.length,1);
 assert.equal(result.next[1].events[0].id,c.notes[0].noteId);
 assert.equal(result.next[1].regions,m.regions);
 assert.notEqual(result.next[1].events[0].p,n.p);
 n.manual=true;assert.ok(compareReturn(c,p).blocked.length);
});
test('repeated measure numbers, shifted onsets and unrelated IDs block return',()=>{
 const c=make(),p=strip(c);
 p.numbers[1]=p.numbers[0];assert.ok(compareReturn(c,p).blocked.length);
 p.numbers[1]='2';p.bars[0][0].d=1;p.bars[0][1].d=3;assert.ok(compareReturn(c,p).blocked.length);
 p.measureIds=['other'];assert.match(compareReturn(c,p).blocked[0],/ID/);
});
test('MusicXML PC editions are immutable and paths and entity declarations are rejected',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'kanade-editions-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 const c=make(),data={mode:'save',xml:xml(c),song:c.id};
 const item=await muse(dir,data),next=await muse(dir,data);
 assert.notEqual(next.edition,item.edition);
 assert.equal(item.hash,next.hash);
 assert.equal((await muse(dir,{song:c.id,mode:'status'})).length,2);
 for(const extra of [{song:'../name'},{mode:'read',edition:'../'},{xml:'<!ENTITY>'+data.xml}]){
   await assert.rejects(muse(dir,{...data,...extra}));
 }
});
