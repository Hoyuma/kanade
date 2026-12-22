import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,newMeasure,record} from '../app/document.mjs';
import {tone,xml} from '../app/score.mjs';
import {setOctave} from '../app/octaves.mjs';
import {playbackCopy} from '../app/studio-copy.mjs';

const fixture=()=>{
 const c=createScore({title:'T05',genre:'',concert:'',part:'Piano',bass:false,
   bars:[[{...tone(31,8),a:1,chord:[{p:33,a:-1,tie:true}]}],[{...tone(31,8),chord:[{p:33,a:-1}]}],[tone(32,8)]]});
 for(const [i,m] of c.measures.entries()){
   m.fifths=1;m.chromatic=-2;m.diatonic=-1;
   m.layers={2:newMeasure([tone(21+i,8)],i+1,'4/4',false).events};
 }
 setOctave(c.bars.flat(),1);
 setOctave(c.measures.map(m=>m.layers[2][0]),-1,2);
 c.measures[0].repeatStart=true;c.measures[2].repeatEnd=2;
 return c;
};
const pitches=text=>[...text.matchAll(/<pitch><step>(\w)<\/step><alter>([-\d]+)<\/alter><octave>(\d+)<\/octave><\/pitch>/g)]
 .map(([,step,a,octave])=>step+octave+':'+a);
test('A06 bake only octave pitch; preserve chord ties, key, chromatic transposition, repeats and source',()=>{
 const c=fixture(),before=structuredClone(record(c));
 const out=playbackCopy(c);
 assert.deepEqual(out.playback,[1,2,3,1,2,3]);
 assert.doesNotMatch(out.xml,/octave-shift|<repeat/);
 assert.match(out.xml,/<chromatic>-2<\/chromatic>/);
 assert.match(out.xml,/<fifths>1<\/fifths>/);
 assert.equal(out.xml.match(/<tie type="start"/g).length,2);
 assert.equal(out.xml.match(/<tie type="stop"/g).length,2);
 const line=['F5:1','A5:-1','C2:0','F5:0','A5:-1','D2:0','G5:0','E2:0'];
 assert.deepEqual(pitches(out.xml),line.concat(line));
 assert.deepEqual(record(c),before);
 assert.equal(xml(c).match(/<octave-shift /g).length,4);
});
test('A06 relative and absolute before graces receive one shift across repeated visits',()=>{
 const c=fixture();
 c.bars[0][0].grace=1;
 c.bars[2][0].graces=[{p:31,a:1,type:'eighth',long:false,after:false},{p:33,a:-1,type:'eighth',long:false,after:false}];
 const before=structuredClone(record(c));
 const line=['G5:0','F5:1','A5:-1','C2:0','F5:0','A5:-1','D2:0','F5:1','A5:-1','G5:0','E2:0'];
 assert.deepEqual(pitches(playbackCopy(c).xml),line.concat(line));
 assert.deepEqual(record(c),before);
});
test('A06 keep a one-voice score and a purely single-voice span unchanged',()=>{
 const c=fixture();
 for(const m of c.measures)delete m.layers;
 assert.equal(playbackCopy(c).xml.match(/<octave-shift /g).length,4);
 setOctave(c.bars.flat(),1);
 setOctave(c.bars.flat().slice(0,2),1);
 c.measures[2].layers={2:newMeasure([tone(21,8)],3,'4/4',false).events};
 assert.equal(playbackCopy(c).xml.match(/<octave-shift /g).length,4);
});
test('A06 hold unsafe pitch ranges, ambiguous unisons, partial spans and ties across transposition',()=>{
 for(const patch of [
   c=>c.measures[0].layers[2][0].p=7,
   c=>c.bars[2][0].p=55,
   c=>c.bars[2][0].a=-.5,
   c=>c.bars[2][0].graces=[{p:54,a:0,type:'eighth',long:false,after:false}],
   c=>c.bars[2][0].effect='harmonics',
   c=>c.bars[2][0].art='trill',
   c=>c.bars[1][0].octavePhase='stop',
   c=>c.measures[1].chromatic=0,
   c=>c.measures[2].layers[2][0].p=46,
   c=>c.measures[2].layers[2]=[tone(21,4),tone(46,4)].map((n,i)=>({...n,octave:-1,octaveNumber:2,octavePhase:i?'stop':'continue'}))
 ]){
   const c=fixture();patch(c);
   const before=structuredClone(c);
   assert.throws(()=>playbackCopy(c),/オクターブ/);
   assert.deepEqual(structuredClone(c),before);
 }
});
test('A06 grace collisions are checked in both directions, without conflating sequential notes',()=>{
 const grace=p=>({p,a:0,type:'eighth',long:false,after:false});
 for(const edit of [
   (n,t)=>{n.grace=1;t.p=36},
   (n,t)=>{n.graces=[grace(29)];t.p=36},
   (n,t)=>{t.grace=-1;t.p=36},
   (n,t)=>{t.graces=[grace(35)]}
 ]){
   const c=fixture(),m=c.measures[2],n=m.events[0],t=m.layers[2][0];
   setOctave(c.measures.map(m=>m.layers[2][0]),-1,2);
   n.p=28;
   edit(n,t);
   assert.throws(()=>playbackCopy(c),/実音/);
 }
 const c=fixture();
 c.bars[2][0].graces=[grace(32),grace(32)];
 assert.equal(playbackCopy(c).xml.match(/<grace /g).length,4);
 c.bars[2][0].graces[1].after=true;
 assert.throws(()=>playbackCopy(c),/後打音/);
 setOctave(c.bars.flat(),1);
 setOctave(c.measures.map(m=>m.layers[2][0]),-1,2);
 assert.throws(()=>playbackCopy(c),/後打音/);
 delete c.bars[2][0].graces;
 Object.assign(c.bars[2][0],{afterGrace:true,grace:1,graceType:'eighth',longGrace:false});
 assert.throws(()=>playbackCopy(c),/後打音/);
});
