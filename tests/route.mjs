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
import {createScore,hydrate,finishEdit,readRecord,record} from '../app/document.mjs';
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
 const chunk=playbackSlice(plan,0);
 assert.equal(chunk.next,128);
 assert.equal(chunk.end,5120000);
 assert.equal(playbackSlice(plan,chunk.next).visits[0].index,128);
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

import {visitRow} from '../app/route-ui.mjs';
function compareIndex(bars,options={}){
 const plan=indexedRoute(bars,options),expected=itinerary(bars,options);
 assert.equal(plan.length,expected.length);
 for(const [i,v] of expected.entries()){
   assert.deepEqual(plan.at(i),v);
   const row=plan.rows.at(visitRow(plan.rows,i));
   assert.equal(row.index+(i-row.offset)%(row.end-row.index+1),v.index);
   assert.equal(plan.first(v.measure.id),expected.findIndex(e=>e.measure.id===v.measure.id));
   if(i>0&&v.measure.events){
     const slice=playbackSlice(plan,i);
     assert.deepEqual(tempoMap(slice.clock,slice.start,slice.visits.length,80).lengths,tempoMap(expected,i,slice.visits.length,80).lengths);
   }
 }
 assert.equal(plan.at(-1),undefined);assert.equal(plan.at(plan.length),undefined);
}
test('T06/T07 compound index follows nested rounds, common endings and independent jumps across pages',()=>{
 for(const afterJump of [false,true]){
   const a=score(8);
   for(const m of a)m.events=[{d:2}];
   a[0].events[0].tempo=102;a[2].events[0].metric='qd';
   a[0].repeatStart=a[1].repeatStart=true;
   a[2].repeatEnd=3;a[3].repeatEnd=4;a[2].breakBefore='page';
   compareIndex(a);
   a[2].signs={dacapo:'yes'};a[2].jumpMode='plain';
   compareIndex(a,{afterJump});
   const b=score(4);
   b[0].repeatStart=true;
   Object.assign(b[1],{endingStart:'1,3',endingStop:'1,3',repeatEnd:4});
   Object.assign(b[2],{endingStart:'2,4',endingStop:'2,4'});
   compareIndex(b);
   const c=score(10);
   for(const [i,k] of ['segno','tocoda','dalsegno','coda'].entries()){
     c[i].signs={[k]:'A'};c[5+i].signs={[k]:'B'};
   }
   c[2].jumpMode=c[7].jumpMode='coda';c[2].breakBefore=c[7].breakBefore='page';
   assert.deepEqual(ids(c),[1,2,3,1,2,4,5,6,7,8,6,7,9,10]);
   compareIndex(c,{afterJump});
 }
});
test('T05/T06 access the last inner passes and following jump without allocating hundreds of millions of visits',()=>{
 const a=score(6);
 a[0].repeatStart=a[1].repeatStart=true;
 a[2].repeatEnd=a[3].repeatEnd=10000;
 a[4].signs={dacapo:'yes'};a[4].jumpMode='plain';
 const p=indexedRoute(a);
 assert.equal(p.length,200020007);
 assert.equal(p.first('m4'),200020000);
 assert.equal(p.rows.slice(29997,30000).length,3);
 assert.deepEqual(playbackSlice(p,200019995).visits.map(v=>v.index),[1,2,1,2,3,4,0,1,2,3,4,5]);
 assert.equal(p.at(200019997).outerFinal,true);
 assert.equal(p.at(19997).outerFinal,false);
 assert.equal(p.at(200019995).pass,9999);
 assert.equal(p.at(200019997).pass,10000);
 assert.ok(p.prefix(200019997).length<24);
});

