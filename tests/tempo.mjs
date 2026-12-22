import test from 'node:test';
import assert from 'node:assert/strict';
import {tempoMap} from '../app/tempo.mjs';
import {catalogOp,validExpression} from '../app/expression.mjs';

const visit=(index,...events)=>({index,measure:{events:events.map(n=>({d:2,...n}))}});
test('T11 one conductor clock for held notes, click positions and secondary voices',()=>{
 const order=[visit(0,{tempo:60},{metric:'qh'},{},{metric:'hq'})];
 const score=tempoMap(order,0,1,90);
 assert.deepEqual(score.lengths,[1,.5,.5,1]);
 assert.deepEqual([0,1,1.5,2,3,4].map(score.bars[0]),[0,1,1.25,1.5,2,3]);
 assert.deepEqual(tempoMap(order,0,1,90,50).lengths,[2,1,1,2]);
});
test('T05/T11 starting at a later visit restores tempo without compounding repeated changes',()=>{
 const a=visit(0,{tempo:60}),b=visit(1,{metric:'qd'}),c=visit(2,{}),d=visit(3,{words:'Tempo I'});
 const all=[a,b,c,b,c,d];
 assert.deepEqual(tempoMap(all,0,6,90).lengths,[1,2/3,2/3,2/3,2/3,1]);
 assert.deepEqual(tempoMap(all,4,2,90).lengths,[2/3,1]);
 assert.deepEqual(tempoMap([visit(0,{tempo:60},{tempo:120},{words:'a tempo'})],0,1,90).lengths,[1,.5,1]);
});
test('T11 refuse conflicting tempo requests and unbounded speeds',()=>{
 assert.equal(validExpression({metric:'qd',tempo:60}),false);
 assert.equal(validExpression({metric:'qq'}),false);
 assert.equal(catalogOp({name:'拍の置き換え 付点 4 分 = 4 分'}),'metric:dq');
 assert.throws(()=>tempoMap([visit(0,{tempo:330},{metric:'qh'},{metric:'qh'})],0,1,90),/再生範囲/);
 assert.throws(()=>tempoMap([],0,0,90,0),/練習倍率/);
});

import {sustainPlan,scheduleNote} from '../app/performance.mjs';
import {tone} from '../app/score.mjs';
test('T11 tempo text, explicit priority, independent practice rate, holds and silent caesura',()=>{
 const order=[visit(0,{words:'Allegro'},{words:'Largo',tempo:60},{words:'Tempo I'})];
 assert.deepEqual(tempoMap(order,0,1,100,50).lengths,[120/132,2,120/132]);
 for(const [shape,hold] of [['square',1],['angled',.25],[undefined,.5]]){
   const mark={...tone(32),art:'fermata',fermataShape:shape,extraArts:['caesura']};
   const m={events:[mark,tone(31)],layers:{2:[{...mark},tone(30)]}};
   const v=[{index:0,measure:m}];
   const map=tempoMap(v,0,1,60),plan=sustainPlan(v,map)[0];
   assert.ok(Math.abs(map.bars[0](1)-1.5-hold)<1e-7);
   for(const voice of [1,2])assert.ok(Math.abs(plan[voice][0][0]-1-hold)<1e-7);
   assert.equal(map.bars[0](.5),.5);
   assert.ok(Math.abs(map.lengths[1]-1)<1e-7);
 }
});
test('T11 turn and mordent directions, detached legato and breath release',()=>{
 const play=art=>{
   const calls=[];scheduleNote((...args)=>calls.push(args),[{...tone(33),art}],0,0,1,1,.2,null,0);
   return calls;
 };
 assert.ok(play('turn')[0][1]>440&&play('inverted-turn')[0][1]<440);
 assert.ok(play('mordent')[1][1]<440&&play('inverted-mordent')[1][1]>440);
 assert.ok(play('breath-mark')[0][2]<.9&&play('detached-legato')[0][2]<.9);
});

