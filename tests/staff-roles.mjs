import test from 'node:test';
import assert from 'node:assert/strict';
import {tone} from '../app/score.mjs';
import {ensemblePlan} from '../app/ensemble-play.mjs';
import {replacementTargets,arrangeParts} from '../app/staff-roles.mjs';
const staff=(p,staff,kind,start)=>{
 const roles=typeof kind==='string'?Array(3).fill(kind):kind;
 return {p,staff,name:'Piano',roles,measures:roles.map((_,i)=>({meter:'4/4',events:[tone(start+i,8)]}))};
};
const session=(...sheets)=>({sheets,sizes:[8,8,8]});
const pitches=plan=>plan.sounds.map(([,hz])=>Math.round(69+12*Math.log2(hz/440)));
const play=(s,replacements=[],active)=>ensemblePlan(s,0,2,active,60,{replacements});

test('X02 only the chosen ossia replaces its matching staff, including on a jump',()=>{
 const right=staff(0,'1','regular',28),left=staff(0,'2','regular',21);
 const substitute=staff(0,'3','ossia',35),extra=staff(1,'1','regular',14);
 const data=session(right,left,substitute,extra);
 assert.deepEqual(replacementTargets(data.sheets,substitute),[right,left]);
 substitute.measures[0].events[0].r=true;
 right.measures[0].repeatStart=true;right.measures[1].repeatEnd=2;
 right.measures[1].events[0].tempo=120;
 const before=structuredClone(data);
 assert.deepEqual(pitches(play(data,[],[right])),[60,62,60,62,64]);
 const plan=play(data,[[substitute,right]],[right]);
 assert.deepEqual(pitches(plan),[60,74,60,74,76]);
 assert.deepEqual(plan.starts,[0,4,6,10,12]);
 assert.deepEqual(pitches(play(data,[[substitute,left]],[right,left])),[60,48,62,74,60,48,62,74,64,76]);
 assert.deepEqual(data,before);
});
test('X02 changing staff purpose on barlines never silently doubles the principal',()=>{
 const a=staff(0,'1','regular',28),b=staff(0,'2',['ossia','regular','editorial'],35);
 const s=session(a,b);
 assert.deepEqual(pitches(play(s)),[60,62,74,64]);
 assert.deepEqual(pitches(play(s,[[b,a]])),[72,62,74,76]);
 b.roles=['alternate','cue','alternate'];
 assert.deepEqual(pitches(play(s)),[60,62,64]);
 assert.throws(()=>play(s,[],[a,b]),/参照用/);
 assert.throws(()=>play(s,[[b,a]]),/通常譜/);
});
test('X02 ambiguous destinations, competing instructions and broken tie boundaries are held',()=>{
 const a=staff(0,'1','regular',28),s=staff(0,'2','ossia',35);
 const e=staff(0,'3','editorial',21),other=staff(1,'1','regular',14);
 const data=session(a,s,e,other);
 assert.throws(()=>play(data,[[s,other]]),/同じパート/);
 assert.throws(()=>play(data,[[s,a]],[other]),/再生対象/);
 assert.throws(()=>play(data,[[s,a],[e,a]]),/重複/);
 assert.throws(()=>play(data,[[s,a],[s,a]]),/同じパート/);
 e.measures.forEach(m=>m.events[0].r=true);
 assert.throws(()=>play(data,[[e,a]]),/音があり/);
 s.measures[1].events[0].tempo=80;
 assert.throws(()=>play(data,[[s,a]]),/速度/);
 delete s.measures[1].events[0].tempo;s.measures[2].repeatEnd=2;
 assert.throws(()=>play(data,[[s,a]]),/反復/);
 delete s.measures[2].repeatEnd;
 s.measures[1].events[0].r=true;a.measures[0].events[0].tie=true;
 assert.throws(()=>play(data,[[s,a]]),/接続線/);
});
test('X02 ten thousand passes share a single three-measure substitution',()=>{
 const a=staff(0,'1','regular',28),s=staff(0,'2','ossia',35),data=session(a,s);
 const {active}=arrangeParts(data,[a],[[s,a]]);
 assert.equal(active.length,1);
 assert.equal(active[0].measures[1],s.measures[1]);
 a.measures[0].repeatStart=true;a.measures[2].repeatEnd=10000;
 const plan=ensemblePlan(data,0,2,[a],60,{occurrence:10000,replacements:[[s,a]]});
 assert.deepEqual(pitches(plan),[72,74,76]);
 assert.equal(plan.seconds,12);
});
test('X02 an ossia never transfers pizzicato, dynamics, sound or a pedal to another staff',()=>{
 const main=staff(0,'1','regular',28),alt=staff(0,'2','ossia',35),second=staff(1,'1','regular',14);
 alt.measures[0].events[0].r=alt.measures[2].events[0].r=true;
 const data=session(main,alt,second),replacements=[[alt,main]];
 const n=alt.measures[1].events[0];
 Object.assign(n,{words:'pizz.',dyn:'ppp',soundName:'フルート'});
 const expected=play(data,[],[main]),result=play(data,replacements,[main]);
 assert.equal(result.sounds[1][2],1.12);
 assert.equal(result.sounds[1][3],.045);
 assert.equal(result.sounds[1][4].name,'フルート');
 assert.deepEqual(result.sounds[2],expected.sounds[2]);
 Object.assign(main.measures[1].events[0],{dyn:'f',soundName:'ヴァイオリン'});
 assert.deepEqual(ensemblePlan(data,2,2,[main],60,{replacements}).sounds,ensemblePlan(data,2,2,[main],60).sounds);
 delete n.words;
 n.pedal=second.measures[1].events[0].pedal='line';
 const both=play(data,replacements);
 assert.deepEqual(both.sounds.filter(s=>s[0]===4).map(s=>s[2]),[4,5.4]);
});
test('X02 damp an ossia pedal on the boundary between audio buffers',()=>{
 const main=staff(0,'1','regular',28),alt=staff(0,'2','ossia',35);
 for(const sheet of [main,alt]){
   sheet.roles=Array(129).fill(sheet.roles[0]);
   sheet.measures=sheet.roles.map(()=>({meter:'4/4',events:[tone(sheet===main?28:35,8)]}));
 }
 alt.measures[127].events[0].pedal='line';
 alt.measures[128].events[0].r=true;
 const plan=ensemblePlan({sheets:[main,alt],sizes:Array(129).fill(8)},0,128,[main],60,{replacements:[[alt,main]]});
 assert.equal(plan.sounds.at(-1)[2],4);
 assert.deepEqual(pitches(plan.more()),[60]);
});
