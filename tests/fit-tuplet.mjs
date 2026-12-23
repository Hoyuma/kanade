import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,finishEdit,record,readRecord} from '../app/document.mjs';
import {fitGroup,total,levels} from '../app/rhythm.mjs';
import {insertBlank} from '../app/bar-ops.mjs';
import {rowsFrom} from '../app/engraving.mjs';
import {tone,study} from '../app/score.mjs';
import {addTriplet} from '../app/model.mjs';

const run=()=>[...Array.from({length:14},(_,i)=>tone(30+i,.5)),tone(30,1,true)];
const song=bars=>createScore({title:'t',part:'p',genre:'',concert:'',bass:false,bars});
test('fourteen misread sixteenths and a rest become one 14-tuplet over four beats',()=>{
 const c=song([run()]),before=structuredClone(c),bar=c.bars[0];
 const pitches=bar.slice(0,14).map(n=>[n.id,n.p]);
 bar[0].slur='start';bar[13].slur='stop';
 assert.deepEqual(fitGroup(bar,0,14),{actual:14,normal:16,removed:1});
 finishEdit(c,before);
 assert.deepEqual(bar.map(n=>[n.id,n.p]),pitches);
 assert.deepEqual(total(bar),[4,1]);
 assert.deepEqual(levels(bar[0])[0],[14,16,true,false]);
 assert.deepEqual(levels(bar[13])[0],[14,16,false,true]);
 assert.deepEqual([bar[0].beam,bar[5].beam,bar[13].beam,bar[0].slur,bar[13].slur],['begin','continue','end','start','stop']);
 const saved=readRecord(structuredClone(record(c)));
 assert.equal(saved.bars[0].length,14);
 assert.match(saved.musicxml??record(c).musicxml,/<actual-notes>14<\/actual-notes>\s*<normal-notes>16/);
});
test('a rest inside, a wrong triplet and a chosen written value are absorbed; guarded cases stay unchanged',()=>{
 const mixed=[tone(30,2),tone(31,.5),tone(32,.5),tone(33,1,true),tone(34,2),tone(35,2)];
 addTriplet(mixed,0);
 assert.deepEqual(fitGroup(mixed,0,mixed.length-1,1),{actual:7,normal:8,removed:1});
 assert.deepEqual(total(mixed),[4,1]);
 for(const change of [b=>{b[14].words='tacet'},b=>{b[14].art='fermata'},b=>{b[0].curve='rit'}]){
   const bar=run();change(bar);const copy=structuredClone(bar);
   assert.throws(()=>fitGroup(bar,0,14));assert.deepEqual(bar,copy);
 }
 const plain=[tone(30,2),tone(31,2),tone(32,2),tone(33,2)];
 assert.throws(()=>fitGroup(plain,0,3),/範囲|収まり/);
});
test('blank measures go before, after and into a long rest while numbers stay in order',()=>{
 const c=song(study()),before=structuredClone(c),ids=c.measures.map(m=>m.id);
 insertBlank(c,3,2);finishEdit(c,before);
 assert.deepEqual(c.measures.map(m=>m.number),Array.from({length:10},(_,i)=>String(i+1)));
 assert.deepEqual(c.measures.filter(m=>ids.includes(m.id)).map(m=>m.id),ids);
 assert.ok(c.measures.slice(3,5).every(m=>m.events.every(n=>n.r)));
 c.measures[3].restSpan=2;insertBlank(c,4,1);
 assert.equal(c.measures[3].restSpan,3);
 insertBlank(c,c.measures.length);assert.equal(c.measures.length,12);
 assert.throws(()=>insertBlank(c,0,0));
});
test('rows keep the requested number of measures despite line breaks of the scan',()=>{
 const measures=Array.from({length:9},()=>({})),ids=measures.map((_,i)=>i);
 measures[1].breakBefore='system';measures[4].breakBefore='page';
 assert.deepEqual(rowsFrom(ids,measures,0,3).map(r=>r.length),[3,3,3]);
 assert.deepEqual(rowsFrom(ids,measures,0,3,Infinity,true).map(r=>r.length),[1,3,3,2]);
 measures[4].breakManual=true;
 assert.deepEqual(rowsFrom(ids,measures,0,3).map(r=>r.length),[3,1,3,2]);
 assert.deepEqual(rowsFrom(ids,measures,2,3,2),[[2,3],[4,5,6]]);
});
