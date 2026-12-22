import test from 'node:test';
import assert from 'node:assert/strict';
import {itinerary,sections,signXML} from '../app/route.mjs';
const score=n=>Array.from({length:n},(_,i)=>({id:'m'+i}));
const ids=bars=>itinerary(bars).map(v=>v.index+1);
test('T05 total includes first pass, start at visit six, omit repeats',()=>{
 for(const count of [2,3,4,5,8,16]){
   const bars=score(8);bars[2].repeatStart=true;bars[3].repeatEnd=count;
   const visits=itinerary(bars);
   assert.equal(visits.length,6+2*count);
   assert.equal(sections(visits)[1].times,count);
   if(count===8)assert.deepEqual(visits.slice(12,19).map(v=>v.index+1),[3,4,3,4,3,4,5]);
   assert.equal(itinerary(bars,{skip:true}).length,8);
 }
});
test('T06 nested, common voltas, bounded expansion',()=>{
 const bars=score(4);bars[0].repeatStart=bars[1].repeatStart=true;
 bars[2].repeatEnd=bars[3].repeatEnd=2;
 assert.deepEqual(ids(bars),[1,2,3,2,3,4,1,2,3,2,3,4]);
 bars[2].repeatEnd=bars[3].repeatEnd=10000;assert.throws(()=>ids(bars),/上限/);
 const alt=[{repeatStart:true},{endingStart:'1,3',endingStop:'1,3',repeatEnd:4},{endingStart:'2,4',endingStop:'2,4'},{}];
 assert.deepEqual(ids(alt),[1,2,1,3,1,2,1,3,4]);
});
test('T07 DS al Coda, DC al Fine, missing or duplicate targets',()=>{
 const bars=score(8);
 for(const [i,k] of ['segno','tocoda','dalsegno','coda'].entries())bars[4+i].signs={[k]:'A'};
 assert.deepEqual(ids(bars),[1,2,3,4,5,6,7,5,6,8]);
 assert.deepEqual(sections(itinerary(bars)).map(v=>[v.index,v.end]),[[0,6],[4,5],[7,7]]);
 assert.throws(()=>ids(bars.slice(0,-1)),/Coda/);
 bars[1].signs={coda:'A'};assert.throws(()=>ids(bars),/重複/);
 assert.deepEqual(ids([{}, {signs:{fine:'yes'}},{signs:{dacapo:'yes'}}]),[1,2,3,1,2]);
 assert.throws(()=>signXML({segno:'" onload="'}));
});
test('T13 320 measures are grouped for the panel',()=>{
 assert.equal(sections(itinerary(score(320))).length,1);
});
import {confirmedOnly} from '../app/partial-review.mjs';
import {study} from '../app/score.mjs';
import {createScore,hydrate} from '../app/document.mjs';
test('T09 keep unknown repeat and handwritten bar, adopt five, preserve original',()=>{
 const c=createScore({title:'test',genre:'',concert:'',part:'test',bass:false,bars:study(false,false,8)});
 c.measures[2].repeatStart=true;c.measures[3].repeatEnd=8;
 for(const [i,key] of ['segno','tocoda','dalsegno','coda'].entries())c.measures[i+4].signs={[key]:'1'};
 c.measures[5].events[0].manual=true;
 const snapshot=structuredClone(c),candidate=hydrate(structuredClone(c));
 for(const m of candidate.measures)m.events[0].p++;
 const clear={global:[],local:new Map()};
 assert.deepEqual(confirmedOnly(c,candidate,clear,new Set([2])).adopted,[3,4]);
 assert.equal(confirmedOnly(c,candidate,clear,new Set([5])),null);
 assert.deepEqual(confirmedOnly(c,candidate,clear,new Set([7])).adopted,[8]);
 const coverage={global:[],local:new Map([[3,new Set(['times'])]])};
 const {adopted,held,next}=confirmedOnly(c,candidate,coverage);
 assert.deepEqual(adopted,[1,2,5,7,8]);assert.deepEqual(held,[2,3,5]);
 for(const i of held)assert.deepEqual(next.measures[i],snapshot.measures[i]);
 assert.deepEqual(structuredClone(c),snapshot);
 assert.equal(confirmedOnly(c,candidate,{...coverage,global:['page']}),null);
 candidate.measures[0].id='unmatched';assert.equal(confirmedOnly(c,candidate,coverage),null);
});
import {pattern,checkPattern} from '../app/simile.mjs';
import {tone,xml} from '../app/score.mjs';
test('T08 copy one, two and four measures with independent IDs, keep physical count and detect drift',()=>{
 for(const count of [1,2,4]){
  const bars=Array.from({length:count*2+1},(_,i)=>[tone(30+i,8,i>=count)]);
  const c=createScore({title:'test',part:'test',genre:'',concert:'',bass:false,bars});
  const m=c.measures;
  pattern(m,count,count);checkPattern(m);
  assert.equal(itinerary(m).length,count*2+1);
  assert.match(xml(c),/<measure-repeat type="stop">/);
  for(let i=0;i<count;i++){
    assert.equal(m[i].events[0].p,m[count+i].events[0].p);
    assert.notEqual(m[i].events[0].id,m[count+i].events[0].id);
  }
  m[0].events[0].p++;assert.throws(()=>checkPattern(m),/反復元/);
  pattern(m,count,count);checkPattern(m);assert.ok(!xml(c).includes('measure-repeat'));
 }
});
test('T07 explicit jump conditions do not stop at an unrelated Fine',()=>{
 const bars=[{signs:{segno:'A'}},{signs:{fine:'yes'}},{signs:{tocoda:'B'}},{signs:{dalsegno:'A'},jumpMode:'coda'},{signs:{coda:'B'}}];
 assert.deepEqual(ids(bars),[1,2,3,4,1,2,3,5]);
 bars[3].jumpMode='fine';assert.deepEqual(ids(bars),[1,2,3,4,1,2]);
 delete bars[1].signs;assert.throws(()=>ids(bars),/Fine/);
 bars[3].jumpMode='plain';assert.deepEqual(ids(bars),[1,2,3,4,1,2,3,4,5]);
});
test('T07 wait for both the inner and outer repeat before DC and reject competing exits',()=>{
 const bars=[{repeatStart:true},{repeatStart:true},{repeatEnd:2,signs:{dacapo:'yes'},jumpMode:'plain'},{repeatEnd:2},{}];
 assert.deepEqual(ids(bars),[1,2,3,2,3,4,1,2,3,2,3,1,2,3,4,5]);
 assert.throws(()=>ids([{signs:{fine:'yes',tocoda:'B'}},{signs:{coda:'B'}}]),/競合/);
 const many=[{repeatStart:true},{repeatEnd:10000}];
 assert.equal(itinerary(many).length,20000);
 assert.equal(sections(itinerary(many))[0].times,10000);
});
test('T09 implicit repeats are independent, changed navigation is indivisible',()=>{
 const c=createScore({title:'test',genre:'',concert:'',part:'test',bass:false,bars:study(false,false,6)});
 c.measures[1].repeatEnd=c.measures[3].repeatEnd=2;
 const clear={global:[],local:new Map()};
 assert.deepEqual(confirmedOnly(c,c,clear,new Set([3])).adopted,[3,4]);
 delete c.measures[1].repeatEnd;delete c.measures[3].repeatEnd;
 c.measures[1].signs={tocoda:'A'};c.measures[4].signs={coda:'A'};
 const next=hydrate(structuredClone(c));
 next.measures[1].signs={tocoda:'B'};next.measures[3].signs={dacapo:'yes'};
 next.measures[3].jumpMode='coda';next.measures[5].signs={coda:'B'};
 const part=confirmedOnly(c,next,clear,new Set([3]));
 assert.deepEqual(ids(part.next.measures),[1,2,3,4,1,2,6]);
 assert.equal(confirmedOnly(c,next,{global:[],local:new Map([[1,['?']]])},new Set([3])),null);
});
import {indexedRoute,playbackSlice} from '../app/route.mjs';
import {tempoMap} from '../app/tempo.mjs';
test('T05/T13 index 5.12 million visits and start at the final pass without expanding earlier bars',()=>{
 const bars=score(512);
 bars[0].repeatStart=true;bars[511].repeatEnd=10000;
 const plan=indexedRoute(bars);
 assert.equal(plan.length,5120000);
 assert.equal(plan.rows.length,1);
 assert.equal(plan.first('m402'),402);
 assert.equal(plan.at(5120000),undefined);
 const end=playbackSlice(plan,5119997);
 assert.deepEqual(end.visits.map(v=>[v.index,v.pass]),[[509,10000],[510,10000],[511,10000]]);
 assert.equal(end.clock.length,512);
 assert.throws(()=>playbackSlice(plan,0),/開始回/);
 assert.equal(playbackSlice(plan,0,['m0','m1']).visits.length,2);
});
test('T05/T11 indexed routes preserve all visits, offsets and conductor speed across successive repeats',()=>{
 const bars=score(8);
 for(const m of bars)m.events=[{d:2}];
 bars[0].events[0].tempo=60;bars[2].events[0].metric='qd';bars[4].events[0].curve='rit';
 bars[1].repeatStart=true;bars[3].repeatEnd=8;bars[5].repeatEnd=4;
 for(const skip of [false,true]){
   const plan=indexedRoute(bars,{skip}),full=itinerary(bars,{skip});
   assert.deepEqual(plan.rows,sections(full));
   for(const [i,v] of full.entries()){
     assert.deepEqual(plan.at(i),v);
     const s=playbackSlice(plan,i);
     assert.deepEqual(tempoMap(s.clock,s.start,s.visits.length,76).lengths,tempoMap(full,i,full.length-i,76).lengths);
   }
 }
});
test('T05/T06 keep rehearsal bounds on pass six, allow omitted endings and stop unexpected exits',()=>{
 const bars=score(8);
 bars[2].repeatStart=true;bars[3].repeatEnd=8;
 const plan=indexedRoute(bars);
 const selected=['m2','m3'];
 assert.deepEqual(playbackSlice(plan,12,selected).visits.map(v=>v.pass),[6,6,7,7,8,8]);
 assert.equal(playbackSlice(plan,17,selected).visits.length,1);
 assert.throws(()=>playbackSlice(plan,18,selected),/練習範囲/);
 assert.throws(()=>playbackSlice(plan,3,['m3','m4']),/範囲外/);
 const alt=score(4);
 alt[0].repeatStart=true;
 Object.assign(alt[1],{endingStart:'1',endingStop:'1',repeatEnd:2});
 Object.assign(alt[2],{endingStart:'2',endingStop:'2'});
 assert.deepEqual(playbackSlice(indexedRoute(alt,{skip:true}),0,alt.map(m=>m.id)).visits.map(v=>v.index),[0,2,3]);
});
import {beatPattern,patternNumber} from '../app/simile.mjs';
test('T08 count groups across systems and reject rests containing instructions before any copy',()=>{
 const bars=Array.from({length:8},(_,i)=>({meter:'4/4',events:[tone(30+i,8,i>=2)]}));
 bars[3].events[0].pedal=true;
 const before=structuredClone(bars);
 assert.throws(()=>pattern(bars,2,2),/反復先/);assert.deepEqual(bars,before);
 delete bars[3].events[0].pedal;
 bars[4].breakBefore='page';
 for(const start of [2,4,6])pattern(bars,start,2);
 checkPattern(bars);
 assert.deepEqual(bars.map((m,i)=>patternNumber(bars,i)),[undefined,undefined,2,undefined,3,undefined,4,undefined]);
 const m={meter:'4/4',events:[tone(30),{...tone(32,2,true),harmony:'Dm7'},tone(29),tone(31)]};
 assert.throws(()=>beatPattern(m,1,1),/未編集/);
 assert.equal(m.events[1].harmony,'Dm7');
});
