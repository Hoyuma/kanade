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

import {setCurve,validCurves} from '../app/ramps.mjs';
test('T11 one linear BPM curve across unequal notes, a rest, repeat and a tempo',()=>{
 const a=visit(0,{d:2},{d:6,r:true}),b=visit(1,{d:8}),c=visit(2,{words:'a tempo'});
 const span=[...a.measure.events,...b.measure.events];
 for(const [kind,factor] of [['rit',.8],['accel',1.25]]){
   setCurve(span,kind);
   assert.ok(!validCurves([span.slice(1)]));
   assert.throws(()=>setCurve(span.slice(1),kind));
   const order=[a,b,c,a,b,c],map=tempoMap(order,0,6,60);
   const duration=8*Math.log(factor)/(factor-1);
   assert.ok(Math.abs(map.bars[0](4)+map.bars[1](4)-duration)<1e-9);
   assert.equal(map.lengths[3],1);
   assert.deepEqual(tempoMap(order,4,2,60).lengths,map.lengths.slice(-2));
   setCurve(span,kind);assert.ok(span.every(n=>!n.curve&&!n.curvePhase));
 }
});

test('T11 metered tremolo measures beats rather than elapsed seconds on both staves',()=>{
 for(const curve of ['rit','accel',undefined]){
   const e={...tone(32,8),tremolo:3,curve},other={...tone(27,4),tremolo:3};
   const v=[{index:0,measure:{events:[e],layers:{2:[tone(31,4),other]}}}];
   const map=tempoMap(v,0,1,60),clock=map.bars[0];
   for(const [event,q,n] of [[e,0,32],[other,2,16]]){
     const calls=[];
     scheduleNote((...args)=>calls.push(args),[event],0,clock(q),clock(4)-clock(q),1,.2,null,0,event,undefined,1,clock,q);
     assert.equal(calls.length,n);
     calls.forEach(([t],i)=>assert.ok(Math.abs(t-clock(q+i/8))<1e-8));
   }
 }
});
import {parseGraceText,graceText,putGraces} from '../app/graces.mjs';
test('T11 repeated, chromatic and trailing graces fit inside the principal duration',()=>{
 const e=tone(30);
 putGraces(e,[...parseGraceText('E4/16 F♯4/32 E4/8長',false),...parseGraceText('D4/16',true)]);
 assert.equal(graceText(e,false),'E4/16 F#4/32 E4/8長');
 const attacks=[];scheduleNote((...args)=>attacks.push(args),[e],0,0,1,1,.2,null,0);
 attacks.sort((a,b)=>a[0]-b[0]);
 assert.equal(attacks.length,5);
 assert.deepEqual(attacks.map(([,f])=>Math.round(69+12*Math.log2(f/440))),[64,66,64,64,62]);
 assert.ok(attacks.every(([t,,d],i)=>t+d<=(attacks[i+1]?.[0]??1)+1e-7&&d>0));
 assert.throws(()=>putGraces(e,parseGraceText('D4 '.repeat(9),false)));
 assert.throws(()=>parseGraceText('H4',true));
});

test('T11 grace attacks in a secondary voice use the tempo at their own onset',()=>{
 const n={...tone(30),grace:1,graceType:'16th',longGrace:true};
 const m={events:[tone(31),{...n,metric:'qh'},tone(31,4)],layers:{2:[tone(33),n,tone(34,4)]}};
 const map=tempoMap([{index:0,measure:m}],0,1,60);
 assert.equal(map.beatAt[0](1),map.beats[1]);
 const sounds=[];
 scheduleNote((...args)=>sounds.push(args),m.layers[2],1,1,.5,map.beatAt[0](1),.1,null,0);
 assert.equal(sounds[1][0],1.125);
});

test('T11 tied tremolos keep the written subdivisions and the conductor beat',()=>{
 const row=[{...tone(31),tremolo:3,tie:true},{...tone(31),tremolo:3}];
 const v=[{index:0,measure:{events:row}}],timing=tempoMap(v,0,1,60);
 const plan=sustainPlan(v,timing)[0][1],attacks=[];
 row.forEach((e,i)=>scheduleNote((...args)=>attacks.push(args),row,i,i,1,1,.2,null,0,e,plan[i]));
 assert.deepEqual(attacks.map(a=>a[0]),Array.from({length:16},(_,k)=>k/8));
});

import {playingStyles} from '../app/performance.mjs';
import {validTechniques} from '../app/techniques.mjs';
test('T11 harmonics use the base and partial, not a rounded touch pitch',()=>{
 const a={...tone(33),overtone:'natural',partial:3,tech:'harmonic',fret:0};
 assert.ok(validTechniques([a]));
 const calls=[];scheduleNote((...args)=>calls.push(args),[a],0,0,1,1,.2,null,0);
 assert.equal(calls[0][1],1320);
 assert.ok(!validTechniques([{...a,fret:1}]));
 assert.ok(!validTechniques([{...a,overtone:'artificial'}]));
 assert.ok(!validTechniques([{...tone(33),string:1,delivery:'pull'},{...tone(30),string:2}]));
 assert.ok(!validTechniques([{...tone(33),delivery:'hammer'},tone(32)]));
 assert.ok(validTechniques([{...tone(33),delivery:'slide'},tone(30)]));
});
test('T11 mute changes are restored at repeat entry, and release stays in the selected voice',()=>{
 const events=[{...tone(31),mute:'cup'},tone(33),{...tone(31),words:'senza sord.'}];
 const measures=events.map(e=>({events:[e],layers:{2:[tone(29)]}}));
 const plan=playingStyles([0,1,2,1,2].map(index=>({index,measure:measures[index]})));
 for(const i of [1,3]){
   assert.equal(plan[i].styles.get(events[1]).mute,'cup');
   assert.ok(!plan[i].styles.has(measures[1].layers[2][0]));
 }
 for(const i of [2,4])assert.ok(!plan[i].styles.has(events[2]));
});

