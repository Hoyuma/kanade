import test from 'node:test';
import assert from 'node:assert/strict';
import {tone,xml} from '../app/score.mjs';
import {createScore,newMeasure,finishEdit,record,readRecord} from '../app/document.mjs';
import {layout,system} from '../app/system.mjs';
import {setTrill,setTrillAlter} from '../app/trills.mjs';
import {symbols} from '../app/notation-identity.mjs';
import {addTriplet} from '../app/model.mjs';
import {changeLength} from '../app/score.mjs';
import {ensemblePlan} from '../app/ensemble-play.mjs';

const row=p=>Array.from({length:4},()=>tone(p));
const make=(size=1)=>createScore({title:'Trill',part:'Piano',bass:false,genre:'',concert:'',bars:Array.from({length:size},()=>row(30))});
const render=(c,i)=>system(c,layout(c,[i],1),-1,-1,true);
const midi=hz=>Math.round(2*(69+12*Math.log2(hz/440)))/2;
test('E04 across a page and system: two voice-specific continuous lines and one isolated line',()=>{
 const c=make(3);
 for(const m of c.measures)m.layers={2:newMeasure(row(23),1,'4/4',false).events};
 c.measures[1].breakBefore='page';c.measures[2].breakBefore='system';
 const low=c.measures.flatMap(m=>m.layers[2]),top=c.bars.flat(),before=structuredClone(c);
 setTrill(top.slice(2,10));setTrill(low.slice(3,11),2);setTrill([top[0]]);
 setTrillAlter(top,top[2],.5);
 finishEdit(c,before);
 const snapshot=structuredClone(record(c)),copy=readRecord(snapshot);
 assert.deepEqual(copy.measures,c.measures);
 assert.ok(top.slice(2,10).every(n=>n.manual&&n.trillAlter===.5));
 assert.ok(low.slice(3,11).every(n=>n.manual&&n.trillNumber===2));
 assert.equal(snapshot.musicxml.match(/trill-mark/g).length,3);
 assert.equal(snapshot.musicxml.match(/<wavy-line type="start"/g).length,3);
 assert.equal(snapshot.musicxml.match(/<wavy-line type="stop"/g).length,3);
 assert.equal(snapshot.musicxml.match(/quarter-sharp/g).length,1);
 assert.ok(!snapshot.musicxml.includes('kanade/1'));
 const middle=render(copy,1);
 assert.equal(middle.match(/data-opening="false" data-closed="false"/g).length,2);
 assert.ok(!middle.includes('>tr'));
 assert.equal(render(copy,0).match(/data-opening="true"/g).length,3);
 assert.equal(render(copy,2).match(/data-closed="true"/g).length,2);
 assert.ok(render(copy,0).includes('tr+50¢'));
 setTrill(top.slice(2,10));
 assert.ok(top.slice(2,10).every(n=>!n.ornament&&!n.trillPhase&&n.trillAlter==null));
 assert.notDeepEqual(symbols(top[2]),symbols(copy.bars[0][2]));
 assert.equal(xml(c).match(/trill-mark/g).length,2);
});
test('E04 reject truncated ranges, overlapping lines and incompatible edits without replacement',()=>{
 const c=make(),b=c.bars[0];
 setTrill(b.slice(1));
 const snapshot=structuredClone(record(c));
 for(const part of [b.slice(1,3),b.slice(2),b.slice(0,3),[b[2]]])assert.throws(()=>setTrill(part));
 assert.throws(()=>setTrillAlter(b,b[2],1));
 assert.deepEqual(record(c),snapshot);
 for(const change of [{trillNumber:2},{trillAlter:1},{trillPhase:'start'},{trillPhase:null},
   {r:true},{chord:[{p:33,a:0,id:'next'}]},{ornament:'prall'},{art:'trill'},{tremolo:2}]){
   const value=structuredClone(snapshot);
   Object.assign(value.measures[0].events[2],change);
   assert.throws(()=>readRecord(value),JSON.stringify(change));
 }
 const legacy=make();
 legacy.bars[0][0].ornament='trill';
 const old=record(legacy);
 assert.ok(old.musicxml.includes('kanade/1')&&!old.musicxml.includes('wavy-line'));
 assert.equal(record(readRecord(structuredClone(old))).musicxml,old.musicxml);
});
test('E04 tuplet division retains the extension, while overwriting the following line is refused',()=>{
 for(const [a,z] of [[1,2],[0,2],[1,4],[0,4]]){
   const c=make(),b=c.bars[0];
   setTrill(b.slice(a,z));
   const before=structuredClone(c);
   assert.throws(()=>changeLength(c.bars,0,0,4,'4/4'),/トリル延長線/);
   assert.deepEqual(structuredClone(c),before);
   addTriplet(b,1);finishEdit(c,before);
   const saved=record(c);
   assert.equal(saved.musicxml.match(/trill-mark/g).length,1);
   assert.equal(saved.musicxml.match(/wavy-line/g).length,2);
   assert.equal(b.filter(n=>n.trillPhase).length,z-a+2);
 }
});
test('E04 actual trill notes use diatonic steps, local accidentals, a key change and quarter tones',()=>{
 const c=make(2),m=c.measures[0],b=m.events;
 const pitches=()=>ensemblePlan({sheets:[{name:'Piano',measures:c.measures}],sizes:[8,8]},0,1,undefined,60)
   .sounds.map(([,hz])=>midi(hz));
 Object.assign(b[0],{p:31,a:1});
 b[2].inline={fifths:0};
 m.fifths=-1;
 setTrill(c.bars.flat().slice(1,5));
 const expected=[66,...Array(6).fill([64,66]).flat(),...Array(18).fill([64,65]).flat(),64,64,64];
 assert.deepEqual(pitches(),expected);
 setTrillAlter(c.bars.flat(),b[1],.5);
 assert.deepEqual(pitches(),[66,...Array(24).fill([64,65.5]).flat(),64,64,64]);
 setTrillAlter(c.bars.flat(),b[1],0);
 assert.deepEqual(pitches(),[66,...Array(24).fill([64,65]).flat(),64,64,64]);
 setTrillAlter(c.bars.flat(),b[1],null);
 assert.deepEqual(pitches(),expected);
});
test('E04 tied accidentals do not cross a key or barline unless repeated explicitly',()=>{
 for(const sameBar of [true,false]){
   const c=make(2),b=c.bars;
   Object.assign(b[0][sameBar?0:3],{p:31,a:1,tie:true});
   const target=b[sameBar?0:1][sameBar?1:0],trill=b[sameBar?0:1][sameBar?2:1];
   Object.assign(target,{p:31,a:1});
   if(sameBar)target.inline={fifths:0};
   setTrill([trill]);
   const session={sheets:[{name:'Piano',measures:c.measures}],sizes:[8,8]};
   const attack=()=>midi(ensemblePlan(session,sameBar?0:1,1,undefined,60).sounds[2][1]);
   assert.equal(attack(),65);
   target.courtesy=true;
   assert.equal(attack(),66);
   trill.a=2;assert.throws(attack,/補助音/);
 }
});
test('E04 stored secondary voice retains a trill across a key change',()=>{
 const c=make(2);
 c.measures[1].fifths=1;
 for(const m of c.measures)m.layers={2:newMeasure(row(23),1,'4/4',false).events};
 const low=c.measures.flatMap(m=>m.layers[2]);
 setTrill(low,2);
 const copy=readRecord(structuredClone(record(c)));
 const session={sheets:[{name:'Piano',measures:copy.measures}],sizes:[8,8]};
 const notes=ensemblePlan(session,0,1,undefined,60).sounds.map(s=>midi(s[1])).filter(n=>n<60);
 assert.deepEqual(notes,[...Array(24).fill([52,53]).flat(),...Array(24).fill([52,54]).flat()]);
});
// The playback engine also receives external timing rows. A normal edited
// score currently guards against combining a mid-measure key and layers.
test('E04 engine boundary: repeated tied trill, continuation entry and inline key on the other staff voice',()=>{
 const c=make(2),first=c.measures[0];
 first.repeatStart=true;first.events[1].inline={fifths:1};c.measures[1].repeatEnd=2;
 for(const m of c.measures)m.layers={2:newMeasure(row(23),1,'4/4',false).events};
 const low=c.measures.flatMap(m=>m.layers[2]);
 low[1].tie=true;setTrill(low,2);
 const session={sheets:[{name:'Piano',measures:c.measures}],sizes:[8,8]};
 for(const [start,occurrence] of [[0,1],[1,2]]){
   const plan=ensemblePlan(session,start,1,undefined,60,{occurrence});
   const attacks=plan.sounds.filter(([,hz])=>midi(hz)<60);
   assert.equal(attacks.length,(start?4:16)*12);
   for(const [i,[t,hz]] of attacks.entries()){
     const sharp=!start&&i%96>=12&&i%96<48;
     assert.equal(midi(hz),i%2?sharp?54:53:52);
     assert.ok(Math.abs(t-i/12)<1e-9);
   }
 }
});
