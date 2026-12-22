import test from 'node:test';
import assert from 'node:assert/strict';
import {checkedPlan,position,practiceStart,plans,csv} from '../app/practice.mjs';
import {indexedRoute,playbackSlice} from '../app/route.mjs';

const score=()=>({title:'Practice',part:'P',measures:[
 {id:'a',repeatStart:true},{id:'b',repeatEnd:2},{id:'c',signs:{fine:'yes'}},
 {id:'d',signs:{dacapo:'yes'},jumpMode:'fine'}]});
const options={pass:3,rate:75,expand:true,afterJump:true,bpm:90,tick:true,lead:true,loop:true,target:120,step:2};
test('R04 saved range replays the requested visit after D.C. and keeps local settings',()=>{
 const c=score(),prefs=plans();
 const saved=checkedPlan(c,prefs,1,3,options),restored=plans(structuredClone(prefs));
 assert.equal(restored.active,saved.id);
 const [p]=restored.plans;
 assert.deepEqual(p,saved);
 assert.equal(position(c,p).first,1);
 const route=indexedRoute(c.measures,{afterJump:p.afterJump});
 const offset=practiceStart(route,0,p.pass);
 assert.equal(offset,6);
 assert.deepEqual(playbackSlice(route,offset,p.ids).visits.map(v=>v.index),[0,1,0,1,2]);
 assert.match(csv(c,prefs),/"3","75","展開","あり"/);
 const short=indexedRoute(c.measures,{afterJump:false});
 assert.equal(practiceStart(short,0,3),6);
 assert.deepEqual(playbackSlice(short,6,p.ids).visits.map(v=>v.index),[0,1,2]);
 const before=structuredClone(prefs);
 for(const changes of [{pass:0},{pass:5},{pass:1.5},{expand:false},{rate:0},{afterJump:false,pass:4}]){
   assert.throws(()=>checkedPlan(c,prefs,1,3,{...options,...changes}));
   assert.deepEqual(prefs,before);
 }
 c.measures[1].repeatAfterJump=false;
 assert.throws(()=>practiceStart(indexedRoute(c.measures,{afterJump:true}),0,4));
});
test('R04 huge repeat uses an indexed occurrence and invalid preferences never select a different visit',()=>{
 const c=score(),prefs=plans();
 c.measures.length=2;c.measures[1].repeatEnd=10000;
 const p=checkedPlan(c,prefs,1,2,{...options,pass:10000});
 assert.equal(practiceStart(indexedRoute(c.measures),0,p.pass),19998);
 for(const key of ['pass','expand','rate','afterJump']){
   const copy=structuredClone(prefs);copy.plans[0][key]='invalid';
   assert.equal(plans(copy).active,null);
   delete p[key];
 }
 assert.equal(plans(prefs).active,p.id);
});

test('R04 a previous visit cannot hide a future jump outside the range',()=>{
 const c=score(),prefs=plans();
 assert.throws(()=>checkedPlan(c,prefs,2,3,options),/範囲外/);
 assert.deepEqual(prefs,plans());
 const fourth=checkedPlan(c,prefs,2,3,{...options,pass:4});
 const route=indexedRoute(c.measures,{afterJump:true});
 assert.deepEqual(playbackSlice(route,practiceStart(route,1,4),fourth.ids).visits.map(v=>v.index),[1,2]);
});

import {visitPass} from '../app/practice.mjs';
import {replaySettings,settingsForHistory,validEntry,entry} from '../app/journal.mjs';
import {timeline} from '../app/take.mjs';
import {tone} from '../app/score.mjs';

test('R04 history and recording use the saved rate, including transposition and octave lines',()=>{
 const c=score();Object.assign(c,{id:'c',title:'t',part:'violin'});
 for(const m of c.measures)Object.assign(m,{number:m.id,events:[{...tone(28,8),id:'n',octave:1}],chromatic:-2});
 const e=entry(c,'complete',c.measures,90,120);
 assert.ok(validEntry(e));
 assert.equal(replaySettings(e).rate,100);
 e.playback=settingsForHistory({rate:75,expand:true,afterJump:true},true,false,3,true);
 assert.ok(validEntry(e));
 assert.equal(replaySettings(e,false).pass,1);
 assert.equal(replaySettings(e,false).loop,false);
 assert.deepEqual(replaySettings(e),e.playback);
 assert.equal(timeline(c.measures,120,[],75).points[1].ms,2667);
 assert.equal(timeline(c.measures,120,[],75).expected,70);
 for(const change of [{rate:105},{pass:-1},{pass:1.2},{afterJump:1},{lead:'0'}])
   assert.ok(!validEntry({...e,playback:{...e.playback,...change}}));
 const route=indexedRoute(c.measures,{afterJump:true});
 for(let i=0;i<route.length;i++)assert.equal(route.occurrence(route.at(i).index,visitPass(route,i)),i);
});

import {journalCsv} from '../app/journal.mjs';
test('R04 PC CSV remains byte compatible and history stores a jump start separately from score order',()=>{
 const song=score();Object.assign(song,{id:'c',title:'t',part:'violin'});
 for(const m of song.measures)Object.assign(m,{number:m.id,events:[{...tone(28,8),id:'n'}]});
 const old=entry(song,'complete',song.measures,90,120);
 const legacy=journalCsv([old]);
 assert.equal(legacy.split('\r\n')[0].split(',').length,16);
 const r=indexedRoute(song.measures,{afterJump:true});
 for(const offset of [5,7]){
   const startId=r.at(offset).measure.id;
   const row={...old,playback:{...settingsForHistory({rate:75,expand:true,afterJump:true},false,false,visitPass(r,offset)),startId}};
   assert.ok(validEntry(row));
   assert.equal(journalCsv([row],false),legacy);
   assert.ok(journalCsv([old,row]).split('\r\n').slice(0,3).every(line=>line.split(',').length===21));
   const settings=replaySettings(row);
   assert.equal(practiceStart(r,song.measures.findIndex(m=>m.id===settings.startId),settings.pass),offset);
   assert.ok(!validEntry({...row,playback:{...settings,startId:'lost'}}));
 }
});

import {historyRange} from '../app/practice.mjs';
test('R04 optional endings skipped in performance stay in the saved physical range',()=>{
 const c=score(),ids=c.measures.map(m=>m.id);
 const played=[0,2,3].map(index=>({index,measure:c.measures[index]}));
 const route=indexedRoute(c.measures,{},played);
 for(const range of [null,ids]){
   const kept=historyRange(c.measures,route,0,3,range).map(m=>m.id);
   assert.deepEqual(kept,ids);
   assert.deepEqual(position(c,{ids:kept}),{first:1,last:4,label:'1〜4'});
 }
});
