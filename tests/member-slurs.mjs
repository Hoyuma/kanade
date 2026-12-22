import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,newMeasure,finishEdit,record,readRecord} from '../app/document.mjs';
import {setSlur,spans} from '../app/model.mjs';
import {removeSlur,slurPoints} from '../app/connections.mjs';
import {tone,xml,changeLength} from '../app/score.mjs';
import {clearVoice,wholeRest} from '../app/voices.mjs';
import {applyRange} from '../app/selection.mjs';
import {symbols} from '../app/notation-identity.mjs';
import {layout,system} from '../app/system.mjs';
import {playingStyles,scheduleNote} from '../app/performance.mjs';
import {playbackCopy} from '../app/studio-copy.mjs';
import {splitGroup} from '../app/rhythm.mjs';
import {confirmedOnly} from '../app/partial-review.mjs';
import {copyRange,pasteRange} from '../app/bar-ops.mjs';
const chord=(p=28,d=8)=>({...tone(p,d),chord:[{p:p+2,a:0},{p:p+4,a:0}]});
const make=(bars=[[chord()],[chord(29)],[chord(30)]])=>createScore({title:'A04',genre:'',concert:'',part:'Piano',bass:false,bars});
const voices=c=>{
 for(const [i,m] of c.measures.entries()){
   m.layers=Object.fromEntries([2,3,4].map(v=>[v,newMeasure([chord(26+v+i)],i+1,'4/4',false).events]));
 }
};
test('T04 chord ends close before simultaneous opens, independent of XML member order',()=>{
 const c=make(),[a,b,d]=c.bars.flat(),before=structuredClone(c);
 setSlur(c.bars,a,b,1,2);
 setSlur(c.bars,b,d,0,1);
 setSlur(c.bars,a,d,2,0);
 setSlur(c.bars,a,d,1,2);
 setSlur(c.bars,a,d);
 assert.deepEqual(slurPoints(b).map(x=>x.slice(0,3)),[['stop',1,2],['start',1,0]]);
 assert.deepEqual(spans(c.bars),[[0,1,'slur',1,1,2],[1,2,'slur',0,1,1],[0,2,'slur',2,2,0],[0,2,'slur',1,3,2],[0,2,'slur',undefined,4]]);
 finishEdit(c,before);
 assert.ok(c.bars.flat().every(n=>n.manual));
 const row=record(c);
 assert.equal(row.schemaVersion,3);
 assert.deepEqual(readRecord(structuredClone(row)).measures,c.measures);
 assert.equal(row.musicxml.match(/<slur /g).length,10);
 applyRange(c,[a,b,d],'slur');
 assert.equal(spans(c.bars).length,4);
 assert.throws(()=>setSlur(c.bars,a,d,1,2));
 assert.throws(()=>setSlur(c.bars,a,d,5,1));
 removeSlur(a.chord[0],d.chord[1],3);
 assert.equal(spans(c.bars).length,3);
});
test('T04 each member endpoint retains its own ID, expression differences and validation',()=>{
 const c=make(),[a,,d]=c.bars.flat(),original=symbols(a);
 setSlur(c.bars,a,d,2,1);
 assert.notDeepEqual(symbols(a),original);
 const row=record(c),before=structuredClone(c);
 a.chord.reverse();
 finishEdit(c,before);
 assert.deepEqual(spans(c.bars),[[0,2,'slur',1,1,1]]);
 a.chord[1].slur='start';delete a.chord[0].slur;
 assert.throws(()=>finishEdit(c,before),/スラー/);
 for(const invalid of [{slur:'bad'},{slurNumber:17},{moreSlurs:[['start',1]]},{slur:false},{slurNumber:2}]){
   const local=readRecord(structuredClone(row));
   Object.assign(local.bars[0][0].chord[1],invalid);
   assert.throws(()=>record(local));
 }
});
test('T04 four voices print both wraps with the correct endpoints; clearing one does not move another',()=>{
 const c=make();voices(c);
 for(const v of [1,2,3,4]){
   const bars=v===1?c.bars:c.measures.map(m=>m.layers[v]);
   setSlur(bars,bars[0][0],bars[2][0],2,1,new Set(Array.from({length:v-1},(_,i)=>i+1)));
 }
 for(const i of [0,1,2]){
   const g=layout(c,[i],1),svg=system(c,g,-1,-1,true);
   for(const v of [1,2,3,4]){
     assert.ok(svg.includes('data-link="'+v+'-slur" data-members="2-1" data-slur="'+v+'" data-open="'+(i===0)+'" data-close="'+(i===2)+'"'));
   }
   assert.doesNotMatch(svg,/NaN|undefined/);
 }
 const before=structuredClone(c);
 clearVoice(c,1,3);finishEdit(c,before);
 assert.equal(xml(c).match(/<slur /g).length,6);
 for(const [i,m] of c.measures.entries())for(const v of [2,4])assert.deepEqual(m.layers[v],before.measures[i].layers[v]);
});
test('T04 overwriting a chord end removes only the affected pairs',()=>{
 const c=make([[chord(28,2),chord(29,2),chord(30,2),chord(31,2)]]);
 const [a,b,d,e]=c.bars.flat();
 setSlur(c.bars,a,b,1,2);setSlur(c.bars,b,d,0,2);setSlur(c.bars,a,e,2,1);
 const before=structuredClone(c);
 assert.throws(()=>splitGroup(c.bars[0],0,3,2));
 changeLength(c.bars,0,0,4);finishEdit(c,before);
 assert.deepEqual(spans(c.bars),[[0,2,'slur',2,2,1]]);
 const old=structuredClone(c);
 wholeRest(c,0,1,0);finishEdit(c,old);
 assert.equal(spans(c.bars).length,0);
 assert.doesNotMatch(xml(c),/<slur /);
});
test('T04 only a chosen tone is connected; all attacks and staccato, rests, jumps are preserved',()=>{
 const c=make([[chord()],[tone(29,8)],[chord(30)]]);
 const [a,,z]=c.bars.flat();
 setSlur(c.bars,a,z,2,1);
 const durations=(indices,continuation)=>{
   const visits=indices.map(index=>({index,measure:c.measures[index]}));
   const styles=playingStyles(visits,0,c.measures,continuation);
   const calls=[];
   for(const [i,{measure:m}] of visits.entries()){
     const [n]=m.events;
     scheduleNote((t,hz,d)=>calls.push(d),m.events,0,i,1,1,.5,null,0,styles[i].styles.get(n)??n);
   }
   return calls;
 };
 assert.deepEqual(durations([0,1,2]),[.98,.98,1,1,.98,.98,.98]);
 assert.deepEqual(durations([0],1),[.98,.98,1]);
 assert.deepEqual(durations([0,2]),Array(6).fill(.98));
 assert.deepEqual(durations([0,0,1]),[.98,.98,.98,.98,.98,1,.98]);
 a.art='staccato';
 assert.deepEqual(durations([0],1),[.4,.4,.4]);
 a.art='';c.measures[1].events[0].r=true;
 assert.deepEqual(durations([0],1),[.98,.98,.98]);
 c.measures[1].repeatEnd=2;
 assert.throws(()=>playbackCopy(c),/接続線/);
});

