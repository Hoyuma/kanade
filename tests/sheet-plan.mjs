// 紙面の区切り。1行の小節数と、1ページの行数。
import test from 'node:test';
import assert from 'node:assert/strict';
import {byHand,cutAt,linesOf,nextSpace,pagesOf,planOf} from '../app/sheet-plan.mjs';
import {rowsFrom} from '../app/engraving.mjs';
const cells=n=>Array.from({length:n},(_,i)=>({from:i+1,to:i+1,need:10})),starts=l=>l.map(r=>r[0].from),plan=(bars={},rows={})=>planOf({bars,rows});
test('lines hold what fits, a fixed number, or begin where they were told to',()=>{
 assert.deepEqual(starts(linesOf(cells(10),plan(),{auto:4})),[1,5,9]);assert.deepEqual(starts(linesOf(cells(10),plan(),{room:35})),[1,4,7,10]);
 assert.deepEqual(starts(linesOf(cells(7),plan({how:'fixed',n:3}),{room:5})),[1,4,7]);assert.deepEqual(starts(linesOf(cells(9),plan({how:'manual',at:[1,3,8]}),{auto:2})),[1,3,8]);
 const rest=[{from:1,to:1},{from:2,to:9},{from:10,to:10}];assert.deepEqual(starts(linesOf(rest,plan({how:'manual',at:[1,5]}))),[1,2],'まとめた休みの途中は、休みの始めから');
});
test('pages take what fits, a fixed number, or the places chosen; none is lost',()=>{
 const l=linesOf(cells(20),plan(),{auto:2});assert.deepEqual(pagesOf(l,plan(),[2,3]),[[0,2],[2,5],[5,8],[8,10]]);assert.deepEqual(pagesOf(l,plan({}, {how:'fixed',n:4})),[[0,4],[4,8],[8,10]]);
 const p=plan({}, {how:'manual',at:[1,4,13]}),cut=linesOf(cells(20),p,{auto:2});assert.ok(starts(cut).includes(4)&&starts(cut).includes(13),'ページの始まりは行の始まり');
 const pages=pagesOf(cut,p);assert.deepEqual(pages.map(([a])=>cut[a][0].from),[1,4,13]);assert.equal(pages.at(-1)[1],cut.length);
});
test('choosing by hand starts from what is there, and one press undoes itself',()=>{
 const p=plan(),l=linesOf(cells(12),p,{auto:4}),h=byHand(p,'bars',l,pagesOf(l,p));assert.deepEqual(h.bars.at,[1,5,9]);assert.equal(p.bars.how,'auto','元は変えない');
 const c=cutAt(h,'bars',7);assert.deepEqual(starts(linesOf(cells(12),c)),[1,5,7,9]);assert.deepEqual(cutAt(c,'bars',7).bars.at,h.bars.at);assert.deepEqual(cutAt(h,'bars',1).bars.at,[1,5,9],'最初は外せない');
});
test('what was kept is read with care',()=>{
 const p=planOf({bars:{how:'odd',n:99,at:[3,'x',-1,3,null]},rows:null});assert.deepEqual(p,{bars:{how:'auto',n:4,at:[3,'x']},rows:{how:'auto',n:2,at:[]},space:100});assert.deepEqual(planOf('?'),planOf(null));
});
test('a score of measures follows the same places',()=>{
 const m=Array.from({length:12},()=>({})),ids=m.map((_,i)=>i),own={bars:new Set([0,2,7]),pages:new Set([0,5])};
 assert.deepEqual(rowsFrom(ids,m,0,4,Infinity,false,own).map(r=>r[0]),[0,2,5,7]);assert.deepEqual(rowsFrom(ids,m,0,4,Infinity,false,{...own,stop:true}).map(r=>r[0]),[0,2]);assert.deepEqual(rowsFrom(ids,m,0,4).map(r=>r[0]),[0,4,8]);
});
test('every press on the distance shows, the usual one is met again, and there is an end',()=>{
 const rows=s=>''+Math.floor(1000/(180*s/100));assert.equal(nextSpace(100,-1,rows),90);assert.equal(nextSpace(90,1,rows),100,'同じ見え方なら標準に戻る');
 assert.equal(nextSpace(100,1,rows),115);assert.equal(nextSpace(100,-1,()=>'x'),null);assert.equal(nextSpace(50,-1,rows),null);
 let v=100,n=5;for(let next;(next=nextSpace(v,-1,rows))!=null;v=next){assert.ok(+rows(next)>n);n=+rows(next)}
 assert.equal(planOf({space:85}).space,85);for(const bad of [0,49,300,'85',null])assert.equal(planOf({space:bad}).space,100);
});
