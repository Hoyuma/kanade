import test from 'node:test';
import assert from 'node:assert/strict';
import {tone,changeLength,xml} from '../app/score.mjs';
import {splitGroup,styleGroup,regroup,collapseGroup,levels,total,length,nestedValid,checkGroupEdits} from '../app/rhythm.mjs';
import {createScore,record,readRecord,newMeasure} from '../app/document.mjs';
import {system,layout} from '../app/system.mjs';
import {tempoMap} from '../app/tempo.mjs';
import {sustainPlan,scheduleNote} from '../app/performance.mjs';
import {addTriplet} from '../app/model.mjs';
import {symbols} from '../app/notation-identity.mjs';

const score=bar=>createScore({title:'T02',part:'Violin',bass:false,genre:'',concert:'',bars:[bar]});
const above=['yes','both','above',2],below=['yes','actual','below',1.5];

test('T02 hold marks are not repeated and replacing manual notes requires specific consent',()=>{
 const bar=[tone(34,8)];
 for(const mark of ['caesura','breath-mark','fermata']){
   bar[0].extraArts=[mark];
   assert.throws(()=>splitGroup(bar,0,3,2),/休止記号/);
   assert.throws(()=>addTriplet(bar,0),/休止記号/);
   assert.equal(bar.length,1);
 }
 delete bar[0].extraArts;
 splitGroup(bar,0,5,4);
 bar[1].manual=true;
 const before=structuredClone(bar);
 assert.throws(()=>changeLength([bar],0,0,4),/音価・連符/);
 assert.throws(()=>changeLength([bar],0,0,4,'4/4',removed=>{assert.deepEqual(removed,[before[1]]);return false}),/取り消/);
 assert.deepEqual(bar,before);
 changeLength([bar],0,0,4,'4/4',removed=>removed.length===1&&removed[0].manual);
 assert.equal(bar.length,4);assert.deepEqual(total(bar),[4,1]);
});

test('T02 splitting a speed ramp cannot multiply tempo changes',()=>{
 const bar=[{...tone(30,4),curve:'rit'},tone(31,4)];
 const before=structuredClone(bar);
 for(const apply of [()=>addTriplet(bar,0),()=>splitGroup(bar,0,3,2),()=>splitGroup(bar,0,14,16),()=>regroup(bar,0,3,2,above,[0,1])]){
   assert.throws(apply,/速度変化/);
   assert.deepEqual(bar,before);
   const clock=tempoMap([{index:0,measure:{events:bar}}],0,1,120);
   assert.equal(60/clock.beats[1],96);
 }
});

test('T02 legacy v3 missing outer stop stays readable, no new broken group may be created',()=>{
 const bar=[tone(30,8)];
 splitGroup(bar,0,5,4);
 const current=score(bar),stored=record(current);
 const legacy=structuredClone(stored);
 delete legacy.measures[0].events.at(-1).groupStop;
 legacy.musicxml=legacy.musicxml.replace('<notations><tuplet type="stop"/></notations>','');
 const opened=readRecord(structuredClone(legacy));
 assert.equal(xml(opened),legacy.musicxml);
 assert.throws(()=>checkGroupEdits(opened.measures,current.measures),/端点/);
 opened.bars[0][0].p++;
 checkGroupEdits(opened.measures,legacy.measures);
 assert.ok(!opened.bars[0].at(-1).groupStop);
});

test('T02 four levels, mixed durations, exact end and sounding chord after storage',()=>{
 const bar=[{...tone(32,8),chord:[{p:34,a:1}]}];
 splitGroup(bar,0,5,4,above);
 for(let i=1;i<4;i++)splitGroup(bar,i,3,2,i===2?below:above);
 changeLength([bar],0,4,.125);
 assert.deepEqual(length(bar[3]),[4,135]);
 assert.deepEqual(length(bar[4]),[2,135]);
 assert.ok(bar[5].r);
 assert.deepEqual(total(bar),[4,1]);
 bar[3].chord[0].tie=true;
 const c=readRecord(structuredClone(record(score(bar))));
 const visits=[{index:0,measure:c.measures[0]}],clock=tempoMap(visits,0,1,60);
 const plan=sustainPlan(visits,clock)[0][1];
 assert.ok(Math.abs(plan[3][1]-6/135)<1e-12);
 assert.equal(plan[4][1],0);
 const sound=[];
 let t=0;
 for(const [i,d] of clock.lengths.entries()){
   scheduleNote((...args)=>sound.push(args),c.bars[0],i,t,d,1,.2,'violin',0,c.bars[0][i],plan[i]);
   t+=d;
 }
 assert.ok(Math.abs(t-4)<1e-12);
 assert.equal(sound.length,2*(bar.length-1)-1);
 assert.ok(sound.every(([start,hz,len])=>start>=0&&start<4&&hz>0&&len>0));
 assert.equal(xml(c).match(/<tuplet type="start"/g).length,4);
 const geometry=layout(c,[0],1),svg=system(c,geometry,-1,-1);
 assert.equal(svg.match(/data-tuplet=/g).length,4);
 assert.match(svg,/data-tuplet="1-2"[^]*?stroke-width="1.5"[^]*?>3<\/text>/);
 for(let i=1;i<bar.length;i++)assert.ok(geometry.notes[i].x-geometry.notes[i-1].x>=24);
});

