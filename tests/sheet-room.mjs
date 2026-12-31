// 紙面を画面にぴったり納める計算。
import test from 'node:test';
import assert from 'node:assert/strict';
import {gapOf,rowsIn} from '../app/sheet-room.mjs';
test('as many rows as fit, and they end where the screen ends',()=>{
 for(const room of [500,741,1000,1180,1613])for(const row of [90,150,333]){
   const n=rowsIn(room,row,10),gap=gapOf(room,row,n,{squeeze:10,most:1});assert.ok(n>=1);if(room<row-10)continue;
   const end=n*(row+gap);assert.ok(end<=room+.01&&end>room-1,JSON.stringify({room,row,n,gap,end}));assert.ok(gap>=-10);
 }
});
test('a page with few rows is not torn apart, and one that is too long is left as it is',()=>{
 assert.equal(gapOf(1200,150,2,{most:.6}),90);assert.equal(gapOf(300,400,1,{squeeze:8}),0);assert.equal(rowsIn(100,400),1);
});
