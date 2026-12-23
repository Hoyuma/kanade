// A score of the shelf copied into 作曲: same notes, and every loss is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore} from '../app/document.mjs';
import {tone} from '../app/score.mjs';
import {arrange} from '../app/arrange.mjs';
import {instruments,artsOf} from '../engine/library.mjs';
import {Q,format,parse} from '../engine/notation.mjs';
import {accept} from '../engine/piece.mjs';
import {setHairpin,setCurve} from '../app/ramps.mjs';
const engine={instruments,artsOf,format,Q};
// Whole notes first: what validation of a new score refuses is put in afterwards.
const sheet=(part,bars,p=0,staff='1')=>{const s={name:part,p,staff,measures:createScore({part,title:'合成',genre:'',concert:'',bass:false,bars:bars.map(()=>[tone(28,8)])}).measures};bars.forEach((b,i)=>s.measures[i].events=b);return s};
const copy=(sheets,o={},sizes=sheets[0].measures.map(()=>8))=>{const r=arrange({title:'合成',sheets,sizes},engine,o),piece=accept(r.piece);return {...r,piece,text:format(piece)}};
const row=(p,i=0)=>p.parts[i].notes.map(n=>[n.at/Q,n.dur/Q,n.midi].join(':')).join(' ');
test('repeats, transposition, ties, slurs, dynamics and tempo are carried over',()=>{
 const s=sheet('Clarinet in Bb',[[{...tone(28,4),dyn:'p',slur:'start'},{...tone(29,4),slur:'stop'}],[{...tone(30,8),tie:true,tempo:120}],[tone(30,4),{...tone(31,4),art:'staccato'}]]);
 for(const m of s.measures)Object.assign(m,{chromatic:-2,diatonic:-1,fifths:2});s.measures[0].repeatStart=true;s.measures[2].repeatEnd=2;setHairpin([s.measures[2].events[1]],'crescendo');
 const once=copy([s],{expand:false}),r=copy([s]);
 assert.equal(row(once.piece),'0:2:58 2:2:60 4:6:62 10:2:63');assert.equal(once.piece.bars,3);assert.equal(r.piece.bars,6);assert.ok(r.expanded);assert.ok(once.notes.some(n=>/反復/.test(n)));
 assert.equal(row(r.piece).split(' ').length,8);assert.equal(r.piece.parts[0].inst,'cl');assert.equal(r.piece.key.name,'C');
 assert.deepEqual(r.piece.parts[0].notes.slice(0,4).map(n=>[n.art,!!n.short]),[['sus',false],['leg',false],['sus',false],['sus',true]]);
 assert.deepEqual(once.piece.tempos.map(t=>[t.bar,t.from]),[[1,100],[2,120]]);
 const d=once.piece.parts[0].dynamics;assert.equal(d[0].level,.32);assert.ok(d.some(x=>x.ramp)&&d.length>=2);
 assert.deepEqual(parse(r.text).parts[0].notes.map(n=>n.at),r.piece.parts[0].notes.map(n=>n.at));
});
test('ornaments become the notes that sound, and what is left out is named',()=>{
 const s=sheet('Flute',[[{...tone(35,4),ornament:'trill'},{...tone(34,2),grace:1},{...tone(33,2),lyric:'ラ',art:'fermata'}],[{...tone(35,4),words:'dolce',harmony:'C'},{...tone(34,4),tremolo:2}]]);
 const r=copy([s]),told=r.notes.join('\n');for(const w of ['トリル','歌詞','フェルマータ','文字の指示','コードネーム'])assert.match(told,new RegExp(w));
 const n=r.piece.parts[0].notes;assert.ok(n.length>12);assert.ok(n.every(x=>Number.isInteger(x.at)&&x.dur>=Q/16));assert.equal(Math.max(...n.map(x=>x.at+x.dur)),8*Q);
 for(const [i,x] of n.entries())if(n[i+1])assert.ok(x.at+x.dur<=n[i+1].at,'細かい音は重ならない');
});
test('staves of one player share a part, drums and changes of instrument get their own',()=>{
 const right=sheet('Piano',[[{...tone(35,8),chord:[{p:37,a:0}]}]]),left=sheet('Piano',[[tone(21,4),tone(23,4)]],0,'2'),drums=sheet('Drumset',[[{...tone(31,4),drum:36},{...tone(35,4),drum:38}]],1),sax=sheet('Alto Sax',[[tone(30,4),{...tone(30,4),soundName:'マリンバ'}]],2);
 drums.measures[0].staffKind='percussion';
 const r=copy([right,left,drums,sax]),ids=r.piece.parts.map(p=>p.id);
 assert.deepEqual(ids,['piano','kitr','asax','vib']);assert.deepEqual([...new Set(r.piece.parts[0].notes.map(n=>n.layer??1))],[1,2]);
 assert.deepEqual(r.piece.parts[1].notes.map(n=>n.stroke),['kick','snare']);assert.match(r.notes.join(),/マリンバ → ヴィブラフォン で代用/);
});
test('odd bars, unusual tuplets and notes out of range are kept playable and told',()=>{
 const s=sheet('Tuba',[[tone(28,2)],[...Array(11)].map(()=>({...tone(56,1),ratio:[11,8]}))]);s.measures[0].pickup=12;
 const r=copy([s],{},[2,8]);assert.equal(r.piece.meters[0].meter,'1/4');assert.equal(r.piece.meters[1].meter,'4/4');
 assert.equal(r.piece.parts[0].notes.length,12);const told=r.notes.join('\n');assert.match(told,/弱起/);assert.match(told,/64分音符/);assert.match(told,/音域/);
 const slow=sheet('Flute',[[tone(35,8)],[tone(35,4),tone(34,4)]]);setCurve(slow.measures[1].events,'rit');const t=copy([slow]).piece.tempos;assert.ok(t[1].ramp&&t[1].to<t[1].from);
});