test('T02 mixed range and redivision keep every attack, move endpoints, and preview collapse without mutation',()=>{
 const bar=[tone(30,2),tone(31,1),tone(34,1,true),tone(35,4)];
 const tail=bar.at(-1);
 regroup(bar,1,5,4,above,[0,2]);
 assert.deepEqual(bar.map(e=>e.d),[2,1,1,1,4]);
 assert.ok(bar[3].r&&bar[3].groupStop);
 regroup(bar,2,7,4,below);
 assert.deepEqual(bar.map(e=>e.d),[2,1,1,1,1,1,4]);
 assert.equal(bar[0].p,30);assert.equal(bar[1].p,31);
 assert.ok(bar[5].groupStop&&bar.slice(2,6).every(e=>e.r));
 assert.equal(bar.at(-1),tail);
 const original=structuredClone(bar);
 const {a,z,value}=collapseGroup(bar,2);
 assert.deepEqual(bar,original);
 assert.deepEqual([a,z,value.d],[0,5,4]);
 assert.ok(!value.ratio&&!value.tupletStyles);
 bar.splice(a,z-a+1,value);
 assert.deepEqual(total(bar),[4,1]);
});

test('T02 first and final nested boundaries, legacy triplet, four voices and static export',()=>{
 const bar=[tone(30,8)];
 addTriplet(bar,0);
 splitGroup(bar,2,3,2);
 splitGroup(bar,4,5,4);
 splitGroup(bar,8,3,2);
 splitGroup(bar,0,3,2);
 styleGroup(bar,5,0,below);
 styleGroup(bar,10,2,['no','none','above',1]);
 const saved=structuredClone(bar);
 const {a,z,value}=collapseGroup(bar,11);
 bar.splice(a,z-a+1,value);
 assert.deepEqual(total(bar),[4,1]);
 assert.ok(bar.at(-1).groupStop&&bar.at(-1).innerStop&&bar.at(-1).tupletLayers[0][3]);
 assert.notDeepEqual(symbols(saved[0]),symbols({...saved[0],tupletStyles:undefined}));
 const c=score(bar);
 c.measures[0].layers=Object.fromEntries([2,3,4].map(v=>[v,newMeasure(saved,1,'4/4',false).events]));
 const g=layout(c,[0],1),svg=system(c,g,-1,-1,true);
 assert.ok(svg.includes('data-tuplet="4-3"')&&svg.includes('data-tuplet="2-2"></g>'));
 assert.equal(svg.match(/data-tuplet=/g).length,19);
 assert.equal(xml(c).match(/<tuplet type="start"/g).length,19);
 assert.ok(!svg.includes('NaN'));
});

test('T02 reject interrupted groups, invalid placement, ties and excessive depth atomically',()=>{
 const bar=[tone(31,8)];
 for(let i=0;i<8;i++)splitGroup(bar,0,2,2);
 assert.equal(levels(bar[0]).length,8);
 assert.deepEqual(total(bar),[4,1]);
 bar[0].tie=true;
 const before=structuredClone(bar);
 for(const attempt of [
   ()=>splitGroup(bar,0,2,2),
   ()=>regroup(bar,0,3,2,above,[0,2]),
   ()=>changeLength([bar],0,0,.015625),
   ()=>collapseGroup(bar,1),
   ()=>styleGroup(bar,0,6,['no','hidden','auto',1]),
   ()=>styleGroup(bar,0,7,['yes','actual','above',Infinity]),
 ]){assert.throws(attempt);assert.deepEqual(bar,before)}
 delete bar[0].tie;
 assert.throws(()=>splitGroup(bar,0,2,2),/8段/);
 const bad=structuredClone(bar);bad[1].tupletLayers[5][3]=false;
 assert.ok(!nestedValid(bad));
 assert.ok(!nestedValid(bar.slice(1))&&!nestedValid(bar.slice(0,-1)));
 assert.equal(nestedValid(bar),true);
});
