import {test} from 'node:test';import assert from 'node:assert/strict';import {balance,measure} from '../app/part-balance.mjs';
const RATE=24000,db=x=>20*Math.log10(x);
/** A tone with a beat in it, silent outside [from,to). */
const tone=(hz,level,from=0,to=12)=>Float32Array.from({length:RATE*12},(_,i)=>{const t=i/RATE;return t<from||t>=to?0:level*Math.sin(6.2832*hz*t)*(.7+.3*Math.sin(6.2832*3*t))});
const rms=(x,a,b)=>{let s=0;for(let i=a*RATE;i<b*RATE;i++)s+=x[i]**2;return Math.sqrt(s/((b-a)*RATE))},mixed=(l,g)=>l[0].map((_,i)=>l.reduce((s,x,k)=>s+x[i]*g[k],0)),peak=x=>x.reduce((a,b)=>Math.max(a,Math.abs(b)),0);
const run=(tracks,levels)=>balance(tracks.map(t=>measure(t,RATE)),levels);
test('埋もれたパートは「大きく」で、ほか全部と並ぶか少し上になる。割れず、全体の大きさもほぼ同じ',()=>{
 for(const below of [6,15,20]){
   const l=[tone(900,.55),tone(1200,.55*10**(-below/20),4,8)],g=run(l,['','up']),gap=db(rms(l[1],4,8)*g[1])-db(rms(l[0],4,8)*g[0]);assert.ok(gap>1&&gap<3,below+'dB 下 → '+gap.toFixed(1));
   assert.ok(peak(mixed(l,g))<=.98);const change=db(rms(mixed(l,g),4,8))-db(rms(mixed(l,[1,1]),4,8));assert.ok(change>-3&&change<1,'全体 '+change.toFixed(1)+'dB');
 }
});
test('もともと目立つパートは、上げすぎない',()=>{const l=[tone(900,.2),tone(1200,.5)],g=run(l,['','up']);assert.ok(Math.abs(db(g[1]/g[0])-6)<.1);assert.ok(peak(mixed(l,g))<=.98)});
test('2つを「大きく」にすると、どちらも残りに並ぶ。消したパートは数えない',()=>{
 const l=[tone(900,.5),tone(1200,.08),tone(700,.16),tone(1000,.4)],g=run(l,['','up','up','mute']);assert.equal(g[3],0);for(const k of [1,2]){const gap=db(rms(l[k],0,12)*g[k])-db(rms(l[0],0,12)*g[0]);assert.ok(gap>.5&&gap<4,k+' '+gap)}assert.ok(peak(mixed(l,g))<=.98);
});
test('「ふつう」だけなら元の音のまま。鳴らないパートや、ほかが無音でも壊れない',()=>{
 const l=[tone(900,.5),tone(1200,.1)];assert.deepEqual(run(l,['','']),[1,1]);assert.deepEqual(run(l,['','mute']),[1,0]);for(const x of [[tone(900,.5),tone(1,0)],[tone(1,0),tone(900,.5)]])assert.ok(run(x,['','up']).every(v=>Number.isFinite(v)&&v>0));
});
test('つまみは、自動で決めた差に足される。端まで動かしても、2つ上げても割れず、全体は急に変わらない',()=>{
 const l=[tone(900,.55),tone(1200,.06),tone(700,.3)].map(t=>measure(t,RATE)),raw=[tone(900,.55),tone(1200,.06),tone(700,.3)],gap=g=>db(g[1]/g[0]),zero=balance(l,['','up',''],[0,0,0]);assert.deepEqual(zero,balance(l,['','up','']));
 let last=null;for(let d=-12;d<=12;d++){const g=balance(l,['','up',''],[0,d,0]);assert.ok(Math.abs(gap(g)-gap(zero)-d)<.01,d+'');const all=mixed(raw,g),loud=db(rms(all,0,12));assert.ok(peak(all)<=.98);if(last!=null)assert.ok(Math.abs(loud-last)<1,d+' '+(loud-last));last=loud}
 for(const d of [[0,12,12],[0,-12,12],[0,-12,-12]])assert.ok(peak(mixed(raw,balance(l,['','up','up'],d)))<=.98);assert.deepEqual(balance(l,['','',''],[0,9,9]),[1,1,1]);
});