test('T06 repeated common endings keep lookup and tempo history bounded',()=>{
 const m=score(9),rounds=Array.from({length:256},(_,i)=>i+1).join(',');
 for(let i=0;i<4;i++){
   m[i].repeatStart=true;
   Object.assign(m[i+4],{repeatEnd:256,endingStart:rounds,endingStop:rounds});
 }
 const p=indexedRoute(m);
 assert.equal(p.first('m8'),8623620608);
 assert.equal(p.occurrence(3,256**4),p.length-6);
 assert.equal(p.occurrence(3,256**4+1),-1);
 assert.ok(p.prefix(p.length-1).length<3000);
 assert.equal(p.at(p.length-1).index,8);
});
test('T07 pass through first To Coda and retain the pass selector with a Segno inside a repeat',()=>{
 const a=score(8);
 a[0].repeatStart=true;a[5].repeatEnd=8;a[3].signs={segno:'A'};a[6].signs={dalsegno:'A'};
 const p=indexedRoute(a);
 assert.equal(p.rows.length,3);assert.equal(p.rows.at(0).times,8);
 a[5].repeatEnd=10000;
 const long=indexedRoute(a);
 assert.equal(long.occurrence(3,9999),9998*6+3);
 assert.equal(long.occurrence(3,10001),60001);
 assert.equal(long.occurrence(3,10002),-1);
 const b=score(8);
 for(const [i,key] of ['segno','tocoda','dalsegno','coda'].entries())b[4+i].signs={[key]:'B'};
 assert.deepEqual(indexedRoute(b).rows.map(r=>[r.index,r.end]),[[0,6],[4,5],[7,7]]);
});
import {sustainPlan,scheduleNote} from '../app/performance.mjs';
import {laneAction,clearVoice} from '../app/voices.mjs';
import {checkLayer} from '../app/model.mjs';
test('T04/T11 independent member and voice sustains across adjacent bars, reattack after jump or mid-start',()=>{
 const c=createScore({title:'T04',part:'test',genre:'',concert:'',bass:false,bars:[[tone(32,8)],[tone(32,8)]]});
 const u={lane:2,laneIndex:0};
 for(const [i,m] of c.measures.entries()){
   m.layers={2:[{...tone(30,8),id:'t'+i,chord:[{p:35,a:0,id:'c'+i}]}]};
   if(!i){m.events[0].dyn='p';m.layers[2][0].dyn='ff'}
 }
 const command=(at,op,v)=>laneAction({c,u,at,op,v,edit:f=>f(),render:()=>{}});
 command(0,'memberTie',1);
 command(1,'slur');command(0,'slur');
 assert.ok(checkLayer(c.measures,2));
 assert.equal(c.measures[1].layers[2][0].slur,'stop');
 const visits=itinerary(c.measures),clock=tempoMap(visits,0,2,60);
 const plan=sustainPlan(visits,clock);
 assert.deepEqual(plan.map(b=>b[2][0]),[[4,8],[4,0]]);
 const sounds=[];
 for(const i of [0,1])scheduleNote((...args)=>sounds.push(args),c.measures[i].layers[2],0,i*4,4,1,.2,{},0,undefined,plan[i][2][0]);
 assert.deepEqual(sounds.map(s=>[s[0],s[2]]),[[0,3.92],[0,7.84],[4,3.92]]);
 const resumed=tempoMap(visits,1,1,60);
 assert.deepEqual(resumed.dynamics[0],[.09,.24]);
 assert.deepEqual(sustainPlan(visits.slice(1),resumed)[0][2][0],[4,4]);
 assert.deepEqual(sustainPlan([visits[0],visits[0]],clock)[0][2][0],[4,4]);
 const bar=c.measures[0].layers[2][0];
 const snap=structuredClone(c.measures);
 c.measures[1].layers[2][0].chord[0].p++;
 assert.equal(checkLayer(c.measures,2),false);
 assert.throws(()=>xml(c),/声部/);
 c.measures[1].layers[2][0].chord[0].p--;
 assert.deepEqual(c.measures,snap);
 clearVoice(c,1,2);
 assert.ok(!bar.chord[0].tie&&!bar.slur);
 assert.ok(checkLayer(c.measures,2));
});

