import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,newMeasure,readRecord,finishEdit,record} from '../app/document.mjs';
import {readTuning} from '../app/tab.mjs';
import {check,tone} from '../app/score.mjs';
import {applyRange} from '../app/selection.mjs';
import {applyBeams,setFan} from '../app/beaming.mjs';
import {splitGroup} from '../app/rhythm.mjs';
import {setCurve} from '../app/ramps.mjs';
import {layout,system} from '../app/system.mjs';
import {symbols} from '../app/notation-identity.mjs';
import {tempoMap} from '../app/tempo.mjs';
import {sustainPlan} from '../app/performance.mjs';
import {ensemblePlan} from '../app/ensemble-play.mjs';

const row=(p=28)=>Array.from({length:8},(_,i)=>({...tone(p,1),beam:['begin','continue','continue','end'][i%4]}));
const make=()=>createScore({title:'Fan',part:'Piano',genre:'',concert:'',bass:false,bars:[row()]});
const round=values=>values.map(t=>Math.round(t*1e9)/1e9);
const accel=[2/3,5/9,4/9,1/3];
const rit=accel.toReversed();

test('X01 fan edit protects the complete run and survives save, removal and restoration',()=>{
 const c=make(),events=c.bars[0],old=structuredClone(record(c));
 const before=structuredClone(c);
 setFan(events,0,'accel');finishEdit(c,before);
 const saved=structuredClone(record(c)),copy=readRecord(saved);
 assert.ok(copy.bars[0].slice(0,4).every(e=>e.manual));
 assert.ok(copy.bars[0].slice(4).every(e=>!e.manual));
 assert.notDeepEqual(symbols(old.measures[0].events[0]),symbols(copy.bars[0][0]));
 assert.equal(copy.bars[0][0].fan,'accel');
 assert.throws(()=>applyBeams(events,'4/4'),/解除/);
 assert.throws(()=>applyRange(c,events.slice(2,6),'beam','join'),/解除/);
 assert.deepEqual(events,copy.bars[0]);
 setFan(events,0,'rit');assert.equal(events[0].fan,'rit');
 setFan(events,0,'plain');assert.equal(record(c).musicxml,old.musicxml);
 assert.equal(readRecord(saved).bars[0][0].fan,'accel');
});
test('X01 only one primary fan per explicit uniform group, without cuts or voice crossings',()=>{
 for(const [i,bad] of [[0,{fan:'faster'}],[1,{fan:'rit'}],[1,{r:true}],[1,{cue:true}],
   [1,{beam:'none'}],[1,{inline:{clef:'F'}}],[2,{pair:'start'}],[3,{beam:'continue'}],
   [1,{chord:[{p:30,a:0,fan:'accel'}]}]]){
   const b=row();
   setFan(b,0,'accel');Object.assign(b[i],bad);
   assert.equal(check([b]),false,JSON.stringify(bad));
 }
 const b=row();b[1].d=.5;b[2].d=1.5;
 assert.ok(check([b]));
 assert.throws(()=>setFan(b,0,'rit'));
 assert.throws(()=>setFan(b,1,'accel'));
 assert.ok(!b.some(e=>e.fan||e.manual));
 for(const art of ['fermata','caesura']){
   const cut=row();cut[2].extraArts=[art];
   assert.throws(()=>setFan(cut,0,'accel'),/総休止/);
   assert.ok(!cut.some(e=>e.fan||e.manual));
 }
});
test('X01 split beams diverge and converge on both the preview and printed staves',()=>{
 const c=make(),b=c.bars[0];
 setFan(b,0,'accel');setFan(b,4,'rit');
 for(const printed of [false,true]){
   const drawing=system(c,layout(c,[0],1),-1,-1,printed);
   for(const direction of ['accel','rit']){
     const group=drawing.split('data-fan="'+direction+'"')[1].split('</g>')[0];
     const lines=[...group.matchAll(/d="M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)"/g)];
     assert.equal(lines.length,2);
     assert.equal(lines[0][2]===lines[1][2],direction==='accel');
     assert.equal(lines[0][4]===lines[1][4],direction==='rit');
   }
 }
});
test('X01 TAB-only fan tracks keep both voices visible without covering frets',()=>{
 const c=make(),m=c.measures[0],before=structuredClone(c);
 m.layers={2:newMeasure(row(21),1,'4/4',false).events};
 m.tuning=readTuning('E4 B3 G3 D3 A2 E2');m.staffKind='TAB';
 setFan(m.events,0,'accel');setFan(m.layers[2],0,'rit');
 finishEdit(c,before);
 const copy=readRecord(structuredClone(record(c))),g=layout(copy,[0],1);
 assert.ok(g.fanRows[1]>g.line&&g.fanRows[2]>g.fanRows[1]+15&&g.h>g.fanRows[2]+15);
 for(const printed of [false,true]){
   const svg=system(copy,g,-1,-1,printed);
   assert.equal(svg.match(/data-string=/g).length,16);
   assert.equal(svg.match(/data-fan="accel"/g).length,1);
   assert.equal(svg.match(/data-fan="rit"/g).length,1);
 }
});
test('X01 different fan speeds cannot make a TAB string sound in both voices at once',()=>{
 const c=make(),m=c.measures[0],before=structuredClone(c);
 const melody=row(30),bass=row(31);
 for(let i=0;i<8;i++){
   Object.assign(melody[i],{string:i?2:1,fret:i?5:0});
   Object.assign(bass[i],{string:i?1:2,fret:i?1:6});
 }
 m.events=newMeasure(melody,1,'4/4',false).events;
 m.layers={2:newMeasure(bass,1,'4/4',false).events};
 m.tuning=readTuning('E4 B3 G3 D3 A2 E2');
 finishEdit(c,before);
 const play=()=>ensemblePlan({sheets:[{name:'Guitar',measures:c.measures}],sizes:[8]},0,0);
 assert.equal(play().sounds.length,16);
 setFan(m.events,0,'accel');setFan(m.layers[2],0,'rit');
 assert.throws(play,/第1弦/);
 m.staffKind='TAB';delete m.tuning;
 const imported=readRecord(structuredClone(record(c)));
 const view=system(imported,layout(imported,[0],1),-1,-1,true);
 assert.equal(view.match(/data-fan=/g).length,2);
 assert.throws(play,/第1弦/);
 setFan(m.layers[2],0,'accel');
 assert.equal(play().sounds.length,16);
});
test('X01 repeated acceleration, deceleration, independent voice, click and tie length',()=>{
 const events=row(),low=row(21);
 setFan(events,0,'accel');setFan(events,4,'rit');setFan(low,0,'rit');
 const measure={events,layers:{2:low},repeatStart:true,repeatEnd:2};
 const session={sheets:[{name:'Piano',measures:[measure]}],sizes:[8]};
 const plan=ensemblePlan(session,0,0,undefined,60);
 assert.deepEqual(plan.starts,[0,4]);assert.equal(plan.seconds,8);
 const times=spans=>spans.reduce((arr,x)=>[...arr,arr.at(-1)+x],[0]).slice(0,-1);
 for(const [low,spans] of [[true,[...rit,.5,.5,.5,.5]],[false,[...accel,...rit]]]){
   assert.deepEqual(round(plan.sounds.filter(([,hz])=>(hz<200)===low).map(s=>s[0])),round(times([...spans,...spans])));
 }
 events[0].tie=true;
 const visits=[{index:0,measure}],map=tempoMap(visits,0,1,60);
 assert.deepEqual(round(map.lengths),round([...accel,...rit]));
 assert.deepEqual([0,1,2,3,4].map(map.bars[0]),[0,1,2,3,4]);
 const hold=sustainPlan(visits,map)[0][1];
 assert.ok(Math.abs(hold[0][0]-11/9)<1e-9);assert.equal(hold[1][0],0);
});
test('X01 simultaneous tempo change, tremolo and a caesura at the outer boundary',()=>{
 const events=row();events[0].tremolo=2;events[2].tempo=120;
 setFan(events,0,'accel');
 const low=[{...tone(21,4),art:'caesura'},tone(21,4)];
 const measure={events,layers:{2:low}},visits=[{index:0,measure}];
 const map=tempoMap(visits,0,1,60);
 const local=map.voiceClock[0](events);
 assert.deepEqual(round([0,.25,.5,2,4].map(local)),[0,.25,.5,1.75,2.75]);
 const session={sheets:[{name:'Piano',measures:[measure]}],sizes:[8]};
 const plan=ensemblePlan(session,0,0,undefined,60);
 assert.deepEqual(round(plan.sounds.filter(([,hz])=>hz>200).slice(0,3).map(s=>s[0])),[0,.25,.5]);
 low[0].d=2;low[1].d=6;
 assert.throws(()=>ensemblePlan(session,0,0,undefined,60),/総休止/);
});
test('X01 a nested 5:4 fan retains both boundaries on a tempo curve and across a seek',()=>{
 const b=[tone(30,4),tone(32,4)];
 splitGroup(b,0,3,2);splitGroup(b,1,5,4);
 setCurve(b,'accel');
 const c=createScore({title:'Nested fan',part:'Piano',genre:'',concert:'',bass:false,bars:[b]});
 const measure=c.measures[0],events=measure.events;
 applyRange(c,events.slice(1,6),'beam','join');
 const visits=[0,0].map(index=>({index,measure}));
 const plain=tempoMap(visits,0,2,82,125);
 setFan(events,1,'accel');
 const shaped=tempoMap(visits,0,2,82,125);
 assert.deepEqual(round(tempoMap(visits,1,1,82,125).lengths),round(shaped.lengths.slice(events.length)));
 let a=0,before=0;
 for(const [i,duration] of shaped.lengths.entries()){
   a+=duration;before+=plain.lengths[i];
   if(i%events.length===0||i%events.length>=5)assert.ok(Math.abs(a-before)<1e-10);
 }
 const run=shaped.lengths.slice(1,6);
 assert.ok(run.every((t,i)=>t>0&&(!i||run[i-1]>t)));
 assert.ok(Math.abs(run[0]-2*run[4])<1e-10);
 const copy=readRecord(structuredClone(record(c)));
 const svg=system(copy,layout(copy,[0],1),-1,-1,true);
 assert.equal(svg.match(/data-tuplet=/g).length,2);
 assert.equal(svg.match(/data-fan=/g).length,1);
});
