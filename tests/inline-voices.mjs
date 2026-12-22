import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,newMeasure,record,readRecord,finishEdit} from '../app/document.mjs';
import {tone,xml} from '../app/score.mjs';
import {concertSheet} from '../app/engraving.mjs';
import {clearVoice,laneAction} from '../app/voices.mjs';
import {setTrill} from '../app/trills.mjs';
import {playingStyles} from '../app/performance.mjs';
import {metricBeams} from '../app/beaming.mjs';
import {staffTimes,inlineClicks,inlineFifths,inlineTarget} from '../app/inline.mjs';
import {system,layout} from '../app/system.mjs';
import {splitGroup} from '../app/rhythm.mjs';
import {copyRange,pasteRange} from '../app/bar-ops.mjs';

function specimen(){
 const c=createScore({part:'Piano',title:'A05',genre:'',concert:'',bass:false,
   bars:[[tone(28,4),tone(30),tone(31)],[tone(33,8)]]});
 const second=[tone(24),tone(25),tone(26),tone(27)];
 second[1].inline={fifths:1,clef:'F',meter:'3/8'};
 c.measures[0].layers={2:newMeasure(second,1,'4/4',false).events};
 return c;
}

test('A05 a held note spans a clef, key and click change on the second voice',()=>{
 const c=specimen(),[m]=c.measures;
 assert.equal(inlineFifths(m,1,0),0);
 assert.equal(inlineFifths(m,1,1),1);
 assert.equal(inlineFifths(m,2,1),1);
 assert.deepEqual(inlineClicks(m),[[0,true],[1,true],[1.5,false],[2,false],[2.5,true],[3,false],[3.5,false]]);
 const g=layout(c,[0,1],1),bar=g.bars[0];
 assert.deepEqual(g.notes.map(p=>p.noteBase),[30,18,18,30]);
 assert.equal(g.notes[1].x,bar.left+bar.width*bar.positions.x(m.layers[2][2]));
 const svg=system(c,g,-1,-1,true);
 assert.equal(svg.match(/data-inline=/g).length,1);
 assert.ok(!svg.includes('NaN'));
 const encoded=xml(c);
 assert.equal(encoded.match(/<fifths>1<\/fifths>/g).length,1);
 assert.equal(encoded.match(/<accidental>natural<\/accidental>/g).length,1);
 assert.ok(encoded.split('</measure>')[1].includes('<fifths>0</fifths>'));
 assert.equal(xml(readRecord(structuredClone(record(c)))),encoded);
 const before=structuredClone(c);
 m.events[1].inline={meter:'6/8',clef:'C3'};
 finishEdit(c,before);
 assert.equal(inlineTarget(m,2,2),m.events[1]);
 assert.equal(m.events[1].manual,true);
 assert.deepEqual(inlineClicks(m),[[0,true],[1,true],[1.5,false],[2,true],[3.5,false]]);
 m.chromatic=2;
 const concert=concertSheet(c);
 assert.equal(concert.measures[0].layers[2][1].inline.fifths,3);
 assert.equal(m.layers[2][1].inline.fifths,1);
 assert.throws(()=>clearVoice(c,0,2),/譜表/);
});

test('E05 timing is common to all voices, independent of storage order, and never mutates the written notes',()=>{
 const c=specimen(),[m]=c.measures;
 m.events[2].inline={fifths:0};
 const third=Array.from({length:8},()=>tone(30,1));
 m.layers[3]=newMeasure(third,1,'4/4',false).events;
 for(const j of [0,3,5,7])setTrill([m.layers[3][j]]);
 const before=structuredClone(m);
 const styles=playingStyles([{index:0,measure:m}],0,c.measures)[0].styles;
 assert.deepEqual([0,3,5,7].map(i=>styles.get(m.layers[3][i]).trillStep),[1,2,2,1]);
 assert.deepEqual(m,before);
 const group=metricBeams(m.layers[3],m.meter,undefined,false,staffTimes(m));
 assert.deepEqual(group,['begin','end','none','none','none','none','none','none']);
 const saved=record(c);
 const again=readRecord(structuredClone(saved));
 assert.deepEqual(again.measures[0],m);
});

test('A05 independent triplets meet at a shared reduced fraction, conflicting changes and a crossing fan are held',()=>{
 const c=specimen(),[m]=c.measures;
 delete m.layers[2][1].inline;
 splitGroup(m.events,0,3,2);
 splitGroup(m.layers[2],0,3,2);
 for(const b of [m.events,m.layers[2]])for(const n of b)n.id??='n-'+crypto.randomUUID();
 m.layers[2][2].inline={clef:'C4',fifths:-1};
 const grid=staffTimes(m);
 assert.deepEqual(grid.notes.get(m.events[1]).at,[2,3]);
 assert.equal(grid.notes.get(m.events[1]),grid.notes.get(m.layers[2][2]));
 assert.equal(inlineTarget(m,1,1),m.layers[2][2]);
 assert.doesNotThrow(()=>record(c));
 m.events[1].inline={clef:'F'};
 assert.throws(()=>record(c));
 const bad=specimen(),bar=bad.measures[0];
 bar.layers[3]=newMeasure(Array.from({length:8},(_,i)=>({...tone(34,1),
     ...(i===0?{fan:'accel'}:{}),beam:!i?'begin':i===7?'end':'continue'})),1,'4/4',false).events;
 assert.throws(()=>record(bad));
 delete bar.layers[2][1].inline;
 assert.doesNotThrow(()=>record(bad));
});

test('A05 pasting only the top voice cannot silently add or remove a shared clef, key or beat',()=>{
 const c=specimen(),[a,b]=c.measures;
 delete a.layers[2][1].inline;
 b.layers={2:newMeasure([tone(24),tone(25),tone(26),tone(27)],2,'4/4',false).events};
 a.events[1].inline={fifths:1,clef:'F',meter:'3/8'};
 const before=structuredClone(record(c));
 for(const from of [0,1]){
   const copied=copyRange(c,from,from+1);
   assert.throws(()=>pasteRange(c,1-from,copied),/他の声部/);
   assert.equal(inlineFifths(a,2,2),1);
   assert.equal(inlineFifths(b,2,2),0);
   assert.deepEqual(structuredClone(record(c)),before);
 }
});

test('A05 changing the staff-change owner into a rest and back keeps the common signature',()=>{
 const c=specimen(),[m]=c.measures;
 const before=structuredClone(m.layers[2][1].inline);
 for(const operation of ['laneRest','laneAdd']){
   const previous=structuredClone(c);
   laneAction({c,u:{lane:2,laneIndex:1},at:0,op:operation,edit:fn=>fn()});
   finishEdit(c,previous);
   assert.equal(m.layers[2][1].r,operation==='laneRest');
   assert.deepEqual(m.layers[2][1].inline,before);
   assert.equal(inlineFifths(m,1,1),1);
 }
});