test('T05/T06 streaming respects compound range exits and carries sound across a buffer edge',()=>{
 const bars=score(135);
 for(const m of bars)m.events=[{p:30,d:2,a:0}];
 bars[0].repeatStart=bars[1].repeatStart=true;
 bars[131].repeatEnd=bars[132].repeatEnd=10000;
 bars[127].events[0].chord=[{p:35,a:0,tie:true}];
 bars[128].events[0].chord=[{p:35,a:0}];
 const route=indexedRoute(bars),ids=bars.slice(0,133).map(m=>m.id);
 const first=playbackSlice(route,0,ids);
 assert.equal(first.next,129);
 assert.equal(first.end,route.length-2);
 const second=playbackSlice(route,first.next,ids);
 assert.equal(second.visits[0].index,129);
 assert.equal(second.visits[3].index,1);
 assert.equal(second.end,first.end);
 assert.equal(playbackSlice(route,first.end-2,ids).visits.length,2);
 assert.equal(playbackSlice(route,0,null,()=>4096).visits.length,2);
 assert.throws(()=>playbackSlice(route,0,null,()=>200001),/連続/);
});
test('T05 bounded buffers give the same clock as a single pass across 33000 visits',()=>{
 const bars=score(5);
 for(const m of bars)m.events=[{p:30,d:2,a:0}];
 bars[0].events[0].tempo=120;bars[1].events[0].metric='qd';
 bars[2].events[0].curve='rit';bars[3].events[0].dyn='f';
 bars[1].repeatStart=true;bars[4].repeatEnd=8250;
 const route=indexedRoute(bars),one=itinerary(bars,{limit:40000});
 const clock=tempoMap(one,0,one.length,60);
 let n=0;
 while(n<route.length){
   const part=playbackSlice(route,n);
   const now=tempoMap(part.clock,part.start,part.visits.length,60);
   assert.deepEqual(now.lengths,clock.lengths.slice(n,part.next));
   assert.deepEqual(now.dynamics,clock.dynamics.slice(n,part.next));
   n=part.next;
 }
 assert.equal(n,33001);
});

import {repeatFigure} from '../app/simile.mjs';
import {similePlan} from '../app/performance.mjs';
test('T08 repeat a selected figure across a page, keep physical bars, protect edits and unmark without data loss',()=>{
 const source=[tone(30,1),tone(32,2),tone(33,1)];
 source[0].chord=[{p:35,a:0}];
 const c=createScore({title:'T08',part:'test',genre:'',concert:'',bass:false,
   bars:[[tone(28,4),...source],[tone(30,4,true),tone(31,4)]]});
 const [a,b]=c.measures;
 b.breakBefore='page';
 const selected=a.events.slice(1);
 const snapshot=structuredClone(b);
 assert.throws(()=>repeatFigure(c.measures,0,3,selected,()=>false),/未編集/);
 assert.deepEqual(b,snapshot);
 b.events[0].manual=true;
 assert.throws(()=>repeatFigure(c.measures,0,3,selected),/未編集/);
 assert.deepEqual(repeatFigure(c.measures,0,3,selected,(i,rests)=>i===1&&rests.length===1),[1,0]);
 assert.deepEqual(b.events.map(e=>e.p),[30,32,33,31]);
 assert.equal(b.events[0].motif,3);
 assert.notEqual(b.events[0].chord[0].id,selected[0].chord[0].id);
 assert.equal(b.breakBefore,'page');
 const ids=b.events.map(e=>e.id);
 assert.equal(itinerary(c.measures).length,2);
 selected[1].p++;
 assert.throws(()=>checkPattern(c.measures),/音型/);
 selected[1].p--;
 assert.ok(xml(c).includes('𝄎 音型反復 3'));
 repeatFigure(c.measures,1,0,[]);
 assert.deepEqual(b.events.map(e=>e.id),ids);
 assert.ok(!b.events[0].motif);
});
test('T08 simile continues articulation across a page without repeating notes or leaking to other voices',()=>{
 const measures=[{events:[{...tone(29,2),art:'staccato',extraArts:['accent']}]},
   {breakBefore:'page',events:[{...tone(35,1),words:'simile'},{...tone(32,4),words:'Allegro'},{...tone(30,1),art:'tenuto'},tone(28,2)],
     layers:{2:[tone(26,8)]}}];
 const before=structuredClone(measures),plan=similePlan(measures);
 const bar=measures[1].events;
 assert.equal(plan.size,2);
 assert.equal(plan.get(bar[1]).p,32);assert.equal(plan.get(bar[1]).d,4);
 const sounds=[];
 scheduleNote((...args)=>sounds.push(args),bar,1,0,2,1,.2,{},0,plan.get(bar[1]));
 assert.equal(sounds[0][2],.8);assert.equal(sounds[0][3],.27);
 assert.deepEqual(before,measures);
 const pluck=[{...tone(29,2),words:'pizz.'},{...tone(30,1),words:'simile'},tone(31,4),{...tone(32,1),words:'arco'}];
 const playing=similePlan([{events:pluck}]);
 assert.equal(playing.size,3);
 assert.ok(playing.get(pluck[2]).pizz&&!playing.has(pluck[3]));
});

