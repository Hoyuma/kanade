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
