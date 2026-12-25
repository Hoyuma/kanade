// 128ths to 1024ths: written, stored, read back, printed and exported without any
// loss, and pieces from before, which never had them, unchanged to the letter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync,gzipSync} from 'node:zlib';
import {Q,clock,evenValues,format,layersOf,onTick,printedValues,segments,settle,shortest,tick} from '../engine/notation.mjs';
import {accept,merge,midi,transform} from '../engine/piece.mjs';
import {shape} from '../engine/shape.mjs';
import {beamGroups,values} from '../engine/notate.mjs';
import {musicxml} from '../engine/musicxml.mjs';
import {pieceFrom,pieceStore} from '../tools/pieces.mjs';
import {pdfOf,sheets} from '../tools/paper.mjs';
import {arrange} from '../app/arrange.mjs';
import {createScore} from '../app/document.mjs';
import {tone} from '../app/score.mjs';
import {artsOf,instruments} from '../engine/library.mjs';
import {beamLevels,kinds,units} from '../app/rhythm.mjs';
import {fine} from './fine.mjs';
const one=(body,head='meter 1 4/4')=>pieceFrom('title 試し\n'+head+'\npart cl\n@cl 1 '+body),cl=p=>p.parts[0],copy=x=>JSON.parse(JSON.stringify(x)),sha=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
const written=(p,bar=1)=>values(p,layersOf(cl(p))[0]??[],bar),show=l=>l.map(v=>(v.rest?'r':'')+v.value+'.'.repeat(v.dots)+(v.tuplet?'/'+v.tuplet.n:'')).join(' ');
const true_=e=>4*Q/e.value*(2-2**-e.dots)*(e.tuplet?e.tuplet.normal/e.tuplet.n:1);

