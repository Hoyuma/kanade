import {test} from 'node:test';import assert from 'node:assert/strict';
let Kind;globalThis.AudioWorkletProcessor=class{constructor(){this.port={onmessage:null,sent:[],postMessage(m){this.sent.push(m)}}}};globalThis.registerProcessor=(_,k)=>Kind=k;globalThis.currentTime=0;
await import('../app/light-worklet.mjs');
const RATE=24000,sine=(hz,seconds)=>Float32Array.from({length:RATE*seconds},(_,i)=>.4*Math.sin(2*Math.PI*hz*i/RATE));
/** Plays n samples and gives them back. */
function rig(tracks){
 const p=new Kind(),say=m=>p.port.onmessage({data:m});say({tracks,gains:tracks.map(()=>1),speed:1,loop:null});
 const run=n=>{const out=new Float32Array(n);for(let i=0;i<n;i+=128){const a=new Float32Array(128),b=new Float32Array(128);p.process([],[[a,b]]);globalThis.currentTime+=128/RATE;out.set(a.subarray(0,Math.min(128,n-i)),i)}return out};
 return {p,say,run};
}
const most=x=>x.reduce((a,b)=>Math.max(a,b)),least=x=>x.reduce((a,b)=>Math.min(a,b));
const loud=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length),pitch=x=>{let n=0;for(let i=1;i<x.length;i++)if(x[i-1]<0&&x[i]>=0)n++;return n/(x.length/RATE)};
// Every sample says where it is from: a slow ramp in one track, its double in the other.
const ramp=k=>Float32Array.from({length:RATE*20},(_,i)=>k*i/(RATE*20));
test('等速では元の音がそのまま出て、2つのパートは1標本もずれない',()=>{
 const {say,run,p}=rig([[ramp(.4)],[ramp(-.4)]]);say({on:true,at:RATE*3,order:1});run(2048);let x=run(RATE*8);assert.ok(most(x.map(Math.abs))<1e-5); // 打ち消し合う
 say({gains:[1,0]});run(1024);x=run(RATE);const step=.4/(RATE*20);for(let i=1;i<x.length;i++)assert.ok(Math.abs(x[i]-x[i-1]-step)<1e-6);
 const m=p.port.sent.at(-1),here=x.at(-1)/step;assert.ok(Math.abs(m.at-here)<RATE*.05,'伝える位置 '+m.at+' 実際 '+here);
});
test('止めると約0.05秒で無音になり、動かすと指した所から鳴る',()=>{
 const {say,run}=rig([[sine(440,20)]]);say({on:true,at:0,order:1});run(4096);say({on:false,order:2});run(1200);assert.equal(loud(run(4096)),0);
 const r=rig([[ramp(.4)]]);let order=0;for(const s of [12,2,17,.5]){r.say({on:true,at:RATE*s,order:++order});r.run(2048);const x=r.run(128)[0]/(.4/(RATE*20));assert.ok(Math.abs(x/RATE-s-2048/RATE)<.03,s+' → '+x/RATE)}
});
test('どんな順の連打でも、最後が「止める」なら無音、最後が「鳴らす」なら鳴る',()=>{
 const {say,run}=rig([[sine(300,20)]]);let k=7,order=0;const rnd=()=>(k=k*16807%2147483647)/2147483647;
 for(let round=0;round<40;round++){for(let i=0;i<12;i++){say(rnd()<.5?{on:false,order:++order}:{on:true,at:rnd()*RATE*15,order:++order});if(rnd()<.6)run(128*(1+Math.floor(rnd()*6)))}const last=round%2;say(last?{on:true,at:RATE*5,order:++order}:{on:false,order:++order});run(1400);assert.equal(loud(run(2048))>.05,!!last,'round '+round)}
});
test('速さを変えても高さは変わらず、進み方は速さのとおり',()=>{
 for(const speed of [.5,.7,.9]){const {say,run,p}=rig([[sine(440,20)]]);say({speed});say({on:true,at:0,order:1});run(2048);const x=run(RATE*4);assert.ok(Math.abs(pitch(x)-440)<4,speed+' 倍で '+pitch(x)+'Hz');assert.ok(loud(x)>.24&&loud(x)<.32,'大きさ '+loud(x));const at=p.port.sent.at(-1).at/RATE;assert.ok(Math.abs(at-4*speed)<.12,speed+' 倍で '+at+'秒')}
});
test('くり返しは範囲を出ず、消したパートは聞こえない。終わりは1度だけ伝える',()=>{
 const {say,run,p}=rig([[ramp(.4)],[sine(500,20)]]);say({gains:[1,0]});say({loop:[RATE*4,RATE*5]});say({on:true,at:RATE*4,order:1});run(2048);const x=run(RATE*6).map(v=>v/(.4/20));assert.ok(least(x)>3.9&&most(x)<5.06,least(x)+'〜'+most(x));
 say({loop:null});say({on:true,at:RATE*19.8,order:2});run(RATE);assert.equal(p.port.sent.filter(m=>m.ended).length,1);assert.equal(loud(run(2048)),0);
});