test('T04 MusicXML never leaves two opens on one channel through a chord or a backup',()=>{
 const c=make();voices(c);
 const [a,b,d]=c.bars.flat();
 setSlur(c.bars,a,b,2,1);setSlur(c.bars,b,d,0,2);
 for(const v of [2,3,4]){
   const bars=c.measures.map(m=>m.layers[v]);
   applyRange({bars},bars.flat(),'slur');
 }
 const before=structuredClone(c);
 const live=new Set(),tags=[...xml(c).matchAll(/<slur type="(start|stop)"(?: number="(\d+)")?\/>/g)];
 assert.equal(tags.length,10);
 for(const [,kind,number='1'] of tags){
   if(kind==='start'){assert.ok(!live.has(number));live.add(number)}
   else assert.ok(live.delete(number));
 }
 assert.equal(live.size,0);
 assert.deepEqual(structuredClone(c),before);
 assert.deepEqual(readRecord(record(c)).measures,c.measures);
});
test('T04 partial review protects a manually edited member and its linked measure',()=>{
 const c=make(),next=structuredClone(c);
 c.measures[1].events[0].manual=true;
 const bars=next.measures.map(m=>m.events);
 setSlur(bars,bars[0][0],bars[1][0],2,1);
 bars[2][0].a=1;
 const result=confirmedOnly(c,next,{global:[],local:new Map()});
 assert.deepEqual(result.adopted,[3]);
 assert.deepEqual(result.next.measures.slice(0,2),c.measures.slice(0,2));
});
test('T04 a seventeenth overlapping XML channel fails inside the edit, before serialization',()=>{
 const four=()=>({...tone(28,8),chord:[30,32,34].map(p=>({p,a:0}))});
 const c=make([[four()],[four()],[four()]]);voices(c);
 const [a,,d]=c.bars.flat();
 for(let from=0;from<4;from++)for(let to=0;to<4;to++)setSlur(c.bars,a,d,from,to);
 const before=structuredClone(c),saved=structuredClone(record(c));
 assert.equal(saved.musicxml.match(/<slur /g).length,32);
 const bars=c.measures.map(m=>m.layers[2]);
 applyRange({bars},bars.flat(),'slur');
 assert.throws(()=>finishEdit(c,before),/16本/);
 assert.equal(spans(readRecord(saved).bars).length,16);
});
test('T04 copying both ends gives two independent pairs, half-overwrites are rejected',()=>{
 const c=make([[chord()],[chord(29)],[chord(30)],[chord(31)]]);
 setSlur(c.bars,c.bars[0][0],c.bars[1][0],2,0);
 const before=structuredClone(c);
 assert.throws(()=>copyRange(c,0,1),/スラー/);
 assert.throws(()=>pasteRange(c,1,copyRange(c,2,3)),/スラー/);
 assert.deepEqual(structuredClone(c),before);
 pasteRange(c,2,copyRange(c,0,2));finishEdit(c,before);
 assert.deepEqual(spans(c.bars),[[0,1,'slur',2,1,0],[2,3,'slur',2,1,0]]);
 assert.notEqual(c.bars[0][0].chord[1].id,c.bars[2][0].chord[1].id);
});
