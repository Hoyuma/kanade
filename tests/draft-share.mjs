import test from 'node:test';
import assert from 'node:assert/strict';
import {compactChanges,sharedDraft} from '../app/draft-share.mjs';

const valid={format:1,position:0,history:[[0,0,'step',-1],[0,0,'lyric','風']]};
test('T10 share only applied correction content and resume position',()=>{
 assert.deepEqual(sharedDraft({...valid,device:'x',future:[[0,0,'step',1]],original:'ignored'}),valid);
 for(const op of ['approveGap','silence','rest','hammer','pull','cross','arpeggio'])
   assert.equal(sharedDraft({...valid,history:[[511,op==='silence'?0:4095,op,0]]}).history[0][2],op);
 for(const row of [[0,0,'restore',0],[0,1,'silence',0],[512,0,'step',1],[0,4096,'alter',1],[0,0,'length',Infinity],[0,0,'place',-1],
   [0,0,'apply',0],[0,0,'undo',0],[0,0,'stack',1.5],[0,0,'count','1'],[0,0,'alter',3],
   [0,0,'step','1'],[0,0,'step',1,'log'],[0,0,'figures','\0'],[0,0,'lyric',{}]])
   assert.throws(()=>sharedDraft({...valid,history:[row]}));
});
test('T10 reject unknown versions and oversized changes without truncation',()=>{
 const many=Array(4096).fill([0,0,'step',1]);
 assert.equal(sharedDraft({...valid,history:many}).history.length,4096);
 for(const patch of [{format:2},{position:512},{position:-1},{history:[]},{history:[...many,many[0]]},
   {history:Array(400).fill([0,0,'lyric','風'.repeat(250)])}])
   assert.throws(()=>sharedDraft({...valid,...patch}));
});

test('T10 omit reset corrections and replaced text from shared revisions',()=>{
 const changes=[[1,0,'lyric','removed'],[0,1,'figures','6'],[0,1,'lyric','replaced'],[1,0,'restore',0],
   [2,0,'count',2],[2,0,'harmony','C'],[2,0,'silence',0],[0,1,'figures',''],[0,1,'lyric','retained']];
 assert.deepEqual(compactChanges(changes),[changes[4],...changes.slice(6)]);
 assert.throws(()=>sharedDraft({...valid,history:changes}));
});
