import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changeLength} from '../app/score.mjs';
import {createScore,finishEdit,validate} from '../app/document.mjs';
import {restFill,meterLength,sum} from '../app/model.mjs';
import {notePoint,timeAxis} from '../app/alignment.mjs';
import {layout} from '../app/system.mjs';

const n=(p,d,x={})=>({p,d,r:false,a:0,art:'',dyn:'',finger:'',...x}),z=(d,x)=>n(30,d,{r:true,...x});
const song=(bar,meter)=>createScore({title:'S',part:'p',genre:'g',concert:'c',bass:false,bars:[bar,[z(meterLength(meter))]],meters:[meter,meter]});
const lengths=b=>b.map(e=>e.d).join(' ');
function shorten(c,d,j=0){const before=structuredClone({measures:c.measures,notes:c.notes,bass:c.bass});changeLength(c.bars,0,j,d,c.meters[0]);finishEdit(c,before);return validate(c)}

test('A shortened whole rest is followed by rests that keep the beat',()=>{
 for(const [meter,d,want] of [['2/2',1,'1 1 2 4'],['4/4',.5,'0.5 0.5 1 2 4'],['3/4',1,'1 1 2 2'],['2/4',1,'1 1 2'],['6/8',1,'1 1 1 3'],['3/8',.5,'0.5 0.5 1 1'],['3+2/8',1,'1 1 1 2']])
   assert.equal(lengths(shorten(song([z(meterLength(meter))],meter),d).bars[0]),want,meter+' '+d);
});
test('Every remainder of common metres is filled exactly, whole bars stay one rest',()=>{
 for(const meter of ['2/2','4/4','3/4','2/4','3/2','6/8','9/8','12/8','3/8','5/8','7/8','3+2+2/8']){
   const size=meterLength(meter);
   for(let at=0;at<size;at+=.25){
     const rests=restFill(size-at,30,meter,at);
     assert.ok(Math.abs(sum(rests)-(size-at))<1e-9,meter+' '+at);
     let pos=at;for(const r of rests){if([8,4,2,1,.5,.25].includes(r.d)&&!/^(6|9|12)\/8|\+/.test(meter)&&at)assert.ok(Number.isInteger(pos/r.d),meter+' '+at+': '+lengths(rests));pos+=r.d}
   }
 }
 assert.equal(lengths(restFill(8,30,'4/4')),'8');assert.equal(lengths(restFill(6,30,'3/4')),'6');
});
test('A length past the bar line is refused and changes nothing',()=>{
 const c=song([n(30,2),n(31,2),z(4)],'4/4'),was=JSON.stringify(c.bars[0]);
 assert.throws(()=>changeLength(c.bars,0,2,8,'4/4'),/小節末を越える/);assert.equal(JSON.stringify(c.bars[0]),was);
});
test('Added rests are not squeezed behind a position learned from the scan',()=>{
 for(const u of [.95,.5]){
   const c=shorten(song([z(4,{u})],'2/4'),1),at=c.bars[0].map((_,j)=>notePoint(c.bars[0],j,false).u);
   assert.ok(at[0]<.25&&at.every((x,j)=>!j||x-at[j-1]>.1),u+' '+at);
 }
 // A bar saved by an older version is drawn apart as well.
 const old=song([z(1,{u:.95}),z(1),z(2)],'2/4'),xs=layout(old,[0],1).notes.map(p=>p.x);
 assert.ok(xs[1]-xs[0]>25&&xs[2]-xs[1]>25,String(xs));
 // Good positions are kept.
 const good=[n(30,2,{u:.1}),n(31,2,{u:.3}),n(32,4,{u:.7})];
 assert.deepEqual(good.map((_,j)=>notePoint(good,j,false).u),[.1,.3,.7]);
});
test('Notes of all voices that sound together stand together',()=>{
 const bar=[n(30,2,{u:.3}),n(31,2,{u:.5}),n(32,4,{u:.7})],axis=timeAxis(bar);
 assert.deepEqual([0,2,4].map(axis),[.3,.5,.7]);assert.ok(axis(6)>.7&&axis(6)<1);
 const c=song(bar,'4/4');c.measures[0].layers={2:[n(28,4,{id:'n-a'}),n(27,4,{id:'n-b'})]};validate(c);
 const g=layout(c,[0],1);assert.ok(g.notes[0].x<g.notes[1].x&&g.notes[1].x<g.notes[2].x);
});
