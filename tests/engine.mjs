import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Q,articulations,clock,diatonic,dynamicsOf,keyOf,parse} from '../engine/notation.mjs';
import {convolve,loudness} from '../engine/dsp.mjs';
import {instruments,needed} from '../engine/library.mjs';
import {perform,takesOf} from '../engine/perform.mjs';
import {RATE,limit,master,stem} from '../engine/render.mjs';
import {listen} from '../engine/listen.mjs';
import {label,pitch,wav} from '../tools/sounds-prepare.mjs';

const piece=(body,head='')=>parse('title t\nkey Dm\ntempo 1 60\n'+head+'\npart vln1\npart hn\npart perc\npart harp\n'+body);
// A tiny instrument made here, so no recording is needed to test the player.
function fake(){
 const rate=44100,groups={},data=new Map();
 for(const [id,i] of Object.entries(instruments)){
   const names=[...new Set(Object.values(i.arts??{}))].map(k=>[k,!i.hit&&!i.ring&&k.match(/sus|Sus|trem|Trem|Vib|vib/)]).concat(Object.keys(i.strokes??{}).map(k=>[id+'/'+k,false]));
   for(const [key,loop] of names){
     if(groups[key])continue;
     const roots=key.startsWith(id+'/')?[null]:[48,60,72],takes=[],pcm=[];
     for(const root of roots)for(const layer of [0,1]){
       const hz=440*2**(((root??60)-69)/12),frames=rate,offset=pcm.length*2;
       for(let k=0;k<frames;k++){const v=Math.round(9000*Math.sin(2*Math.PI*hz*k/rate)*Math.min(1,k/2000));pcm.push(v,v)}
       const period=rate/hz,a=Math.round(Math.round(20000/period)*period),b=Math.round(Math.round(40000/period)*period);
       takes.push({root,layer,take:1,rate,frames,offset,onset:.04,loop:loop?[a,b]:null,level:.19});
     }
     groups[key]={id:key,layers:2,takes};data.set(key,Int16Array.from(pcm));
   }
 }
 return {index:{groups},load:k=>data.get(k)};
}
const hzOf=(x,from,n=16384)=>pitch(x.slice(from,from+n),RATE,60,2000).hz;