test('T08 all voices repeat atomically, keep chord IDs separate and protect existing target voices',()=>{
 for(const count of [1,2,4]){
   const bars=Array.from({length:count*2},(_,i)=>[tone(30+i,8,i>=count)]);
   const ms=createScore({title:'repeat',part:'test',genre:'',concert:'',bass:false,bars}).measures;
   for(let i=0;i<count;i++)ms[i].layers=Object.fromEntries([2,3,4].map(v=>[v,[
     {...tone(20+i+v,8),id:'n-'+i+v,chord:[{p:25+i+v,a:1,id:'n-c'+i+v}]}
   ]]));
   const dest=ms.at(-1);
   dest.voicesEdited=true;
   const before=structuredClone(ms);
   assert.throws(()=>pattern(ms,count,count),/反復先/);
   assert.deepEqual(ms,before);
   delete dest.voicesEdited;
   assert.throws(()=>pattern(ms,count,count,[{noteId:dest.events[0].id}]),/反復先/);
   dest.layers={2:[tone(33,8)]};
   assert.throws(()=>pattern(ms,count,count),/反復先/);
   delete dest.layers;
   pattern(ms,count,count);
   checkPattern(ms);
   for(let i=0;i<count;i++)for(const v of [2,3,4]){
     const a=ms[i].layers[v][0],b=ms[i+count].layers[v][0];
     assert.notEqual(a.id,b.id);
     assert.notEqual(a.chord[0].id,b.chord[0].id);
     assert.equal(a.chord[0].p,b.chord[0].p);
   }
   dest.layers[4][0].chord[0].a=0;
   assert.throws(()=>checkPattern(ms),/反復元/);
   assert.equal(ms[count-1].layers[4][0].chord[0].a,1);
   pattern(ms,count,count);
   checkPattern(ms);
   assert.equal(dest.layers[4][0].chord[0].a,0);
 }
 for(const v of [1,2,3,4]){
   const c=createScore({title:'old',part:'test',genre:'',concert:'',bass:false,bars:[0,1,2].map(i=>[tone(32,8,i===2)])});
   const ms=c.measures;
   if(v>1)for(const i of [0,1])ms[i].layers={[v]:[{...tone(20,8),id:'n-other'+i}]};
   pattern(ms,2,1);checkPattern(ms);
   const before=structuredClone(c);
   (v===1?ms[0].events:ms[0].layers[v])[0].tie=true;
   assert.throws(()=>finishEdit(c,before),/反復元/);
   const old=readRecord(structuredClone(record(c)));
   assert.equal(old.measures[2].pattern,1);
   finishEdit(old,structuredClone(old));
 }
 const m={meter:'4/4',events:[tone(32),{...tone(32,2,true),id:'n-mark'},tone(34),tone(35)]};
 assert.throws(()=>beatPattern(m,1,1,[{noteId:'n-mark'}]),/反復先/);
 assert.ok(m.events[1].r);
});

