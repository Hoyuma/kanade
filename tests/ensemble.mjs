import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore} from '../app/document.mjs';
import {tone,privateNotation} from '../app/score.mjs';
import {setCurve,setHairpin} from '../app/ramps.mjs';
import {ensemblePlan} from '../app/ensemble-play.mjs';
import {ensembleXML} from '../app/ensemble.mjs';
const make=bars=>createScore({part:'Piano',title:'T12',genre:'',concert:'',bass:false,bars});
test('T12 a selected part of a tempo ramp preserves its slope and each metered attack',()=>{
 const s=make([[tone(28,8)],[tone(32,8)]]);
 setCurve(s.bars.flat(),'rit');
 setHairpin(s.bars.flat(),'crescendo');
 s.bars[0][0].tremolo=3;
 const data={sheets:[{name:'Piano',measures:s.measures}],sizes:[8,8]};
 const all=ensemblePlan(data,0,1,data.sheets,60),one=ensemblePlan(data,0,0,data.sheets,60);
 assert.ok(Math.abs(all.starts[1]-one.seconds)<1e-10);
 assert.ok(Math.abs(one.sounds[8][0]-Math.log1p(-.025)/-.025)<1e-10);
 assert.ok(one.sounds[8][3]>one.sounds[0][3]);
});
test('T12 the first attack of a secondary voice cannot inherit a later dynamic',()=>{
 const s=make([[tone(28,2),{...tone(29,6),dyn:'ppp'}]]);
 s.measures[0].layers={2:[tone(35,8)]};
 const data={sheets:[{name:'Piano',measures:s.measures}],sizes:[8]};
 const plan=ensemblePlan(data,0,0);
 assert.deepEqual(plan.sounds.map(item=>item[3]),[.16,.16,.045]);
});
test('T12 unchanged decoded UTF-16 score needs a matching UTF-8 declaration on XML export',()=>{
 const raw='<?xml version="1.0" encoding="UTF-16"?><score-partwise/>';
 assert.equal(ensembleXML({raw,changes:new Set()}),raw.replace('UTF-16','UTF-8'));
});
test('T12 instrument changes also affect concurrent voices and later bars',()=>{
 const s=make([[tone(28,2),{...tone(29,6),soundName:'フルート'}],[tone(30,8)]]);
 s.measures[0].layers={2:[tone(35,2),tone(33,6)]};
 const data={sheets:[{name:'Piano',measures:s.measures}],sizes:[8,8]};
 const names=first=>ensemblePlan(data,first,1).sounds.map(item=>item[4].name);
 assert.deepEqual(names(0),['ピアノ','ピアノ','フルート','フルート','フルート']);
 assert.deepEqual(names(1),['フルート']);
});
test('T12 do not translate incomplete extensions into a Studio copy',()=>{
 for(const details of [{curve:null},{curvePhase:'start'}])assert.equal(privateNotation('kanade/1 '+JSON.stringify(details)),false);
});

