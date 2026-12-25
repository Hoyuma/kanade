// 原譜の画像の白い紙。画素は合成。
import test from 'node:test';
import assert from 'node:assert/strict';
import {whiten} from '../app/print-pages.mjs';
const page=(W,H,f)=>{const d=new Uint8ClampedArray(W*H*4);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const [r,g,b]=f(x,y),i=(y*W+x)*4;d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=255}return d};
const tone=(d,W,x,y)=>d[(y*W+x)*4];
test('黄ばみ・影・雑音のある紙は白く、線は切れずに残る',()=>{
 let n=7;const noise=()=>((n=n*48271%2147483647)%17)-8,W=320,H=256,line=(x,y)=>y%64===30&&x>20,shade=x=>1-.35*x/W;
 const d=whiten(page(W,H,(x,y)=>{const k=shade(x),v=noise();return line(x,y)?[70*k+v,66*k+v,60*k+v]:[238*k+v,226*k+v,200*k+v]}),W,H);let paper=0,ink=0,lost=0,dirt=0;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(line(x,y)){ink++;if(tone(d,W,x,y)>85)lost++}else{paper++;if(tone(d,W,x,y)!==255)dirt++}
 assert.equal(lost,0,lost+'/'+ink);assert.ok(dirt/paper<.002,dirt+'/'+paper);
 assert.deepEqual([...new Set(d.filter((_,i)=>i%4!==3))].filter(v=>![0,85,170,255].includes(v)),[]);
});
test('太い黒の中も、まわりの紙と比べるので白く抜けない',()=>{const W=256,H=256,d=whiten(page(W,H,(x,y)=>x>=64&&x<128&&y>=64&&y<160?[30,30,30]:[245,245,245]),W,H);for(let y=66;y<158;y+=5)for(let x=66;x<126;x+=5)assert.equal(tone(d,W,x,y),0);assert.equal(tone(d,W,10,10),255)});

const {takePrint}=await import('../app/print-store.mjs'),{cleanAbout,forPhone,joinAbout,paperGoes,paperToPhone,sharePdf}=await import('../app/about.mjs'),{choose}=await import('../app/sound-send.mjs');
test('許した曲だけ送る。印がなければ送らず、許しも取り消しも端末どうしで伝わる',()=>{
 for(const none of [null,{},cleanAbout({}),cleanAbout({paper:['yes',5,'x']}),{paper:[1,5,'user']}])assert.ok(!paperGoes(none));const off=paperToPhone({},false,1000),on=paperToPhone(off,true,900);assert.ok(!paperGoes(off)&&paperGoes(on)&&on.paper[1]>off.paper[1]);
 assert.ok(!paperGoes(cleanAbout(forPhone(off))));assert.ok(!paperGoes(joinAbout({},cleanAbout(off))));assert.ok(paperGoes(joinAbout(off,on)));assert.equal(cleanAbout({paper:['yes',5,'x']}).paper,undefined);
 assert.ok(paperGoes(cleanAbout(forPhone(on))));
 // PDF の許可とは別のもの。どちらかを許しても、もう一方は許したことにならない
 assert.ok(!paperGoes(sharePdf({},true)));assert.equal(forPhone(paperToPhone({},true)).share,undefined);
});
test('消した荷物は、作りかけの今の版ではなく、その版を送り直す',()=>{
 const p={piece:'p-1',version:9,on:true,due:true,want:false,changed:new Date().toISOString(),finished:null};assert.equal(choose({...p,again:7}),7);assert.equal(choose({...p,again:7},{force:'p-1'}),9);assert.equal(choose({...p,again:7,on:false,due:false}),null);assert.equal(choose({...p,again:null}),null);
});
test('壊れた画像は受け取らず、音だけにする',()=>{
 const good={v:1,form:'x',map:null,pages:[{n:0,w:10,h:20,small:'AAAA',full:'AAAAAAAA'}]},g=takePrint(good);assert.equal(g.row.size,9);assert.deepEqual(g.row.pages,[{n:0,w:10,h:20,full:true}]);
 for(const bad of [null,{},{...good,v:2},{...good,pages:[]},{...good,pages:[{...good.pages[0],small:'<svg>'}]},{...good,pages:[{...good.pages[0],w:'9'}]},{...good,map:{pages:[]}}])assert.equal(takePrint(bad),null);
});
const {noteBody}=await import('../app/sound-parcel.mjs');
test('スマホからの頼みは、許す・やめるのどちらかだけを運ぶ',()=>{
 const n={piece:'p-00000001',rev:1,kind:'send'};assert.equal(noteBody({...n,paper:true}).paper,true);assert.equal(noteBody({...n,paper:false}).paper,false);assert.ok(!('paper' in noteBody(n)));assert.throws(()=>noteBody({...n,paper:'yes'}));assert.equal(noteBody({...n,paper:true,cancel:true}).cancel,true);
});