test('score text: values, tuplets, motifs, ties, chords and repeats',()=>{
 const p=piece('@vln1 1 {p <} d5:2 e5:4~ e5 | {f} $a/1 | (d5:8(3) e5 f5)*4 | %\n@perc 2 [bd crash]:1!','motif a = d5:4 e5 f5 g5');
 const [v,,perc]=p.parts;
 assert.equal(p.bars,4);
 assert.deepEqual(v.notes.slice(0,2).map(n=>[n.midi,n.dur/Q]),[[74,2],[76,2]]);
 assert.deepEqual(v.notes.slice(2,6).map(n=>n.midi),[76,77,79,81]); // one step up in D minor
 assert.equal(v.notes[6].dur,Q/3);
 assert.equal(v.notes.length,30);
 assert.deepEqual(perc.notes.map(n=>[n.stroke,n.accent]),[['bd',1],['crash',1]]);
 assert.ok(Math.abs(dynamicsOf(v)(2*Q)-.535)<1e-9);
});
test('every wrong bar is reported at once, with its place',()=>{
 assert.throws(()=>piece('@vln1 1 d5:2 | c2:1 | {xx} r:1'),e=>['第1小節','2 拍','第2小節','音域外','第3小節','{xx}'].every(t=>e.message.includes(t)));
 assert.throws(()=>piece('@vln1 1 r:1 | r:1\n@vln1 2 r:1'),/二重/);
 assert.throws(()=>parse('part nothing'),/楽器 nothing/);
 assert.throws(()=>piece('@vln1 1 ($no)*2'),/動機/);
});
test('clock: a tempo ramp is the exact integral and never runs backwards',()=>{
 const p=piece('@vln1 1 r:1 | r:1 | r:1 | r:1 | r:1','tempo 3-4 60>120'),at=clock(p);
 assert.equal(at(p.starts[3]),8);
 assert.ok(Math.abs(at(p.starts[5])-8-8*Math.LN2)<1e-9);
 assert.ok(Math.abs(at(p.starts[6])-at(p.starts[5])-2)<1e-9);
 for(let t=0,last=-1;t<p.end;t+=Q/4){assert.ok(at(t)>last);last=at(t)}
});
test('diatonic steps follow the key across octaves',()=>{
 const k=keyOf('Dm');
 assert.equal(k.fifths,-1);
 assert.equal(diatonic(69,1,k),70);assert.equal(diatonic(70,1,k),72);assert.equal(diatonic(60,-1,k),58);assert.equal(diatonic(62,7,k),74);
});
test('player: legato joins, chords stay together, light kit is small',()=>{
 const {index}=fake(),p=piece('@vln1 1 {leg mf} c5:4 d5 e5 r | [c5 e5]:1\n@hn 1 {mf} c4:1');
 const v=perform(p,p.parts[0],index);
 assert.ok(v.filter(x=>x.glide<0).length>=2);
 const chord=v.filter(x=>x.curveFrom>3.9).map(x=>x.curveFrom); // players land together, within a few ms
 assert.ok(chord.length>=2&&Math.max(...chord)-Math.min(...chord)<.015);
 assert.deepEqual(perform(p,p.parts[0],index),v); // the same piece always sounds the same
 const horns=perform(p,p.parts[1],index),one=perform(p,p.parts[1],index,{light:true});
 assert.ok(horns.length>one.length);assert.equal(one.length,1);
 const g=index.groups[instruments.vln1.arts.sus];assert.ok(takesOf(g,true).length<g.takes.length);
});
test('render: right pitch, no gap while looping, level follows the curve',()=>{
 const {index,load}=fake(),p=piece('@vln1 1 {p <} a4:1~ | a4:1~ | {ff} a4:1');
 const s=stem(p,p.parts[0],index,load,13),rms=(a,b)=>{let q=0;for(let i=a*RATE;i<b*RATE;i++)q+=s.L[i|0]**2;return Math.sqrt(q/(b-a)/RATE)};
 assert.ok(Math.abs(1200*Math.log2(hzOf(s.L,RATE*2)/440))<12);
 assert.ok(rms(8,9)>rms(1,2)*2);
 for(let t=1;t<11;t+=.1)assert.ok(rms(t,t+.05)>1e-4,'音が途切れない '+t);
});
test('master reaches the target loudness under the ceiling and listen names parts',()=>{
 const {index,load}=fake(),p=piece('@vln1 1 {f} a4:1 | c5:1\n@hn 1 {f} c4:1 | c4:1\n@perc 1 {ff} bd:4 bd bd bd | [bd crash]:1');
 const stems=p.parts.map(x=>stem(p,x,index,load,11)),out=master(stems,p),r=listen(p,out,stems);
 assert.ok(Math.abs(r.loudness.integrated+16)<1,String(r.loudness.integrated));
 assert.ok(r.loudness.peak<=-1);
 assert.equal(r.parts.length,4);assert.equal(r.sections[0].bars,'1-2');
 for(const x of [...out.L,...out.R])if(!Number.isFinite(x))assert.fail('壊れた値');
});
test('limiter, convolution and loudness agree with their definitions',()=>{
 const L=new Float32Array(4800).fill(.1),R=L.slice();L[2000]=3;limit(L,R,.8);assert.ok(Math.max(...L)<=.8001);
 const x=Float32Array.from({length:300},(_,i)=>Math.sin(i)),y=Float32Array.from({length:300},(_,i)=>Math.cos(i*.3)),h=Float32Array.of(.5,0,.25,-.1),g=Float32Array.of(0,1),[a,b]=convolve(x,y,h,Float32Array.of(0,1,0,0));
 for(const i of [0,5,150,299]){assert.ok(Math.abs(a[i]-h.reduce((s,v,k)=>s+v*(x[i-k]??0),0))<1e-5);assert.ok(Math.abs(b[i]-(y[i-1]??0))<1e-5)}
 const s=Float32Array.from({length:RATE*4},(_,i)=>Math.sin(2*Math.PI*997*i/RATE)),z=new Float32Array(s.length);
 assert.ok(Math.abs(loudness(s,z,RATE).integrated+3.01)<.4,String(loudness(s,z,RATE).integrated));
});
test('recordings: labels, and damaged files are refused',()=>{
 assert.deepEqual(label('MOHorn_stac_A#1_v3_rr2.wav'),{name:34,layer:3,take:2});
 assert.equal(label('LLVln_Pizz_A3_f_RR1.wav').name,57);
 assert.throws(()=>wav(Buffer.from('not a wav file at all')),/WAV/);
 assert.throws(()=>wav(Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVEfmt '),Buffer.alloc(4)])));
});
test('the sample piece is valid and stays in every range',()=>{
 const p=parse(readFileSync(new URL('../engine/pieces/dawn-fleet.txt',import.meta.url),'utf8'));
 assert.equal(p.bars,38);assert.equal(p.parts.length,24);
 for(const x of p.parts)assert.ok(x.notes.length,x.id);
 for(const [name,bars,parts] of [['neon-rain',36,11],['afternoon-highway',30,7]]){const q=parse(readFileSync(new URL('../engine/pieces/'+name+'.txt',import.meta.url),'utf8'));assert.equal(q.bars,bars);assert.equal(q.parts.length,parts);assert.deepEqual(q.parts.filter(x=>!x.notes.length).map(x=>x.id),[])}
});
test('an instrument made from a relative takes its notes from the shifted place',()=>{
 const {index}=fake(),at=(inst,note)=>{const p=parse('part x inst='+inst+'\n@x 1 '+note+':1');return perform(p,p.parts[0],index,{light:true})[0]};
 // A tuba take an octave lower becomes a euphonium; both land on the written pitch.
 for(const [inst,note,midi,root] of [['euph','c4',60,48],['bsax','c3',48,60],['bcl','c3',48,60],['tsax','c4',60,60]]){const v=at(inst,note);assert.equal(v.take.root,root,inst);assert.ok(Math.abs(12*Math.log2(v.ratio)+root-midi)<.2,inst)}
 for(const [id,i] of Object.entries(instruments)){assert.ok(i.range[0]<i.range[1],id);for(const a of Object.keys(i.arts??{}))assert.ok(articulations[a],id+' '+a)}
 assert.ok(needed().includes(instruments.asax.arts.sus)&&needed().includes('perc/bd'));
});
