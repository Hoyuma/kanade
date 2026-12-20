import test from 'node:test';
import assert from 'node:assert/strict';
import {study,tone,midi,name,check,resize,rect,valid,xml,parse} from '../app/score.mjs';
import {sampleBox} from '../app/paper.mjs';
import {staff} from '../app/staff.mjs';

test('both studies fit the bar budget',()=>{
 for(const bass of [true,false])assert.ok(check(study(bass)));
 assert.equal(check(study(true,true,513)),false)
});
test('first note is F sharp 4',()=>{
 const n=study()[0][0];assert.equal(midi(n),66);assert.equal(name(n),'ファ♯4');
 n.a=0;assert.equal(midi(n),65)
});
test('shortening a note inserts a rest before the next note',()=>{
 const b=study()[0],next=b[1];resize(b,0,1);
 assert.ok(b[1].r);assert.equal(b[2],next);assert.ok(check([b]));
});
test('extending preserves remainder of following rest',()=>{
 const b=[tone(30,2),tone(31,6,true)];resize(b,0,3);
 assert.deepEqual(b.map(n=>n.d),[3,4,1]);assert.ok(check([b]));
});
test('cannot consume sounded notes',()=>{
 const b=study()[0],old=structuredClone(b);assert.throws(()=>resize(b,0,4));assert.deepEqual(b,old);
});
test('a whole rest can be converted to two halves',()=>{
 const b=study(false,true)[0];resize(b,0,8);resize(b,0,4);assert.equal(b.length,2);assert.ok(check([b]));
});
test('reverse drag clamped to page boundaries',()=>{
 assert.deepEqual(rect({x:3,y:.75},{x:-1,y:.25}),{x:0,y:.25,w:1,h:.5})
});
test('thin, missing and off-page coordinates rejected',()=>{
 for(const b of [{},{x:0,y:0,w:1,h:.001},{x:.1,y:0,w:1,h:1},{x:NaN,y:0,w:.5,h:.5}])assert.ok(!valid(b));
});
test('all eight regions share one page and use normalized sizes',()=>{
 for(let i=0;i<8;i++){const b=sampleBox(i);assert.ok(valid(b));assert.equal(b.page,1);assert.deepEqual(Object.keys(b).sort(),['h','page','w','x','y'])}
});
test('MusicXML contains edited note, excludes practice data',()=>{
 const bars=study(true);Object.assign(bars[0][0],{art:'trill',finger:'5',a:-1});
 const out=xml({title:'A & <B>',part:'Tb.',bars,bass:true,notes:['private'],file:{name:'private'},boxes:{private:true}});
 for(const tag of ['<alter>-1','<sign>F','<trill-mark/>','<fingering>5','A &amp; &lt;B&gt;'])assert.ok(out.includes(tag));
 assert.ok(!out.includes('private'));assert.equal(out.match(/<measure /g).length,8);
});
test('disallow invalid symbols and xml entities',()=>{
 const bars=study();bars[0][0].dyn='p/><x';assert.ok(!check(bars));assert.throws(()=>parse('<!ENTITY ext "x">'));
});
test('no clickable overlay on source',()=>{
 const b=study()[0];assert.equal(staff(b,false,0,0).match(/role="button"/g).length,4);
 assert.ok(!staff(b,false,0,-1,true).includes('data-do'));
});
