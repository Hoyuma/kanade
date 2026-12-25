// 原譜と小節の突き合わせ。紙面も曲も乱数で作った合成。
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {cpSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {Q,settle,emptyPiece} from '../engine/notation.mjs';
import {detect,wrongWay} from '../app/print-detect.mjs';
import {checkMap,checkPin,formOf,mapOf,marksOf,movedBars,movedPins,nextOf,pinOn,placeOf,placesOn,runsOn,withPin} from '../app/print-map.mjs';
import {doubtful,headsToRead,proven} from '../app/print-numbers.mjs';
import {keepPrint,pinPrint,printOf,seenOf} from '../tools/piece-print.mjs';
// The app folder is served flat with the engine beside it, as the build does.
const flat=mkdtempSync(join(tmpdir(),'kanade-fit-'));cpSync('app/print-fit.mjs',join(flat,'print-fit.mjs'));for(const f of readdirSync('engine').filter(f=>f.endsWith('.mjs')))writeFileSync(join(flat,'engine-'+f),readFileSync('engine/'+f,'utf8').replace(/from '\.\//g,"from './engine-"));
const {fit}=await import(pathToFileURL(join(flat,'print-fit.mjs')));test.after(()=>rm(flat,{recursive:true,force:true}));
const random=seed=>()=>(seed=(seed*48271)%2147483647)/2147483647,insts=['fl','ob','cl','bn','hn','tp'];
/** Printed bars, each with an onset pattern for every part. */
function printed(n,seed=5,parts=6){const r=random(seed);for(let i=0;i<9;i++)r();return Array.from({length:n},()=>Array.from({length:parts},()=>r()<.15?[]:Array.from({length:[1,2,4,8][Math.floor(r()*4)]},(_,i,a)=>[i,60+Math.floor(r()*14)])))}
function pieceOf(bars,order){
 const p={...emptyPiece(),bars:order.length,parts:insts.map((inst,k)=>({id:inst,inst,name:inst,dynamics:[],notes:order.flatMap((b,i)=>bars[b][k].map(([j,midi],_,a)=>({at:i*4*Q+j*4*Q/a.length,dur:4*Q/a.length,midi,art:'sus'})))}))};return settle(p);
}
/** What detect() would find on clean pages: `per` bars in a system, two systems on a page. */
function paper(bars,{per=4,signs={},lose=[]}={}){
 const p=10,w=200,pages=[];
 for(let s=0;s*per<bars.length;s++){
   if(s%2===0)pages.push({w:200*per+200,h:1600,W:200*per+200,H:1600,p,rot:0,skew:0,up:1,systems:[]});const own=bars.slice(s*per,s*per+per),x0=100,first=135,y=insts.map((_,k)=>Array(3).fill(100+(s%2)*750+k*110)),edge=[first,...own.map((_,i)=>first+w*(i+1))];
   const cand=own.flatMap((_,i)=>{const b=s*per+i;return lose.includes(b)?[]:[{x:edge[i+1],s:1,g:1,side:0,thick:signs[b]?.end||signs[b+1]?.start?1.2:.4,dl:signs[b]?.end?1:0,dr:signs[b+1]?.start?1:0}]});
   const heads=insts.map((_,k)=>own.flatMap((b,i)=>b[k].map(([j,m],_,a)=>[edge[i]+w*(.12+.8*j/a.length),(m-66)*7/12]))),ink=insts.map((_,k)=>{const l=new Array(25*per+25).fill(0);own.forEach((b,i)=>{for(let x=edge[i]+10;x<edge[i]+w-10;x+=8)l[x>>3]+=b[k].length?20+b[k].length*4:1});return l});
   pages.at(-1).systems.push({x0,x1:edge.at(-1),slant:0,y0:y[0][0]+275,y,cand,heads,ink});
 }
 return pages;
}
const seq=(...l)=>l.flatMap(([a,z])=>Array.from({length:z-a+1},(_,i)=>a+i)),spots=(r,per=4)=>r.bars.map(b=>b.sys==null?null:b.sys*per+Math.round((b.x0-135)/200));
test('順に読む曲は、全部の小節が自分の場所に乗り、確かになる',()=>{const b=printed(24),o=seq([0,23]),r=fit(pieceOf(b,o),paper(b));assert.deepEqual(spots(r),o);assert.ok(r.bars.every(b=>b.sure))});
test('反復は同じ場所へ戻り、2回目と分かる',()=>{const b=printed(24),o=seq([0,11],[4,23]),r=fit(pieceOf(b,o),paper(b,{signs:{4:{start:1},11:{end:1}}}));assert.deepEqual(spots(r),o);assert.equal(r.bars[14].pass,2);assert.equal(r.bars.map(b=>b.pass).join(''),'1'.repeat(12)+'2'.repeat(8)+'1'.repeat(12))});
test('D.S. で戻り、コーダへ飛ぶ曲をたどれる',()=>{const b=printed(32,11),o=seq([0,25],[6,15],[26,31]),r=fit(pieceOf(b,o),paper(b));assert.deepEqual(spots(r),o)});
test('見落とした小節線の所は、確かと言わない',()=>{const b=printed(24),o=seq([0,23]),r=fit(pieceOf(b,o),paper(b,{lose:[9]}));r.bars.forEach((x,i)=>{if(x.sure)assert.equal(spots(r)[i],i)});assert.ok(r.bars.some(x=>!x.sure));assert.ok(r.bars.filter((x,i)=>spots(r)[i]===i).length>=20)});
test('打ち込みにだけある小節は、原譜にないとし、周りを確かにしない',()=>{const b=printed(24),o=seq([0,23]),p=pieceOf(b,o);for(const q of p.parts)for(const n of q.notes)if(n.at>=9*4*Q)n.at+=4*Q;p.bars++;const r=fit(settle(p),paper(b)),s=spots(r);assert.equal(s[9],null);assert.deepEqual(s.filter(v=>v!=null),o);assert.ok(!r.bars[8].sure&&!r.bars[10].sure)});
test('総譜の後ろのパート譜には迷い込まない',()=>{const b=printed(24),o=seq([0,23]),pages=paper(b),alone=pages.map(g=>({...g,systems:g.systems.map(s=>({...s,y:s.y.slice(0,1),heads:s.heads.slice(0,1),ink:s.ink.slice(0,1)}))})),r=fit(pieceOf(b,o),[...pages,...alone]);assert.deepEqual(spots(r),o);assert.ok(r.systems.every(s=>s.page<pages.length))});
test('五線のない PDF や音のない曲でも止まらない',()=>{const b=printed(8),none=[{w:9,h:9,p:0,rot:0,skew:0,systems:[]}],r=fit(pieceOf(b,seq([0,7])),none);assert.equal(r.bars.length,8);assert.ok(r.bars.every(x=>x.sys==null&&!x.sure));const quiet=pieceOf(b,seq([0,7]));for(const p of quiet.parts)p.notes=[];assert.equal(fit(quiet,paper(b)).systems.length,0);assert.deepEqual(mapOf(r,none).systems,[])});
/** A page of plain staves with bar lines and heads, as grey dots. */
function draw({turn=0,lean=0}={}){
 const W=900,H=1200,p=12,g=new Uint8Array(W*H).fill(245),dot=(x,y)=>{const c=Math.cos(lean),s=Math.sin(lean),X=Math.round(W/2+(x-W/2)*c-(y-H/2)*s),Y=Math.round(H/2+(x-W/2)*s+(y-H/2)*c);if(X>=0&&Y>=0&&X<W&&Y<H)g[Y*W+X]=20},fill=(x,y,w,h)=>{for(let j=0;j<h;j++)for(let i=0;i<w;i++)dot(x+i,y+j)},r=random(77),lines=[300,480,660,820];
 for(const top of [150,680]){for(let s=0;s<4;s++){const y=top+s*100;for(let k=0;k<5;k++)fill(100,y+k*p,720,2);for(let i=0;i<14;i++)fill(105+(i%3)*5,y-6+i*5,14,5);for(const [i,x] of [150,...lines.slice(0,3)].entries())for(let n=0;n<3;n++){const X=x+22+n*(lines[i]-x-30)/3,Y=y+Math.floor(r()*9)*6-5;fill(Math.round(X),Y,15,11)}}for(const x of [98,...lines])fill(x,top,3,300+4*p+2)}
 if(!turn)return [g,W,H];const o=new Uint8Array(W*H);if(turn===180){g.forEach((v,i)=>{o[W*H-1-i]=v});return [o,W,H]}for(let y=0;y<H;y++)for(let x=0;x<W;x++)o[x*H+H-1-y]=g[y*W+x];return [o,H,W];
}
test('段と小節線を画素から見つける。横向き・逆さ・傾きも直す',()=>{
 for(const [o,rot] of [[{},0],[{turn:90},90],[{turn:180},180],[{lean:.008},0]]){const d=detect(...draw(o));assert.equal(d.rot,rot,JSON.stringify(o));assert.ok(Math.abs(d.p-12)<.6);assert.deepEqual(d.systems.map(s=>s.y.length),[4,4],JSON.stringify(o));for(const s of d.systems){const x=s.cand.filter(c=>c.s>.8&&c.x>140).map(c=>c.x);assert.equal(x.length,4,JSON.stringify([o,x]));x.forEach((v,i)=>assert.ok(Math.abs(v-[300,480,660,820][i])<9,JSON.stringify([o,x])))}if(o.lean)assert.ok(Math.abs(d.skew-.008)<.003)}
 assert.deepEqual(detect(new Uint8Array(400*400).fill(255),400,400).systems,[]);
 assert.deepEqual(wrongWay([{up:1,rot:0},{up:1.2,rot:0},{up:.1,rot:180}]),{want:0,again:[2]});
});
test('表は割合で持ち、同じ場所の小節をまとめ、押すたびに次の回へ進む',()=>{
 const b=printed(16),o=seq([0,7],[4,15]),pages=paper(b,{signs:{4:{start:1},7:{end:1}}}),piece=pieceOf(b,o),m=checkMap(JSON.parse(JSON.stringify(mapOf(fit(piece,pages),pages))));
 assert.deepEqual(placesOn(m,0).map(p=>p.bars),[[1],[2],[3],[4],[5,9],[6,10],[7,11],[8,12]]);assert.equal(nextOf([5,9],1),5);assert.equal(nextOf([5,9],5),9);assert.equal(nextOf([5,9],9),5);assert.equal(placeOf(m,13).page,1);
 m.bars[2]=null;assert.equal(placeOf(m,3).exact,false);assert.equal(placeOf(m,3).a,placeOf(m,2).a);assert.notEqual(formOf(piece),formOf({...piece,bars:3}));
 for(const bad of [null,{},{...m,bars:[{at:99,a:0,b:1}]},{...m,systems:[{page:0,top:-1,bottom:1,left:0,right:1}]}])assert.throws(()=>checkMap(bad));
});
test('控えは元の PDF と結び付き、替わった PDF・壊れたファイルは使わない',async()=>{
 const home=await mkdtemp(join(tmpdir(),'kanade-print-'));try{
   const dir=join(home,'x');await mkdir(dir);let hash='a'.repeat(64);const store={dir:()=>dir,meta:async()=>({about:{pdf:[{hash}]}}),inner:{replace:writeFile,locked:(id,f)=>f()}},b=printed(8),pages=paper(b),piece=pieceOf(b,seq([0,7])),map=mapOf(fit(piece,pages),pages),form=formOf(piece);
   assert.deepEqual(await printOf(store,'x'),{pdf:false});await writeFile(join(dir,'source-'+hash.slice(0,32)+'.pdf'),'%PDF-');assert.equal((await printOf(store,'x')).print,null);
   await keepPrint(store,'x',{form,map,pages,source:hash});assert.deepEqual((await printOf(store,'x')).print,{form,map:JSON.parse(JSON.stringify(map))});assert.equal((await seenOf(store,'x')).pages.length,pages.length);
   await assert.rejects(keepPrint(store,'x',{form,map,source:'b'.repeat(64)}),/替わりました/);await assert.rejects(keepPrint(store,'x',{form,map:{},source:hash}));assert.ok(!/title|曲名/.test(await readFile(join(dir,'print.json'),'utf8')));
   await writeFile(join(dir,'print-seen.json.gz'),'broken');assert.equal((await seenOf(store,'x')).pages,null);
   // 決めた段は別のファイルに残り、表を作り直しても、PDF を替えて戻しても消えない。AI の案は、利用者が決めた段を動かさない
   const marks=marksOf(piece),at={page:0,top:map.systems[0].top};await pinPrint(store,'x',{source:hash,marks,set:{...at,bar:2}},'yui');assert.equal((await printOf(store,'x')).user.pins[0].by,'yui');
   await pinPrint(store,'x',{source:hash,marks,set:{...at,bar:1,runs:[[1,[.1,.3]]],by:'yui'}});let u=(await printOf(store,'x')).user;assert.deepEqual([u.pins.length,u.pins[0].by,u.pins[0].bar],[1,'user',1]);
   await pinPrint(store,'x',{source:hash,marks,set:{...at,bar:3}},'claude');await pinPrint(store,'x',{source:hash,marks,drop:at},'claude');assert.equal((await printOf(store,'x')).user.pins[0].bar,1);
   await assert.rejects(pinPrint(store,'x',{source:hash,marks,set:{...at,bar:0}}));await assert.rejects(pinPrint(store,'x',{source:'b'.repeat(64),marks}),/替わりました/);
   const kept=await readFile(join(dir,'print-user.json'),'utf8');await writeFile(join(dir,'print-user.json'),'{');u=await printOf(store,'x');assert.ok(u.pdf&&u.user===null&&/読めません/.test(u.lost));await assert.rejects(pinPrint(store,'x',{source:hash,marks,drop:at}),/読めません/);assert.equal(await readFile(join(dir,'print-user.json'),'utf8'),'{');await writeFile(join(dir,'print-user.json'),kept);
   hash='c'.repeat(64);await writeFile(join(dir,'source-'+hash.slice(0,32)+'.pdf'),'%PDF-');assert.equal((await printOf(store,'x')).print,null);
 }finally{await rm(home,{recursive:true,force:true})}
});

const topOf=(r,pages,s)=>mapOf(r,pages).systems[s].top;
test('決めた段は動かず、周りの点線も減る',()=>{
 // 同じ小節ばかりが続き、原譜で1小節分の線が抜けている
 const b=printed(24),flat=b[6];for(let i=7;i<18;i++)b[i]=flat;const o=seq([0,23]),pages=paper(b,{lose:[10]}),p=pieceOf(b,o),r=fit(p,pages),loose=r.bars.filter(x=>!x.sure).length;assert.ok(loose>0);
 const pin={page:1,top:topOf(r,pages,3),bar:13},q=fit(p,pages,[pin]);assert.equal(q.bars[12].sys,3);assert.ok(q.bars.filter(x=>!x.sure).length<=loose);
 // 見立てと違う番号でも、利用者の決定が勝つ
 const odd=fit(p,pages,[{...pin,bar:15}]);assert.equal(odd.bars[14].sys,3);assert.ok(!odd.bars.some((x,i)=>i<14&&x.sys===3),JSON.stringify([r.near,odd.bars.map(x=>[x.bar,x.sys,x.x0])]));assert.ok(r.near[3].includes(13));
 // 区切りまで確かめた段は、線の数が怪しくても点線にしない
 const s2=r.systems[2],run=r.bars.filter(x=>x.sys===2).map(x=>x.bar),seen={page:s2.page,top:topOf(r,pages,2),bar:run[0],runs:[[run[0],[...run.map(b=>r.bars[b-1].x0/1000),r.bars[run.at(-1)-1].x1/1000]]]},w=fit(p,pages,[seen]);assert.ok(w.bars.filter(x=>x.sys===2).every(x=>x.sure));
 // 確かめたのは一部だけなら、同じ段の残りは点線のまま
 const part=fit(p,pages,[{...seen,runs:[[run[0],seen.runs[0][1].slice(0,3)]]}]);assert.ok(part.bars.filter(x=>x.bar<run[0]+2&&x.sys===2).every(x=>x.sure)&&!part.bars.filter(x=>x.sys===2).every(x=>x.sure));
 // 線ごとに順に並べると決めれば、そのとおりの位置に置く
 const e=r.even[3].map(x=>x/1000),k=fit(p,pages,[{page:1,top:topOf(r,pages,3),bar:13,runs:[[13,e]]}]);assert.deepEqual(k.bars.slice(12,16).map(x=>[x.sys,x.x0,x.sure]),[[3,135,true],[3,335,true],[3,535,true],[3,735,true]]);
});
test('小節を足す・消す・直すと、決めた番号も付いていく',()=>{
 const m=(...l)=>l.map(String);assert.equal(movedBars(m(1,2,3,4,5),m(1,2,9,3,4,5))(4),5);assert.equal(movedBars(m(1,2,3,4,5),m(1,4,5))(5),3);assert.equal(movedBars(m(1,2,3,4,5),m(1,2,8,4,5))(3),3);
 const user={marks:m(1,2,3,4,5,6),pins:[{page:0,top:.1,bar:3,runs:[[3,[.2,.4,.6,.8]]],by:'user'}]};assert.deepEqual(movedPins(user,m(9,1,2,3,4,5,6))[0],{page:0,top:.1,by:'user',bar:4,runs:[[4,[.2,.4,.6,.8]]]});
 // 決めた範囲の中に小節が入ったら、最初の番号だけを残し、区切りは聞き直す
 assert.deepEqual(movedPins(user,m(1,2,3,9,4,5,6))[0],{page:0,top:.1,by:'user',bar:3});
 const b=printed(6),p=pieceOf(b,seq([0,5])),q=pieceOf(b,[0,0,1,2,3,4,5]);assert.equal(marksOf(p).length,6);assert.equal(movedBars(marksOf(p),marksOf(q))(6),7);
 const one=withPin([],{page:0,top:.1,bar:3,by:'user'});assert.equal(withPin(one,{page:0,top:.11,bar:5,by:'yui'})[0].bar,3);assert.equal(withPin(one,{page:0,top:.11,bar:5,by:'user'})[0].bar,5);assert.equal(pinOn(one,{page:0,top:.5}),undefined);assert.throws(()=>checkPin({page:0,top:.1,bar:4,runs:[[4,[.3,.1]]]}));
});
test('2回弾く段は、両方の回を一度に確かめられる',()=>{
 const b=printed(24),o=seq([0,11],[4,23]),pages=paper(b,{signs:{4:{start:1},11:{end:1}}}),p=pieceOf(b,o),r=fit(p,pages),cut=a=>[a,[...[0,1,2,3].map(i=>r.bars[a-1+i].x0/1000),r.bars[a+2].x1/1000]],pin={page:0,top:topOf(r,pages,1),bar:5,runs:[cut(5),cut(13)]};
 const q=fit(p,pages,[checkPin(pin)]);assert.deepEqual(spots(q),o);assert.ok(q.bars.filter(x=>x.sys===1).length===8&&q.bars.every(x=>x.sys!==1||x.sure));
});
test('2回目に飛ばす1番かっこがあっても、確かめた枠は広がらない',()=>{
 // 4〜7 を反復し、2回目は 7（1番かっこ）を飛ばして 8 へ
 const b=printed(24),o=seq([0,7],[4,6],[8,23]),pages=paper(b,{per:8,signs:{4:{start:1},7:{end:1}}}),p=pieceOf(b,o),r=fit(p,pages),m=mapOf(r,pages);assert.deepEqual(spots(r,8),o);
 const l=runsOn(m,0);assert.deepEqual(l.map(v=>[v[0],v[1].length-1]),[[1,8],[9,3]]);const gap=mapOf({...r,bars:r.bars.map(x=>x.bar===10?{...x,x1:x.x1-50}:x)},pages);assert.deepEqual(runsOn(gap,0).map(v=>v[0]),[1,9,11]);
 const q=fit(p,pages,[checkPin({page:0,top:m.systems[0].top,bar:1,runs:l})]);assert.deepEqual(q.bars.map(x=>[x.x0,x.x1]),r.bars.map(x=>[x.x0,x.x1]));
});
test('印刷の番号は、確かな段まで切れ目なくつながるときだけ、点線の段を決める',()=>{
 // 4小節ずつ6段。2・3段目が点線
 const base=()=>({pages:[{turn:0,lean:0}],systems:Array.from({length:6},(_,i)=>({page:0,top:i*.15,bottom:i*.15+.1,left:.1,right:.9,near:[],even:[.1,.3,.5,.7,.9]})),bars:Array.from({length:24},(_,b)=>({at:b/4|0,a:.1+.2*(b%4),b:+(.3+.2*(b%4)).toFixed(5),...([1,2].includes(b/4|0)?{doubt:1}:{})}))});
 const m=base();for(const b of m.bars)b.a=+b.a.toFixed(5);const n=(...l)=>new Map(l);assert.deepEqual(doubtful(m),[1,2]);assert.deepEqual(headsToRead(m),[0,1,2,3]);
 assert.deepEqual(proven(m,n([1,5],[2,9],[3,13])),[1,2]);assert.deepEqual(proven(m,n([3,13])),[1,2],'最初の段は1から');
 // 番号が1つだけ、数が合わない、別の数字を拾った
 assert.deepEqual(proven(m,n([2,9])),[1]);assert.deepEqual(proven(m,n([1,5],[2,10],[3,14])),[2],'2段目には線の見落としがあるので、残す');assert.deepEqual(proven(m,n([1,5],[2,10],[3,15])),[]);assert.deepEqual(proven(m,n([1,120],[3,13])),[1,2]);assert.deepEqual(proven(m,n()),[]);
 // 総数は合うが、枠がはっきりした線をまたぐ
 const wide=structuredClone(m);wide.bars[8].b=wide.bars[9].b;wide.bars[9].a=.52;wide.bars[9].b=.6;assert.ok(!proven(wide,n([1,5],[2,9],[3,13])).includes(2));
 // 間の小節が原譜になく、どちらの確かな段にも続かない
 const cut=structuredClone(m);cut.bars[4]=null;cut.bars[11]=null;assert.deepEqual(proven(cut,n([1,5],[2,8],[3,11])),[]);
});
