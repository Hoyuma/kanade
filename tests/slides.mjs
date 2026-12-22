import test from 'node:test';
import assert from 'node:assert/strict';
import {tone,check,xml,changeLength} from '../app/score.mjs';
import {createScore,record,readRecord,finishEdit,newMeasure} from '../app/document.mjs';
import {copyRange,pasteRange} from '../app/bar-ops.mjs';
import {pattern,repeatFigure} from '../app/simile.mjs';
import {system,layout} from '../app/system.mjs';
import {ensemblePlan} from '../app/ensemble-play.mjs';
import {confirmedOnly} from '../app/partial-review.mjs';
import {addTriplet} from '../app/model.mjs';
import {setTrill} from '../app/trills.mjs';
import {adjust,readyScore} from '../app/recognition-draft.mjs';

const fixture=(size=4)=>createScore({part:'Trombone',title:'I03/I04',genre:'',concert:'',bass:false,
 bars:Array.from({length:size},(_,j)=>[tone(28+j%7,8)])});
function parts(c){
 for(const [j,m] of c.measures.entries())m.layers=Object.fromEntries([2,3,4].map(v=>
   [v,newMeasure([tone(20+v*4-j,8)],j+1,'4/4',false).events]));
 return c;
}
const starts=[{glide:true},{delivery:'slide'}];
function connect(c,at){
 const m=c.measures[at];
 for(const [v,row] of Object.entries({1:m.events,...m.layers}))Object.assign(row.at(-1),starts[(+v-1)%2]);
}
const play=(c,end=c.measures.length-1,first=0,options)=>ensemblePlan({sheets:[{name:c.part,measures:c.measures}],
 sizes:c.measures.map(()=>8)},first,end,undefined,60,options);
const ramps=plan=>plan.sounds.filter(t=>t[5].glideTo).map(t=>[t[0],Math.round(t[1]),Math.round(t[5].glideTo)]);