import {splitGroup} from '../app/rhythm.mjs';
test('T08 refuse a new incoming tie on the first beat or a complete tuplet figure across a barline',()=>{
 const sliding={meter:'4/4',events:[{...tone(31),glide:true},{...tone(31),glide:true},tone(35,4)]};
 assert.throws(()=>beatPattern(sliding,1,1),/接続/);
 const local=createScore({title:'slide',part:'test',genre:'',concert:'',bass:false,bars:[[tone(30),tone(31),tone(33,2,true),tone(35)]]});
 repeatFigure(local.measures,0,1,local.bars[0].slice(1,2));
 const old=structuredClone(local);
 local.bars[0][0].glide=true;
 assert.throws(()=>finishEdit(local,old),/反復元/);
 for(const beat of [false,true]){
   const bar=[tone(31,4),tone(30,4,true)];
   if(!beat)splitGroup(bar,0,5,4);
   const c=createScore({title:'before',part:'test',genre:'',concert:'',bass:false,bars:[[tone(31,8)],bar]});
   const prev=c.bars[0][0];
   const repeat=()=>beat?beatPattern(c.measures[1],1,2,[],prev):repeatFigure(c.measures,1,4,c.bars[1].slice(0,5));
   prev.tie=true;
   assert.throws(repeat,/接続/);
   assert.equal(c.bars[1].at(-1).r,true);
   delete prev.tie;
   repeat();
   const before=structuredClone(c);
   prev.tie=true;
   assert.throws(()=>finishEdit(c,before),/反復元/);
 }
});

import {playingStyles} from '../app/performance.mjs';
import {matchesXml} from '../app/score.mjs';
test('T06/T11 skipped endings cannot change the instrument or articulation on the next pass',()=>{
 const bars=[{repeatStart:true},{endingStart:'1',endingStop:'1',repeatEnd:2},
   {endingStart:'2',endingStop:'2'},{}].map((m,i)=>({...m,events:[tone(30+i,8)]}));
 Object.assign(bars[1].events[0],{soundName:'ピアノ',words:'pizz.',art:'accent'});
 bars[2].events[0].words='simile';
 for(const skip of [true,false]){
   const route=indexedRoute(bars,{skip});
   const all=itinerary(bars,{skip}),result=playingStyles(all);
   for(const [i,v] of all.entries()){
     const part=playbackSlice(route,i);
     const resumed=playingStyles(part.clock,part.start);
     assert.deepEqual(resumed,result.slice(i));
     if(v.index>=2){
       assert.equal(result[i].soundName,undefined);
       assert.equal(result[i].styles.size,0);
     }
   }
 }
 bars[0].events[0].soundName='チェロ';
 bars[0].events[0].words='pizz.';
 const route=indexedRoute(bars);
 const part=playbackSlice(route,3);
 assert.equal(playingStyles(part.clock,part.start)[0].soundName,'チェロ');
 assert.equal(playingStyles(part.clock,part.start)[0].styles.get(bars[2].events[0]).pizz,true);
});
test('T05 count remains engraved without voice 1, old stored editions still validate exactly',()=>{
 for(const layers of [{},{2:[{...tone(31,8),id:'n-'+crypto.randomUUID()}]}]){
   const c=createScore({title:'T05',part:'vn',genre:'',concert:'',bass:false,bars:[[tone(30,8)],[tone(30,8)]]});
   c.measures[0].repeatStart=true;
   Object.assign(c.measures[1],{layers,repeatEnd:8});
   c.measures[1].events[0].r=true;c.measures[1].events[0].slot=true;
   const next=xml(c),previous=xml(c,false,false,false,false);
   assert.equal(next.match(/<words>×8<\/words>/g)?.length,1);
   assert.ok(matchesXml(c,previous,3));
   assert.ok(!matchesXml(c,previous.replace('times="8"','times="7"'),3));
 }
});

