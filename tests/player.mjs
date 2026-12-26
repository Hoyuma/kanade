import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ahead,cleanRanges,drop,hop,now,put,shuffled,spanAt,start} from '../app/play-queue.mjs';
import {parse,settle} from '../engine/notation.mjs';
// marks.mjs is served beside the engine's files; here it is given the same neighbours.
const dir=mkdtempSync(join(tmpdir(),'kanade-marks-'));for(const f of readdirSync('engine').filter(f=>f.endsWith('.mjs')))writeFileSync(join(dir,'engine-'+f),readFileSync('engine/'+f,'utf8').replace(/from '\.\//g,"from './engine-"));
writeFileSync(join(dir,'marks.mjs'),readFileSync('app/marks.mjs'));const M=await import(pathToFileURL(join(dir,'marks.mjs')));
const piece=(sections,extra='')=>settle(parse('key C\n'+sections+'part slead name=旋律\npart spad name=響き\n@slead 1 {p} c5:1 | r:1 | r:1 | r:1 | {f} c5:1 | r:1 | c5:1 | r:1 | r:1 | r:1 | r:1 | c5:1\n@spad 1 {p} [c4 e4]:1 | [c4 e4]:1\n'+extra));

test('a list plays in order, and passes over what cannot sound',()=>{
 const can=id=>id!=='b';let q=start(['b','a','b','c'],{can,label:'x'});assert.deepEqual(q.list,['b','a','c']);assert.equal(now(q),'a');
 assert.equal(ahead(q,1,{can}),2);q={...q,at:2};assert.equal(ahead(q,1,{can}),-1);assert.equal(ahead(q,1,{can,own:true}),1);assert.equal(ahead({...q,repeat:'all'},1,{can}),1);assert.equal(ahead({...q,repeat:'one'},1,{can}),2);assert.equal(ahead({...q,repeat:'one'},1,{can,own:true}),1);
 assert.equal(ahead({...q,repeat:'all'},1,{can:()=>false}),-1);assert.equal(start(['z'],{can:()=>false}).at,-1);
});
test('mixing keeps the song that sounds, plays each once, and can be undone',()=>{
 const ids=[...'abcdefgh'];let q={...start(ids,{}),at:2};const m=shuffled(q,true);assert.equal(now(m),'c');assert.deepEqual(m.list.slice(0,3),['a','b','c']);assert.deepEqual([...m.list].sort(),ids);
 const back=shuffled({...m,at:5},false);assert.deepEqual(back.list,ids);assert.equal(now(back),m.list[5]);
 const f=start(ids,{first:'e',shuffle:true});assert.equal(now(f),'e');assert.equal(new Set(f.list).size,8);
});
test('a song can be put next or last, and taken out',()=>{
 let q={...start([...'abcd'],{}),at:1};assert.deepEqual(put(q,'d').list,['a','b','d','c']);assert.deepEqual(put(q,'z',false).list,['a','b','c','d','z']);const p=put(q,'a');assert.equal(now(p),'b');assert.deepEqual(p.list,['b','a','c','d']);assert.deepEqual(shuffled(p,false).list,p.list);
 assert.equal(drop(q,1),q);const d=drop(q,0);assert.equal(now(d),'b');assert.deepEqual(d.base,['b','c','d']);
});
test('only some bars: each as often as asked, then the next, then the end',()=>{
 const s=[[2,4],[8,9]];let p={k:0,turn:0};assert.equal(hop(s,p,3,2),null);p=hop(s,p,4,2);assert.deepEqual(p,{k:0,turn:1,to:2});p=hop(s,p,4.1,2);assert.deepEqual(p,{k:1,turn:0,to:8});p=hop(s,p,9,1);assert.deepEqual(p,{end:true});
 assert.deepEqual(spanAt(s,5),{k:1,turn:0});assert.deepEqual(spanAt(s,9.5),{k:2,turn:0});assert.equal(hop(s,{k:2,turn:0},99,1),null);
 assert.deepEqual(cleanRanges([[5,9],[1,2],[3,1],'x',[4,99]],20),[[1,2],[4,20],[5,9]]);
});
test('rehearsal marks: letters as printed, names kept, and always the beginning',()=>{
 let l=M.marksOf(piece('section 1-4 始まり\nsection 5-8 主題\nsection 9-12 終わり\n'));assert.deepEqual(l.map(m=>[m.bar,m.sign,m.name]),[[1,'','始まり'],[5,'A','主題'],[9,'B','終わり']]);assert.equal(M.markWord(l[0]),'冒頭');assert.equal(M.markWord(l[1]),'A');assert.equal(M.markText(l[1]),'A　主題　5小節');assert.equal(M.markAt(l,8).sign,'A');
 // Letters of its own: the ones between them do not get a second A.
 l=M.marksOf(piece('section 3-4 A\nsection 5-8 B\nsection 9-12 コーダ\n'));assert.deepEqual(l.map(M.markWord),['冒頭','A','B','コーダ']);
 assert.deepEqual(M.marksOf(piece('')).map(m=>m.bar),[1]);
});
test('entries of a part, with bars to come in from',()=>{
 const P=piece('');assert.deepEqual(M.runsOf(P,'slead'),[[1,1],[5,7],[12,12]]);assert.deepEqual(M.entries(M.runsOf(P,'slead')),[[1,1],[3,7],[10,12]]);assert.deepEqual(M.entries([[4,5],[7,9]]),[[2,9]]);assert.deepEqual(M.runsOf(P,'none'),[]);
 const s=M.strength(P);assert.equal(s.length,P.bars);assert.ok(Math.max(...s)===1&&s[2]===0&&s[4]>0);
 assert.equal(M.ownPart(P,{part:'spad'}).id,'spad');assert.equal(M.ownPart(P,{part:'gone',inst:P.parts[0].inst}).id,'slead');assert.equal(M.ownPart(P,{}),null);
});