const group=(size=3)=>({
 sizes:Array(size).fill(8),
 sheets:['Piano','Flute'].map((name,part)=>({name,
   measures:make(Array.from({length:size},(_,j)=>[tone(28+part*7+j%7,8)])).measures}))
});
test('T08/T12 repeat entry restores tempo, dynamics and timbre while releasing pedal before the backward edge',()=>{
 const s=group(),[top,other]=s.sheets;
 top.measures[0].repeatStart=true;top.measures[1].repeatEnd=2;
 Object.assign(other.measures[1].events[0],{tempo:120,dyn:'ppp',soundName:'ピアノ',pedal:'line'});
 const plan=ensemblePlan(s,0,2,[other],60);
 assert.deepEqual(plan.starts,[0,4,6,10,12]);
 assert.deepEqual(plan.order.map(v=>v.index),[0,1,0,1,2]);
 assert.deepEqual(plan.sounds.map(n=>[Math.round(n[1]),n[3],n[4].name]),[
   [523,.16,'フルート'],[587,.045,'ピアノ'],[523,.16,'フルート'],[587,.045,'ピアノ'],[659,.045,'ピアノ']]);
 assert.equal(plan.sounds[1][2],2);
 assert.ok(plan.sounds[3][2]>2);
 const second=ensemblePlan(s,0,2,[other],60,{occurrence:2,rate:200});
 assert.deepEqual(second.starts,[0,2,3]);
 assert.equal(second.sounds[0][3],.16);
});
test('T08/T12 one shared itinerary even when only one part supplies the endings or D.S. al Fine',()=>{
 const s=group(4),[a,b]=s.sheets;
 a.measures[0].repeatStart=true;
 Object.assign(a.measures[1],{repeatEnd:2,endingStart:'1',endingStop:'1'});
 Object.assign(a.measures[2],{endingStart:'2',endingStop:'2'});
 const pitch=opts=>ensemblePlan(s,0,3,[b],60,opts).sounds.map(n=>Math.round(n[1]));
 assert.deepEqual(pitch(),[523,587,523,659,698]);
 assert.deepEqual(pitch({written:true}),[523,587,659,698]);
 b.measures[1].repeatEnd=3;
 assert.throws(()=>pitch(),/第2小節.*回数/);
 delete b.measures[1].repeatEnd;
 Object.assign(a.measures[1],{endingStart:'',endingStop:''});
 assert.throws(()=>pitch(),/番括弧/);
 const j=group(4);
 j.sheets[0].measures[1].signs={segno:'S'};
 j.sheets[0].measures[2].signs={fine:'yes'};
 Object.assign(j.sheets[0].measures[3],{signs:{dalsegno:'S'},jumpMode:'fine'});
 const result=ensemblePlan(j,0,3,[j.sheets[1]],60);
 assert.deepEqual(result.sounds.map(n=>Math.round(n[1])),[523,587,659,698,587,659]);
 j.sheets[1].measures[3].signs={dalsegno:'T'};
 assert.throws(()=>ensemblePlan(j,0,3),/第4小節.*移動先/);
});
test('T08/T12 large repeat uses bounded windows and protects ties on all staves',()=>{
 const s=group(2),[a,b]=s.sheets;
 a.measures[0].repeatStart=true;a.measures[1].repeatEnd=10000;
 b.measures[0].events[0].tie=true;b.measures[1].events[0].p=35;
 const flow=ensemblePlan(s,0,1,[b],60);
 assert.equal(flow.total,20000);
 assert.ok(flow.order.length<=129);
 assert.equal(flow.sounds.length*2,flow.order.length);
 assert.equal(flow.sounds[0][2],8*.98);
 assert.equal(flow.more().order[0].pass,65);
 const tail=ensemblePlan(s,0,1,[b],60,{occurrence:10000});
 assert.equal(tail.more,null);assert.equal(tail.sounds.length,1);
 b.measures[1].events[0].tempo=120;a.measures[1].events[0].tempo=60;
 assert.throws(()=>ensemblePlan(s,0,1,[a]),/第2小節.*速度/);
});
test('T12 inline clef, key and time changes reserve a common attack column and real hit location',async()=>{
 const {ensembleGraphic}=await import('../app/ensemble-view.mjs');
 const piece=make([[30,31,32,33].map(p=>tone(p,2))]);
 piece.bars[0][1].inline={clef:'F',fifths:-3,meter:'3/8'};
 const sheet={name:'Piano',p:0,staff:'1',measures:piece.measures,bars:piece.bars,meters:piece.meters,clefs:piece.clefs};
 const records=piece.bars[0].map((n,j)=>({n,t:n,serial:j,sheet,onset:[j,1],display:'1'}));
 const svg=ensembleGraphic({byBar:[records],sheets:[sheet],changes:new Set()},0,1);
 const hits=[...svg.matchAll(/data-pick="\d+" cx="([\d.]+)" cy="([\d.]+)"/g)];
 const heads=[...svg.matchAll(/<ellipse cx="[\d.]+" cy="([\d.]+)"/g)];
 assert.equal(+hits[1][2],+heads[1][1]+5);
 assert.ok(hits[1][1]-hits[0][1]>135);
});
test('T08/T12 a pedal tail cannot sound across a caesura on another staff beyond the buffer',()=>{
 const s=group(129),[a,b]=s.sheets;
 for(const sheet of s.sheets)for(const m of sheet.measures)m.events[0].p=28;
 a.measures[127].events[0].pedal='line';
 b.measures[128].events=[{...tone(35,2),art:'caesura'},tone(36,6)];
 const full=ensemblePlan(s,0,128,[a],60);
 const partial=ensemblePlan(s,127,128,[a],60);
 assert.equal(full.sounds.at(-1)[0],508);
 assert.equal(full.sounds.at(-1)[2],5);
 assert.equal(partial.sounds[0][2],5);
});