import {inlineClicks} from '../app/inline.mjs';
import {tieOK} from '../app/model.mjs';
test('T02 mid-bar conductor change restarts click accents at the current beat',()=>{
 const m={meter:'4/4',events:[tone(33),{...tone(34),inline:{meter:'3/8'}},tone(35),tone(36)]};
 assert.deepEqual(inlineClicks(m),[[0,true],[1,true],[1.5,false],[2,false],[2.5,true],[3,false],[3.5,false]]);
});
test('T11 ties cannot silently cross a harmonic pitch change',()=>{
 const a=tone(31),b={...tone(31),overtone:'natural',partial:3,tech:'harmonic'};
 assert.ok(!tieOK(a,b));
 assert.ok(!tieOK({...tone(30),chord:[a]},b,a));
 for(const [key,x] of [['mute','cup'],['delivery','ghost'],['overtone','natural']])
   assert.ok(!validTechniques([{...b,[key]:[x]}]));
});

import {releaseTails} from '../app/performance.mjs';
import {indexedRoute as audioRoute,playbackSlice as audioSlice} from '../app/route.mjs';
test('T05/T11 pedal release respects pauses past a 128-bar window and repeat jumps',()=>{
 const bars=Array.from({length:130},(_,i)=>({id:'b'+i,events:[tone(30,8)]}));
 bars[127].events[0].pedal='line';
 bars[128].events=[{...tone(31),art:'caesura',tempo:120},tone(31,6)];
 for(const repeat of [false,true]){
   if(repeat){bars[4].repeatStart=true;bars[127].repeatEnd=10000}
   const route=audioRoute(bars),slice=audioSlice(route,0);
   assert.equal(slice.next,128);
   const notes=[[508,440,5.4]];
   releaseTails(notes,[],512,{...slice,route,bpm:60,rate:100});
   assert.equal(notes[0][2],repeat?4:4.5);
 }
});

import {metricBeams} from '../app/beaming.mjs';
test('T03 regroup compound beats after an in-measure meter change',()=>{
 const b=[tone(30),...Array.from({length:6},()=>tone(30,1))];
 b[1].inline={meter:'6/8'};
 assert.deepEqual(metricBeams(b,'4/4').slice(1),['begin','continue','end','begin','continue','end']);
});

import {transposeChord} from '../app/harmony.mjs';
test('T12 chord inversion transposes both roots while preserving quality',()=>{
 assert.equal(transposeChord('C/E',-2),'Bb/D');
 assert.equal(transposeChord('F#m7b5/A',2),'G#m7b5/B');
 assert.equal(transposeChord('Bbmaj7/D',14,8),'Cmaj7/E');
});
test('T11 strings change attack, sustain, contact and restore their arco state on a jump',()=>{
 const events=['arco','pizz.','sul pont.','sul tasto','ord.'].map(words=>({...tone(30),words}));
 const order=[0,1,2,3,4,2,3,4].map(index=>({index,measure:{events:[events[index]]}}));
 const voices=playingStyles(order),played=[];
 for(const [i,{index}] of order.entries()){
   const n=events[index];
   scheduleNote((...args)=>played.push(args),[n],0,0,1,1,.3,null,0,voices[i].styles.get(n)??n);
 }
 assert.deepEqual(played.map(e=>e[2]),[.98,.28,.28,.28,.98,.28,.28,.98]);
 assert.deepEqual(played.map(e=>e[5].contact),[undefined,undefined,'sul pont.','sul tasto',undefined,'sul pont.','sul tasto',undefined]);
});

test('T11 single legacy neighbour and repeated grace pitches agree after transposition',async()=>{
 const {shiftPitch}=await import('../app/engraving.mjs');
 const {parseGraceText,putGraces,graceNotes}=await import('../app/graces.mjs');
 const {midi}=await import('../app/score.mjs');
 const a=tone(28),b=tone(28);
 putGraces(a,parseGraceText('B3',false));putGraces(b,parseGraceText('B3 B3',false));
 shiftPitch([a,b],2);
 assert.deepEqual([a,b].flatMap(graceNotes).map(midi),[61,61,61]);
});

test('T11 a caesura follows both trailing graces, including with another voice sounding',()=>{
 const e={...tone(32),art:'caesura',graces:[34,33].map(p=>({p,a:0,type:'eighth',long:false,after:true}))};
 const visits=[{index:0,measure:{events:[e],layers:{2:[tone(30)]}}}],map=tempoMap(visits,0,1,60);
 const sounds=[],span=map.lengths[0]-map.silences[0](1);
 scheduleNote((...args)=>sounds.push(args),[e],0,0,span,1,.2,null,0,e,sustainPlan(visits,map)[0][1][0]);
 sounds.sort((a,b)=>a[0]-b[0]);cutSilences(sounds,map.rests[0]);
 assert.equal(sounds.length,3);
 assert.ok(sounds.every(([at,,d])=>at+d<=1+1e-8));
 assert.ok(Math.abs(map.lengths[0]-1.5)<1e-12);
});