test('I03/I04 a boundary is numbered by voice, editable and reversible without modifying the arrival',()=>{
 const c=parts(fixture()),before=structuredClone(record(c));
 connect(c,0);connect(c,1);
 finishEdit(c,before);
 const snapshot=structuredClone(record(c)),saved=readRecord(snapshot);
 assert.equal(snapshot.schemaVersion,3);
 assert.deepEqual(saved.measures[2],before.measures[2]);
 assert.equal(record(saved).musicxml,snapshot.musicxml);
 for(const v of [1,2,3,4]){
   const n=v===1?saved.bars[0][0]:saved.measures[0].layers[v][0];
   assert.equal(n.manual,true);
   for(const edge of ['start','stop'])assert.equal(snapshot.musicxml.split('<'+(v%2?'glissando':'slide')+' type="'+edge+'" number="'+(4+v)+'"').length,3);
 }
 for(const m of c.measures.slice(0,2)){
   delete m.events[0].glide;
   for(const row of Object.values(m.layers)){delete row[0].delivery;delete row[0].glide}
 }
 finishEdit(c,snapshot);
 assert.equal(record(c).musicxml,before.musicxml);
 assert.equal(readRecord(before).bars[0][0].glide,undefined);
 assert.equal(readRecord(snapshot).bars[0][0].glide,true);
 const old=fixture(1);
 old.measures[0].events=[{...tone(28),glide:true},{...tone(29),delivery:'slide'},tone(30,4)];
 assert.match(xml(old),/<glissando type="start" number="1" line-type="solid"\/>/);
 assert.match(xml(old),/<slide type="start" line-type="solid"\/>/);
});
test('I03/I04 reject nonadjacent, ambiguous, muted and retargeted endpoints',()=>{
 for(const first of starts){
   const row=[{...tone(28,8),...first}];
   assert.equal(check([row]),false);
   for(const alter of [{p:28},{r:true},{chord:[{p:35,a:0}]},{cue:true},{tremolo:2},{grace:1},{ornament:'trill'}])
     assert.equal(check([row,[{...tone(30,8),...alter}]]),false,JSON.stringify(alter));
   assert.equal(check([[{...tone(28,8),tie:true}],row,[tone(29,8)]]),false);
   const c=fixture();
   Object.assign(c.bars[0][0],first);
   const before=structuredClone(c);
   assert.throws(()=>copyRange(c,0,1),/滑奏/);
   assert.throws(()=>copyRange(c,1,2),/滑奏/);
   assert.throws(()=>pasteRange(c,1,copyRange(c,2,3)),/滑奏/);
   assert.throws(()=>pattern(c.measures,1,1),/接続/);
   assert.throws(()=>repeatFigure(c.measures,0,0,c.bars[0]),/滑奏/);
   assert.throws(()=>changeLength(c.bars,0,0,4,'4/4'),/解除/);
   pasteRange(c,2,copyRange(c,0,2));finishEdit(c,before);
   assert.equal(ramps(play(c)).length,2);
   c.measures[1].events=newMeasure([tone(29,8)],2,'4/4',false).events;
   assert.throws(()=>finishEdit(c,before),/滑奏|グリッサンド/);
 }
 const c=parts(fixture());
 connect(c,0);
 delete c.measures[1].layers[4];
 assert.throws(()=>record(c));
 assert.ok(!check([[{...tone(28,8),delivery:'slide',string:1}],[{...tone(29,8),string:2}]]));
});
test('I03/I04 preserve an intra-bar target during subdivision and bar length changes',()=>{
 for(const kind of starts){
   const c=fixture(2);
   c.measures[0].events=newMeasure([{...tone(28,4),...kind},tone(29,4)],1,'4/4',false).events;
   const snapshot=structuredClone(record(c));
   assert.throws(()=>addTriplet(c.bars[0],0),/解除/);
   c.bars[0].pop();c.bars[0][0].d=8;
   assert.throws(()=>finishEdit(c,snapshot),/解除/);
 }
});
test('I03/I04/E04 partial recognition cannot attach either half of a line to an excluded measure',()=>{
 for(const kind of [...starts,'trill'])for(const changed of [true,false])for(const excluded of [0,1]){
   const c=fixture(3),candidate=readRecord(structuredClone(record(c)));
   const score=changed?candidate:c;
   if(kind==='trill')setTrill(score.bars.slice(0,2).flat());
   else Object.assign(score.bars[0][0],kind);
   candidate.bars[2][0].p=34;
   c.bars[excluded][0].manual=true;
   const actual=confirmedOnly(c,candidate,{global:[],local:new Map()});
   assert.deepEqual(actual.adopted,[3]);
   assert.deepEqual(actual.next.bars.slice(0,2),c.bars.slice(0,2));
 }
});
test('I03/I04 recognition allows adjacent edits but not erasing or silently redirecting a line',()=>{
 for(const kind of starts){
   const music={bars:[[tone(28,4),{...tone(29,4),...kind}],[tone(31,8)]],meters:['4/4','4/4'],attributes:[{},{}]};
   const draft={music,groups:[],missing:{},state:{changes:{},counts:{}}};
   adjust(draft,0,0,'step',1);
   assert.equal(readyScore(draft).bars[0][0].p,29);
   assert.equal(music.bars[0][0].p,28);
   for(const [i,j] of [[0,1],[1,0]])for(const op of ['stack','rest','silence'])
     assert.throws(()=>adjust(draft,i,j,op,1),/滑奏線/);
   assert.throws(()=>adjust(draft,1,0,'step',-2));
   assert.equal(readyScore(draft).bars[1][0].p,31);
 }
});
test('I03/I04 print and page wraps preserve the entering and leaving segment in every voice',()=>{
 const c=parts(fixture(2));
 connect(c,0);
 for(const [ids,edge] of [[[0,1],'both'],[[0],'start'],[[1],'stop']]){
   for(const print of [true,false]){
     const g=layout(c,ids,ids.length);g.print=print;
     const svg=system(c,g,-1,-1,print);
     assert.ok(!svg.includes('NaN'));
     assert.equal(svg.split('data-slide=').length,5);
     for(const v of [1,2,3,4])assert.ok(svg.includes('data-slide="'+v+'" data-kind="'+(v%2?'glissando':'slide')+'" data-edge="'+edge+'"'));
   }
 }
});
test('I04 match the actually played string and render a diagonal above the TAB line',()=>{
 const c=fixture(2);
 for(const [i,m] of c.measures.entries()){
   m.tuning=[60,55,50,45];
   Object.assign(m.events[0],{string:1,fret:i*2});
 }
 c.bars[0][0].delivery='slide';
 for(const mode of ['both','TAB']){
   if(mode==='TAB')for(const m of c.measures)m.staffKind=mode;
   record(c);
   const g=layout(c,[0,1],2),svg=system(c,g,-1,-1,true);
   const lines=[...svg.matchAll(/data-slide="1"[^>]*><path d="M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)"/g)];
   assert.equal(lines.length,mode==='TAB'?1:2);
   const line=lines.at(-1);
   assert.equal((+line[2]+ +line[4])/2,mode==='TAB'?g.line-30:g.tabTop);
   assert.ok(+line[2]>+line[4]);
 }
 c.measures[1].tuning[0]=59;c.bars[1][0].fret=3;
 assert.throws(()=>record(c));
});
test('T07/T11 only slide into the physical successor, including final pass, slices and pitched octave shift',()=>{
 const c=parts(fixture(3));
 c.measures[0].repeatStart=true;c.measures[1].repeatEnd=3;
 connect(c,1);
 c.measures[2].chromatic=-2;
 c.bars[2][0].octave=1;
 record(c);
 const plan=play(c);
 assert.deepEqual(plan.order.map(e=>e.index),[0,1,0,1,0,1,2]);
 const expected=plan.sounds.slice(-8,-4).map((s,i)=>[20,Math.round(s[1]),Math.round(plan.sounds.at(-4+i)[1])]);
 assert.equal(expected[0][2],587);
 assert.deepEqual(ramps(plan),expected);
 assert.deepEqual(ramps(play(c,1)),[]);
 assert.deepEqual(ramps(play(c,2,0,{occurrence:3})),expected.map(([,a,b])=>[4,a,b]));
 assert.deepEqual(ramps(play(c,2,2)),[]);
});
test('T06/T11 at visit 128 a window boundary is not a range cut',()=>{
 const c=fixture(129);
 connect(c,127);
 const head=play(c),tail=head.more();
 assert.equal(head.order.length,128);
 assert.deepEqual(ramps(head),[[508,294,330]]);
 assert.equal(Math.round(tail.sounds[0][1]),330);
 assert.deepEqual(ramps(play(c,127)),[]);
 c.measures[0].repeatStart=true;c.measures[127].repeatEnd=2;
 const skip=play(c);
 assert.deepEqual(ramps(skip),[]);
 assert.deepEqual(ramps(skip.more()),[[508,294,330]]);
});