test('T08 protect edited rests in other voices, preserve old overlapping marks without creating new ones',()=>{
 const c=createScore({title:'T08',part:'vn',genre:'',concert:'',bass:false,bars:[[tone(30,8)]]});
 const m=c.measures[0];
 m.layers={2:[tone(30),tone(31),tone(32,4)].map(n=>({...n,id:'n-'+crypto.randomUUID()}))};
 const old=structuredClone(c);
 m.layers[2][1].r=true;
 finishEdit(c,old);
 assert.equal(m.layers[2][1].manual,true);
 const before=structuredClone(m);
 assert.throws(()=>beatPattern(m,1,1,[],null,2),/未編集/);
 assert.throws(()=>repeatFigure(c.measures,0,0,m.layers[2].slice(0,1),undefined,2),/未編集/);
 assert.deepEqual(m,before);
 assert.throws(()=>beatPattern(m,1,1,[],null,2,()=>false));
 assert.deepEqual(m,before);
 beatPattern(m,1,1,[],null,2,rests=>rests.length===1&&rests[0].manual);
 assert.equal(m.layers[2][1].beatPattern,1);
 const s=createScore({title:'T08',part:'vn',genre:'',concert:'',bass:false,bars:[Array.from({length:4},()=>tone(30))]});
 beatPattern(s.measures[0],2,2);
 assert.throws(()=>beatPattern(s.measures[0],3,1),/解除/);
 s.bars[0][3].beatPattern=1;
 assert.equal(readRecord(structuredClone(record(s))).bars[0][3].beatPattern,1);
});

test('T08 spanning figures use one contiguous voice and commit all destinations together',()=>{
 for(const v of [1,2,3,4]){
   const notes=()=>[tone(31),tone(29),tone(30),tone(32)];
   const a=notes(),b=[tone(35),tone(34),tone(33,4,true)],c=[tone(32,4,true),tone(32),tone(34)];
   splitGroup(a,2,3,2);
   const rows=[a,b,c],song=createScore({title:'T08',genre:'',part:'vn',concert:'',bass:false,bars:rows.map(notes)});
   const ids=rows.map(row=>row.map(n=>({...n,id:'n-'+crypto.randomUUID()})));
   for(const [i,m] of song.measures.entries()){
     if(v===1)m.events=ids[i];else m.layers={[v]:ids[i]};
   }
   song.measures[2].breakBefore='page';
   const row=i=>v===1?song.measures[i].events:song.measures[i].layers[v];
   const selected=[...row(0).slice(2),...row(1).slice(0,2)];
   const before=structuredClone(song.measures);
   assert.throws(()=>repeatFigure(song.measures,1,1,selected,i=>i===1,v),/未編集/);
   assert.deepEqual(song.measures,before);
   const other=structuredClone(song.measures.map(m=>m.events));
   assert.deepEqual(repeatFigure(song.measures,0,2,selected,()=>true,v),[1,2]);
   if(v!==1)assert.deepEqual(song.measures.map(m=>m.events),other);
   const echoed=[...row(1).slice(2),...row(2).slice(0,2)];
   assert.equal(echoed[0].motif,selected.length);
   assert.deepEqual(echoed.map(n=>[n.p,n.r,n.d,n.ratio]),selected.map(n=>[n.p,n.r,n.d,n.ratio]));
   assert.equal(new Set([...echoed,...selected].map(n=>n.id)).size,2*selected.length);
   assert.equal(readRecord(record(song)).measures[2].breakBefore,'page');
   row(2)[0].p++;
   assert.throws(()=>checkPattern(song.measures),/音型/);
   row(2)[0].p--;
   repeatFigure(song.measures,1,2,[],undefined,v);
   assert.equal(row(1)[2].motif,undefined);
   assert.equal(row(2)[0].p,35);
 }
});