test('every value down to a 1024th, dotted or in a tuplet, has an exact length',()=>{
 for(const v of [64,128,256,512,1024])for(const [end,n,k] of [['',1,1],['.',1,1.5],['..',1,1.75],['...',1,1.875],['....',1,1.9375],['(3)',3,2/3],['(5)',5,4/5],['(7)',7,4/7],['(9)',9,8/9]]){
   // As many as make up a round length, then plain rests to the end of the beat.
   const count=n>1?n:2**end.length,used=4*Q/v*k*count,rest=[];let left=4*Q-used;for(const r of [2,4,8,16,32,64,128,256,512,1024])while(left>=4*Q/r-1e-9){rest.push('r:'+r);left-=4*Q/r}
   assert.ok(Math.abs(left)<1e-9,v+end);const p=one(Array(count).fill(0).map((_,i)=>['c5','d5'][i%2]+':'+v+end).join(' ')+' '+rest.join(' ')),note=cl(p).notes[0];
   assert.ok(onTick(note.dur)&&Math.abs(note.dur-4*Q/v*k)<1e-9,v+end);
   const again=pieceFrom(format(p));assert.deepEqual(cl(again).notes,cl(p).notes,v+end);assert.deepEqual(accept(copy(p)).parts,again.parts,v+end);
   const head=written(p).find(e=>!e.rest);assert.equal(head.value,v,v+end);assert.equal(head.dots,n>1?0:end.length);assert.equal(head.tuplet?.n??1,n);
 }
 assert.throws(()=>one('c5:2048 r:2048','meter 1 1/4'),/:1〜:1024/);assert.throws(()=>one('c5:16(11)'),/音価を確認/);
 assert.equal(tick(39.374),39.375);assert.ok(!onTick(39.37));
});
test('the bars of the sample are full, in text, on the page and on the screen',()=>{
 const p=pieceFrom(fine),again=pieceFrom(format(p));assert.deepEqual(copy(again.parts),copy(p.parts));
 for(const part of p.parts)for(const lane of layersOf(part))for(let b=1;b<=p.bars;b++){
   for(const list of [values(p,lane,b),segments(p,lane,b)]){let t=p.starts[b];for(const e of list){assert.equal(e.at,t,part.id+' '+b);t+=e.ticks}assert.ok(!list.length||t===p.starts[b+1],part.id+' '+b)}
   const list=values(p,lane,b);for(const e of list)if(!e.whole)assert.ok(Math.abs(true_(e)-e.ticks)<1e-9,part.id+' '+b);
   for(const g of beamGroups(p,list,b))assert.ok(g.every(i=>list[i].value>=8&&!list[i].rest));
 }
 assert.ok(written(p).some(e=>e.value===256)&&written(p).some(e=>e.value===128));
 assert.equal(show(written(one('c5:128(3) d5 e5 f5:64 r:32 r:16 r:8','meter 1 1/4'))),'128/3 128/3 128/3 64 r16. r8','かっこは3つの音だけに付く');
});
test('random bars of small values come back from the text exactly',()=>{
 let seed=7;const rnd=()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 const beat=(v,out)=>{const r=rnd();if(v>=1024||v>=16&&r<.3)out.push(':'+v);else if(v<=256&&r<.45){const [n,m]=[[3,2],[5,4],[7,4],[9,8]][rnd()*4|0];if(v*m>1024)return beat(v,out);for(let i=0;i<n;i++)out.push(':'+v*m+'('+n+')')}else if(v<=256&&r<.55)out.push(':'+v*2+'.',':'+v*4);else{beat(v*2,out);beat(v*2,out)}return out};
 for(let k=0;k<60;k++){
   const bars=Array.from({length:2},()=>Array.from({length:3},()=>beat(4,[]).map(v=>['c5','d5','e5','r'][rnd()*4|0]+v).join(' ')).join(' ')),p=one('{mf} '+bars.join(' | '),'meter 1 3/4'),c=cl(p);
   for(let i=0;i<4;i++)c.dynamics.push({at:tick(rnd()*(p.end-1)),level:[.32,.6,.75][i%3]});c.dynamics.sort((a,b)=>a.at-b.at);
   const back=cl(pieceFrom(format(p)));assert.deepEqual(copy(back.notes),copy(c.notes));assert.deepEqual(back.dynamics,c.dynamics);
 }
});
test('a sign may stand anywhere: it never keeps a piece from being stored',async()=>{
 const p=one('{mf} c5:1 | d5:2 e5:2');cl(p).dynamics.push({at:1,level:.32},{at:1,ramp:true},{at:9999.125,level:.75},{at:p.starts[2]+157.5,level:.6});
 const text=format(p);assert.match(text,/\{p@[\d.]+ <@[\d.]+ f@[\d.]+\}/);const back=pieceFrom(text);assert.deepEqual(cl(back).dynamics,cl(p).dynamics);assert.deepEqual(cl(back).notes,cl(p).notes);
 assert.deepEqual(cl(accept(copy(p))).dynamics,cl(p).dynamics);
 const hand=cl(one('{p@0 <@1.5 f@2.75} c5:1')).dynamics;assert.deepEqual(hand,[{at:0,level:.32},{at:1.5*Q,ramp:true},{at:2.75*Q,level:.75}]);
 assert.throws(()=>one('{f@4} c5:1'),/小節の外/);assert.throws(()=>one('{leg@1} c5:1'),/強弱と < >/);
 const home=await mkdtemp(join(tmpdir(),'kanade-fine-'));try{const s=pieceStore(home),{id}=await s.create(p,{by:'試し'});assert.deepEqual(cl((await s.load(id)).piece).dynamics,cl(p).dynamics);
   // A note no value can write is refused with its place, and nothing is stored.
   await assert.rejects(s.edit(id,1,q=>{q.parts[0].notes[1].at+=1;q.parts[0].notes[1].dur-=1;return q},{by:'試し'}),/クラリネット（cl）第2小節.*拍目/);assert.equal((await s.meta(id)).version,1)}
 finally{await rm(home,{recursive:true,force:true})}
});
test('pieces from before are the same to the letter, in store and in text',async()=>{
 // Taken with 0.30.1, before 128ths were known.
 const known={'dawn-fleet':['726b279a815851a4','e28001837d4468e5'],'neon-rain':['a6dcda678c6bcb5a','d451b7ddf25498b9'],'afternoon-highway':['dc97ab7cb2b9302d','066868ee5d7ddccf']};
 const home=await mkdtemp(join(tmpdir(),'kanade-old-'));try{const s=pieceStore(home);
   for(const [name,[json,text]] of Object.entries(known)){
     const p=pieceFrom(readFileSync(new URL('../engine/pieces/'+name+'.txt',import.meta.url),'utf8'));assert.equal(sha(JSON.stringify(p)),json,name);assert.equal(sha(format(p)),text,name);assert.ok(p.parts.every(q=>q.notes.every(n=>Number.isInteger(n.at)&&Number.isInteger(n.dur))));
     // A version file as the older app left it is opened as it is, and saving a word elsewhere leaves the rest alone.
     const {id}=await s.create(p,{by:'前の版'}),path=join(home,id,'versions','00001.json.gz'),before=copy(p);delete before.written;await writeFile(path,gzipSync(JSON.stringify(before)));
     assert.deepEqual(copy((await s.load(id)).piece),before);await s.edit(id,1,q=>({...q,by:'合成'}),{by:'試し'});
     assert.deepEqual(JSON.parse(gunzipSync(await readFile(join(home,id,'versions','00002.json.gz')))).parts,before.parts);assert.deepEqual(JSON.parse(gunzipSync(await readFile(path))),before);
   }}finally{await rm(home,{recursive:true,force:true})}
});
test('the tools for notes reach down to a 1024th, and two edits still join',()=>{
 const p=one('[c5 e5 g5]:4 r:4 r:2 | c5:16 g5:4 r:8. r:2'),arp=transform(p,{op:'arpeggiate',select:{to:1},value:1/256});assert.equal(cl(arp.piece).notes.filter(n=>n.at<Q).length,256);assert.equal(cl(arp.piece).notes[1].at,39.375);format(arp.piece);
 const half=transform(one('c5:128 d5 r:64 r:32 r:16 r:8 r:4 r:2'),{op:'stretch',factor:.5}).piece;assert.equal(cl(half).notes[1].at,157.5);
 format(shape(p,{op:'gliss',select:{from:2,to:2},value:1/256}).piece);format(shape(p,{op:'repeat',select:{to:1},value:1/256}).piece);
 const mine=copy(p);mine.parts.push({id:'fl',inst:'fl',name:'フルート',notes:[{at:157.5,dur:157.5,midi:72,art:'sus'}],dynamics:[]});const theirs=copy(p);theirs.title='別の題';
 const r=merge(p,settle(mine),settle(theirs));assert.deepEqual(r.conflicts,[]);assert.equal(r.piece.parts[1].notes[0].at,157.5);
 const sec=clock(p);assert.ok(sec(157.5)>0&&Math.abs(sec(315)-2*sec(157.5))<1e-12);
});
test('the composing and the correction side know the same values, dots and beams',()=>{
 assert.deepEqual(printedValues.map(v=>units[units.indexOf('whole')+Math.log2(v)]).at(-1),'1024th');assert.equal(printedValues.at(-1),shortest);
 for(const v of printedValues.slice(3))for(let d=0;d<5;d++){
   const eighths=8/v*(2-2**-d),ticks=4*Q/v*(2-2**-d);assert.equal(kinds[eighths],units[units.indexOf('whole')+Math.log2(v)]);assert.ok(onTick(ticks)&&ticks===eighths*Q/2);
   const count=2,rest=evenValues(4*Q-ticks*count)?.map(([,x,n])=>'r:'+x+'.'.repeat(n))??[],p=one(Array(count).fill('').map((_,i)=>'cd'[i%2]+'5:'+v+'.'.repeat(d)).join(' ')+' '+rest.join(' ')),e=written(p)[0];
   if(v>8){assert.deepEqual([e.value,e.dots],[v,d]);assert.equal((musicxml(p).match(/<note>.*?<\/note>/)[0].match(/<beam /g)??[]).length,beamLevels({d:eighths}))}
 }
});
test('MIDI, MusicXML and the page carry them',async()=>{
 const p=pieceFrom(fine),xml=musicxml(p);for(const t of ['128th','256th','512th','1024th'])assert.match(xml,new RegExp('<type>'+t+'</type>'));assert.match(xml,/<beam number="8">/);assert.doesNotMatch(xml,/<type>undefined|<duration>\d*\.\d|<duration>0</);
 // 15360 a quarter where there are such notes: a 256th is 240 ticks. Without them it stays 960.
 const b=midi(one('c5:256 d5 r:128 r:64 r:32 r:16 r:8 r:4 r:2'));let at=b.lastIndexOf('MTrk')+8,t=0,run=[];while(at<b.length){let d=0;do d=d<<7|b[at]&127;while(b[at++]&128);t+=d;const s=b[at++];if(s===255){at++;const n=b[at++];at+=n}else if((s&240)===192)at++;else{if((s&240)===144)run.push(t);at+=2}}assert.deepEqual(run,[0,240]);assert.equal(b.readUInt16BE(12),15360);assert.equal(midi(one('c5:64 d5 r:32 r:16 r:8 r:4 r:2')).readUInt16BE(12),960);
 const all=await sheets(p,{what:'all'});assert.equal(all.length,4);assert.match(pdfOf(all,'題').toString('latin1',0,8),/^%PDF-/);
});
test('a score of the shelf keeps its 128ths and 256ths when it is copied',()=>{
 const sheet=events=>{const m=createScore({part:'Flute',title:'合成',genre:'',concert:'',bass:false,bars:[[tone(35,8)]]}).measures;m[0].events=events;return {name:'Flute',p:0,staff:'1',measures:m}},run=e=>arrange({title:'合成',sheets:[sheet(e)],sizes:[8]},{instruments,artsOf,format,Q});
 const plain=run([tone(35,.0625),tone(36,.0625),tone(35,.03125),tone(36,.03125),tone(35,.0625),tone(36,.25),tone(35,.5),tone(36,1),tone(35,2),tone(36,4)]),p=accept(plain.piece);
 assert.deepEqual(cl(p).notes.slice(0,5).map(n=>n.at),[0,315,630,787.5,945]);assert.ok(!plain.notes.some(n=>/寄せました/.test(n)),plain.notes.join());
});