import {cutSilences} from '../app/performance.mjs';
test('T11 another voice cuts a pedalled long note and a tied continuation reattacks',()=>{
 const held={...tone(30,8),pedal:'line'};
 const m={events:[held],layers:{2:[{...tone(31),tie:true,art:'caesura'},tone(31),tone(32,4)]}};
 const v=[{index:0,measure:m}],timing=tempoMap(v,0,1,60),plan=sustainPlan(v,timing)[0];
 assert.equal(plan[2][1][0],1);
 const sounds=[];
 scheduleNote((...args)=>sounds.push(args),m.events,0,0,timing.lengths[0],1,.2,null,0,held,plan[1][0]);
 sounds.push([1.25,440,1],[1.5,440,1]);
 cutSilences(sounds,timing.rests[0]);
 assert.equal(sounds.length,2);assert.ok(Math.abs(sounds[0][2]-1)<1e-8);
 assert.equal(sounds[1][0],1.5);
});

test('T11 caesura inside a sustained note in another voice resets the outgoing tie',()=>{
 const m={events:[{...tone(30,4),tie:true},tone(30,4)],layers:{2:[{...tone(31),art:'caesura'},tone(32),tone(33,4)]}};
 const visits=[{index:0,measure:m}],t=tempoMap(visits,0,1,60),plan=sustainPlan(visits,t)[0][1];
 assert.deepEqual(t.rests[0].map(pair=>pair.map(x=>Math.round(x*1e9))),[[1e9,1.5e9]]);
 const attacks=[];
 m.events.forEach((e,i)=>scheduleNote((...args)=>attacks.push(args),m.events,i,t.bars[0](2*i),2,1,.2,null,0,e,plan[i]));
 cutSilences(attacks,t.rests[0]);
 assert.deepEqual(attacks.map(([s,,d])=>[Math.round(s*1e9),Math.round(d*1e9)]),[[0,1e9],[2.5e9,1.96e9]]);
});

import {setHairpin,hairpinSteps,validHairpins} from '../app/ramps.mjs';
test('T11 opposite multi-measure hairpins restart at repeat entry, even on random seek',()=>{
 const measures=Array.from({length:3},()=>({events:[tone(30,8)],layers:{2:[tone(28,4),tone(26,4)]}}));
 const top=measures.flatMap(m=>m.events),low=measures.flatMap(m=>m.layers[2]);
 setHairpin(top.slice(0,2),'crescendo');setHairpin(low.slice(0,4),'diminuendo');
 assert.throws(()=>setHairpin(low.slice(1,3),'crescendo'));
 assert.ok(!validHairpins([top.slice(0,1)]));
 const steps=hairpinSteps(measures,n=>n.d);
 const all=[0,1,2,0,1,2].map(index=>({index,measure:measures[index]}));
 const t=tempoMap(all,0,6,60,100,steps);
 assert.deepEqual(t.dynamics.slice(0,3),t.dynamics.slice(3));
 assert.deepEqual(t.dynamics.slice(4),tempoMap(all,4,2,60,100,steps).dynamics);
 assert.ok(Math.abs(t.dynamics[2][0]-.24)<1e-8);
 assert.ok(Math.abs(t.dynamics[2][1]-.16/1.5)<1e-8);
 const calls=[];
 scheduleNote((...args)=>calls.push(args),top,0,0,4,1,.16,null,0,top[0],undefined,steps.get(top[0]));
 assert.equal(calls[0][5].levelRatio,Math.sqrt(1.5));
 setHairpin(top.slice(0,2),'crescendo');assert.ok(top.every(n=>!n.wedge&&!n.wedgePhase));
});
test('T01 even tremolo groups keep alternating through a tempo change',()=>{
 const b=['start','stop'].map((pair,i)=>({...tone(28+i,4),pair,ratio:[2,1],tremolo:2}));
 const sounds=[];
 for(let i=0;i<2;i++)scheduleNote((...args)=>sounds.push(args),b,i,i,i?.75:1,1,.2,null,0);
 assert.equal(sounds.length,8);
 assert.ok(sounds[0][1]!==sounds[1][1]&&sounds.every((s,i)=>s[1]===sounds[i%2][1]));
});
