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