test('T08 crossing a barline refuses a split note, missing voice or overwritten music',()=>{
 const c=createScore({title:'T08',genre:'',part:'vn',concert:'',bass:false,
   bars:[[tone(32,8)],[tone(31,4),tone(30,4,true)],[tone(30,8,true)]]});
 const selected=()=>[...c.bars[0],c.bars[1][0]];
 const act=()=>repeatFigure(c.measures,1,0,selected());
 const old=structuredClone(c.measures);
 assert.throws(act,/小節線/);
 assert.deepEqual(c.measures,old);
 c.bars[0][0].d=4;c.bars[0].push({...tone(32,4),id:'n-'+crypto.randomUUID()});
 c.bars[2][0].r=false;
 assert.throws(act,/未編集/);
 c.bars[2][0].r=true;c.measures[2].fifths=1;
 assert.throws(act,/拍子/);
});

test('T08 removing a bar cannot redirect a marked repetition onto identical neighbours',async()=>{
 const {removeMeasure}=await import('../app/bar-ops.mjs');
 for(const i of [1,2,3,5,6]){
   const c=createScore({title:'T08',genre:'',part:'vn',concert:'',bass:false,
     bars:Array.from({length:8},()=>[tone(32,8)])});
   repeatFigure(c.measures,3,0,c.bars.slice(1,4).flat());
   const before=structuredClone(c);
   removeMeasure(c,i);
   assert.throws(()=>finishEdit(c,before),/先に音型反復/);
   const copy=readRecord(record(hydrate(before)));
   repeatFigure(copy.measures,4,0,[]);
   const clean=structuredClone(copy);
   removeMeasure(copy,i);finishEdit(copy,clean);
   assert.equal(copy.measures.length,7);
 }
});

test('T08 pasted marks cannot borrow unrelated neighbouring measures',async()=>{
 const {copyRange,pasteRange}=await import('../app/bar-ops.mjs');
 const c=createScore({title:'T08',genre:'',part:'vn',concert:'',bass:false,
   bars:Array.from({length:14},()=>[tone(32,8)])});
 repeatFigure(c.measures,3,0,c.bars.slice(1,4).flat());
 const before=structuredClone(c);
 for(const [i,end] of [[4,5],[1,6],[2,7]])assert.throws(()=>copyRange(c,i,end),/反復元/);
 pasteRange(c,8,copyRange(c,1,7));
 finishEdit(c,before);
 assert.equal(readRecord(record(c)).bars[11][0].motif,3);
});

test('T07 repeat-specific replay after D.C. takes precedence over practice defaults',()=>{
 for(const afterJump of [false,true]){
   const chain=[{repeatStart:true},{repeatEnd:2,repeatAfterJump:true},{repeatStart:true},{repeatEnd:3,repeatAfterJump:false},
     {repeatStart:true},{repeatEnd:2},{signs:{dacapo:'yes'},jumpMode:'plain'}].map((m,i)=>({...m,id:'m'+i}));
   compareIndex(chain,{afterJump});
   assert.deepEqual(itinerary(chain,{afterJump}).map(v=>v.index+1),
     [1,2,1,2,3,4,3,4,3,4,5,6,5,6,7,1,2,1,2,3,4,5,6,...afterJump?[5,6]:[],7]);
   assert.equal(itinerary(chain,{afterJump,skip:true}).length,7);
   for(const a of [true,false])for(const b of [true,false]){
     const nested=[{repeatStart:true},{repeatStart:true},{repeatEnd:3,repeatAfterJump:b},{repeatEnd:2,repeatAfterJump:a},
       {signs:{dacapo:'yes'},jumpMode:'plain'}].map((m,i)=>({...m,id:'k'+i}));
     compareIndex(nested,{afterJump});
     assert.equal(indexedRoute(nested,{afterJump}).length,17+(a?2:1)*(2+2*(b?3:1))+1);
   }
 }
});

