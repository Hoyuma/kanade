import test from 'node:test';
import assert from 'node:assert/strict';
import {tone} from '../app/score.mjs';
import {spans,alterations} from '../app/model.mjs';
import {memberChain,changeMember} from '../app/member-pitch.mjs';

function fixture(){
 const left={...tone(28,8),chord:[{p:32,a:0,tie:true,id:'g1'}]};
 const middle={...tone(32,8),id:'g2',tie:true,chord:[{p:37,a:0}]};
 const right={...tone(34,8),chord:[{p:32,a:0,id:'g3'}]};
 return [[left],[middle],[right]];
}
test('T04 member pitch follows a tie between reordered chords in both directions',()=>{
 for(const index of [0,1,2])for(const a of alterations){
   const rows=fixture(),cur=rows[index][0],member=index===1?0:1;
   const chain=memberChain(rows,cur,member);
   assert.deepEqual(chain.map(x=>x.t.id),['g1','g2','g3']);
   changeMember(rows,cur,member,31,a,true);
   assert.ok(chain.every(({n,t})=>t.p===31&&t.a===a&&n.manual));
   assert.deepEqual([rows[0][0].p,rows[1][0].chord[0].p,rows[2][0].p],[28,37,34]);
   assert.equal(spans(rows).length,2);
 }
});
test('T04 rejects a partial chain or a collision at any remote endpoint before changing a note',()=>{
 const rows=fixture(),before=structuredClone(rows);
 for(const args of [[34,0,true],[28,0,true],[37,0,true],[30,.5,false],[30,.1,true],[57,0,true]]){
   assert.throws(()=>changeMember(rows,rows[1][0],0,...args));
   assert.deepEqual(rows,before);
 }
});

test('T04 unison selects the requested identity even when pitches or strings coincide',()=>{
 for(const p of [28,32]){
   const n={...tone(28,8),id:'root',chord:[{p,a:0,id:'low',string:2},{p,a:0,id:'high',string:1}]};
   const original=structuredClone(n);
   changeMember([[n]],n,2,35,.5,false);
   assert.deepEqual(n.chord[0],original.chord[0]);
   assert.equal(n.p,28);
   assert.deepEqual(n.chord[1],{p:35,a:.5,id:'high',string:1});
 }
});
import {createScore,finishEdit,record,readRecord,newMeasure} from '../app/document.mjs';
import {readTuning} from '../app/tab.mjs';

test('T04/T12 edit a TAB unison on either string without exchanging fingerings or identifiers',()=>{
 for(const member of [0,1]){
   const c=createScore({title:'Unison',genre:'',part:'Guitar',concert:'',bass:false,
     bars:[[{...tone(30,8),chord:[{p:30,a:0}]}]]});
   const original=structuredClone(c);
   c.measures[0].tuning=readTuning('E4 B3 G3 D3 A2 E2');
   finishEdit(c,original);
   const before=structuredClone(c),root=c.bars[0][0],tones=[root,root.chord[0]];
   assert.notEqual(tones[0].string,tones[1].string);
   const old=structuredClone(tones);
   changeMember(c.bars,root,member,30,1,false);
   finishEdit(c,before);
   const saved=readRecord(record(c)).bars[0][0];
   for(const [i,t] of [saved,saved.chord[0]].entries()){
     assert.equal(t.id,old[i].id);
     assert.equal(t.string,old[i].string);
     assert.equal(t.fret,old[i].fret+Number(i===member));
     assert.equal(t.a,Number(i===member));
   }
 }
});

test('T04 all four voices keep individual manual flags after an edit from the middle of a tie',()=>{
 for(const v of [1,2,3,4]){
   const c=createScore({title:'T04',genre:'',concert:'',part:'Study',bass:false,bars:fixture()});
   for(const [i,m] of c.measures.entries()){
     m.layers=Object.fromEntries([2,3,4].map(k=>[k,newMeasure(fixture()[i].map(n=>{
       delete n.id;for(const t of n.chord)delete t.id;return n;
     }),i+1,'4/4',false).events]));
   }
   const before=structuredClone(c),rows=v===1?c.bars:c.measures.map(m=>m.layers[v]);
   changeMember(rows,rows[1][0],0,31,-.5,true);
   finishEdit(c,before);
   const after=readRecord(record(c));
   for(const m of after.measures)for(const k of [1,2,3,4]){
     const n=(k===1?m.events:m.layers[k])[0];
     assert.equal(!!n.manual,k===v);
     if(k===v)assert.ok([n,...n.chord].some(t=>t.a===-.5&&t.p===31));
   }
 }
});