test('R01 editions with both literal navigation and legacy plain counts remain verifiable byte for byte',()=>{
 const c=createScore({title:'R01',genre:'',part:'vn',concert:'',bass:false,bars:[[tone(32,4),tone(33,4)]]});
 c.bars[0][0].words='Fine';c.bars[0][1].words='8 times';
 const legacy=xml(c,false,false,false,true,true,true,true);
 assert.equal(legacy.match(/kanade-literal/g).length,1);
 assert.equal(xml(c).match(/kanade-literal/g).length,2);
 for(const v of [2,3]){
   assert.ok(matchesXml(c,legacy,v));
   assert.ok(!matchesXml(c,legacy.replace('8 times','3 times'),v));
 }
});

test('T08 one time range repeats every sounding voice atomically',async()=>{
 const {repeatVoices}=await import('../app/simile.mjs');
 const row=notes=>notes.map(n=>({...n,id:'n-'+crypto.randomUUID()}));
 const make=()=>{
   const c=createScore({title:'T08',genre:'',part:'vn',concert:'',bass:false,
     bars:[[tone(30),tone(31),tone(30,4,true)],[tone(30,8,true)]]});
   c.measures[0].layers={2:row([tone(21,4),tone(21,4,true)]),3:row([tone(20,4,true),tone(20,4,true)])};
   return c;
 };
 const c=make(),old=structuredClone(c),first=c.bars[0][0];
 const at=repeatVoices(c.measures,0,1,first,c.bars[0].slice(0,2));
 assert.deepEqual(at,[0,2]);
 finishEdit(c,old);
 const m=c.measures[0];
 assert.deepEqual(m.events.map(n=>[n.p,n.d,!!n.r,n.motif]),[[30,2,false,undefined],[31,2,false,undefined],[30,2,false,2],[31,2,false,undefined]]);
 assert.deepEqual(m.layers[2].map(n=>[n.p,n.r,n.motif]),[[21,false,undefined],[21,false,1]]);
 assert.equal(m.layers[3].some(n=>n.motif),false);
 const reread=readRecord(record(c)).measures[0];
 assert.equal(reread.layers[2][1].motif,1);assert.equal(reread.events[2].motif,2);
 repeatVoices(c.measures,0,1,m.events[2],[]);
 assert.equal([c.measures[0].events,...Object.values(c.measures[0].layers)].flat().some(n=>n.motif),false);
 // Different boundaries, an occupied target and a refusal keep every voice.
 for(const [change,message] of [
   [x=>x.measures[0].layers[2]=row([tone(21,6),tone(21,2,true)]),/またい/],
   [x=>Object.assign(x.measures[0].layers[2][1],{p:22,r:false}),/未編集/],
   [x=>x.measures[0].layers[2][0].tie=true,/接続/]]){
   const x=make();change(x);
   const before=structuredClone(x.measures);
   assert.throws(()=>repeatVoices(x.measures,0,1,x.bars[0][0],x.bars[0].slice(0,2)),message);
   assert.deepEqual(x.measures,before);
 }
});

test('X01 portamento slides to the next note, prints port. and restores exactly',async()=>{
 const {portamento}=await import('../app/techniques.mjs');
 const {xml}=await import('../app/score.mjs');
 const c=createScore({title:'X01',genre:'',part:'vn',concert:'',bass:false,bars:[[tone(30,4),tone(32,4)],[tone(33,8)]]});
 const original=structuredClone(c.measures);
 for(const [i,j] of [[0,0],[0,1]]){
   const before=structuredClone(c);
   portamento(c.bars,i,c.bars[i][j]);finishEdit(c,before);
   const again=readRecord(record(c));
   assert.equal(again.bars[i][j].delivery,'slide');assert.equal(again.bars[i][j].words,'port.');
   assert.match(xml(c),/<words[^>]*>port\.<\/words>/);assert.match(xml(c),/<slide type="start"/);
   portamento(c.bars,i,c.bars[i][j]);
   assert.deepEqual(c.bars.map(row=>row.map(({manual,...n})=>n)),original.map(m=>m.events));
 }
 c.bars[0][0].words='dolce';
 assert.throws(()=>portamento(c.bars,0,c.bars[0][0]),/演奏指示/);
 assert.throws(()=>portamento(c.bars,1,c.bars[1][0]),/次の単音/);
});
