// 作曲した曲への書き込みの記録、端末どうしの持ち寄り、クラウドの受け渡し。合成の書き込みだけを使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {arrive,blankInk,inkRecord,settled,write} from '../app/piece-ink.mjs';
import {inkOk,markOf} from '../app/ink-facts.mjs';
import {ink,inkLimits,inkTimes,setupInk} from '../cloud/ink.mjs';
let clock=1e12,n=0;const P='p-00000001',Q='p-00000002';
const stroke=(points=5,more={})=>({id:'k-'+(++n),kind:'pen',part:'vln1',staff:0,bar:3,color:1,at:new Date(clock+n).toISOString(),points:Array.from({length:points},(_,i)=>[i/points,.5]),...more}),word=text=>{const {points,...m}=stroke();return {...m,kind:'text',u:.2,v:-1,text}};
function relay(){
 const db=new DatabaseSync(':memory:');inkTimes.now=()=>clock;
 const sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):(s.run(...a),[]);return {toArray:()=>rows}}},lib={sql,storage:{transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}};setupInk(sql);
 const post=async(x,denied=false)=>{const body=typeof x==='string'?x:JSON.stringify(x),r=await ink(lib,new Request('https://x/',{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body))}}),()=>denied);return {status:r.status,json:r.status===200?await r.json():null}};
 return {post,sql,sum:()=>sql.exec('SELECT * FROM ink_sum').toArray()[0]};
}
function device(who){
 const d={who,seq:0,box:{},of:p=>d.box[p]??=blankInk(p),add(m,p=P){write(d.of(p),m.id,m,++clock,who);return m},wipe(id,p=P){write(d.of(p),id,null,Math.max(++clock,(d.of(p).rows[id]?.[0]??0)+1),who)},ids:(p=P)=>d.of(p).marks.map(m=>m.id),
   waiting:()=>Object.values(d.box).flatMap(r=>Object.keys(r.wait).map(id=>[r.piece,id,r.marks.find(m=>m.id===id)??null,...r.rows[id]])),
   async share(r,lost=false){let bytes=0;for(let i=0;i<99;i++){const facts=d.waiting().slice(0,20),a=await r.post({since:d.seq,facts});assert.equal(a.status,200);bytes+=JSON.stringify(a.json).length;if(lost)return;const rows=[...a.json.rows,...a.json.now];for(const p of new Set([...facts,...rows].map(f=>f[0]))){settled(d.of(p),facts.filter(f=>f[0]===p));arrive(d.of(p),rows.filter(f=>f[0]===p))}d.seq=a.json.seq;if(!a.json.more&&!d.waiting().length)return bytes}throw Error('終わらない')}};
 return d;
}
const same=(a,b,l=[P,Q])=>{for(const p of l)assert.deepEqual(a.of(p).marks,b.of(p).marks)};
test('前からある書き込みは全部残り、これから送るものになる',()=>{
 const old=[stroke(),word('やさしく')],r=inkRecord({piece:P,marks:old});assert.deepEqual(r.marks,old);assert.deepEqual(Object.keys(r.wait).sort(),old.map(m=>m.id).sort());assert.equal(inkRecord(r),r);assert.ok(old.every(m=>inkOk([P,m.id,m,...r.rows[m.id]])));
});
test('別々の端末で同時に書いても消しても、互いの書き込みは残る。3台目にも同じ順で届く',async()=>{
 const r=relay(),a=device('a'),b=device('b'),x=a.add(stroke());await a.share(r);await b.share(r);same(a,b);
 const y=a.add(word('静かに')),z=b.add(stroke(9,{kind:'marker'}));b.wipe(x.id);b.add(stroke(),Q);await b.share(r);await a.share(r);await b.share(r);same(a,b);assert.deepEqual(a.ids(),[y.id,z.id]);
 const c=device('c');await c.share(r);same(a,c);assert.equal(r.sql.exec('SELECT mark FROM ink_facts WHERE id=?',x.id).toArray()[0].mark,null,'消した線の中身はクラウドに残らない');
 // 消したあとの取り消しで戻したものも届く
 write(b.of(P),x.id,x,++clock,'b');await b.share(r);await a.share(r);same(a,b);assert.ok(a.ids().includes(x.id));
});
test('でたらめな操作と、応答の消失があっても、最後は全部の端末が同じになる',async()=>{
 let seed=5;const rnd=k=>(seed=seed*16807%2147483647)%k,r=relay(),l=['a','b','c'].map(device);
 for(let i=0;i<900;i++){const d=l[rnd(3)],p=[P,Q][rnd(2)],ids=d.ids(p);if(rnd(3))d.add(rnd(2)?stroke(2+rnd(9)):word('言葉'+i),p);else if(ids.length)d.wipe(ids[rnd(ids.length)],p);if(!rnd(9))await d.share(r,!rnd(4))}
 for(let i=0;i<2;i++)for(const d of l)await d.share(r);same(l[0],l[1]);same(l[0],l[2]);assert.ok(l[0].ids().length>50&&l.every(d=>!d.waiting().length));
 const s=r.sum(),real=r.sql.exec('SELECT count(*) AS rows,coalesce(sum(length(mark)),0) AS bytes FROM ink_facts').toArray()[0];assert.deepEqual([s.rows,s.bytes],[real.rows,real.bytes],'数えた量が合う');
});
test('送っている間に書いたものを失わない。進んだ時計は勝ち続けない。自分が送った線は送り返されない',async()=>{
 const r=relay(),a=device('a'),b=device('b'),x=a.add(stroke(3000)),facts=a.waiting(),reply=(await r.post({since:0,facts})).json;assert.ok(JSON.stringify(reply).length<200);a.wipe(x.id);settled(a.of(P),facts);arrive(a.of(P),[...reply.rows,...reply.now]);assert.deepEqual(a.ids(),[]);assert.equal(a.waiting().length,1);await a.share(r);await b.share(r);assert.deepEqual(b.ids(),[]);
 const y=stroke();write(a.of(P),y.id,y,clock+9e9,'a');await a.share(r);await b.share(r);assert.deepEqual(b.ids(),[y.id]);b.wipe(y.id);await b.share(r);await a.share(r);assert.deepEqual(a.ids(),[],'後から消した方が勝つ');
});
test('大きい線は分けて届く。いっぱいのときは断り、消すことはできる',async()=>{
 const r=relay(),a=device('a'),b=device('b');for(let i=0;i<40;i++)a.add(stroke(3000,{points:Array.from({length:3000},(_,k)=>[k/3001,.123])}));await a.share(r).catch(()=>{});assert.ok(a.waiting().length,'一度に送れる量を超えたら受けない');
 for(let i=0;i<40&&a.waiting().length;i++){const facts=a.waiting().slice(0,5),x=await r.post({since:0,facts});assert.equal(x.status,200);settled(a.of(P),facts)}await b.share(r);assert.deepEqual(b.ids(),a.ids());
 const was=inkLimits.total;inkLimits.total=r.sum().bytes;const y=stroke();assert.equal((await r.post({since:0,facts:[[P,y.id,y,clock,'a']]})).status,507);const id=a.ids()[0];assert.equal((await r.post({since:1e6,facts:[[P,id,null,clock+1,'a']]})).status,200);inkLimits.total=was;
});
test('形の違うものは受けず、知らない項目は残さない',async()=>{
 const r=relay(),m=stroke(),bad=[{...m,id:'k-"><img'},{...m,kind:'svg'},{...m,points:[[1,2]]},{...m,points:[[1,'2'],[1,2]]},{...m,points:Array(3001).fill([1,2])},{...m,part:'a b'},{...m,bar:0},{...m,color:1.5},{...word(''),id:m.id},{...word('あ'.repeat(81)),id:m.id},{...m,points:[[1e9,2],[1,2]]}];
 for(const x of bad)assert.equal((await r.post({since:0,facts:[[P,x.id,x,1,'a']]})).status,400,JSON.stringify(x).slice(0,90));for(const f of [[P,m.id,{...m,id:'k-other'},1,'a'],['a/b',m.id,m,1,'a'],[P,m.id,m,0,'a'],[P,m.id,m,1,'']])assert.equal((await r.post({since:0,facts:[f]})).status,400);
 assert.equal((await r.post('{')).status,400);assert.equal((await r.post('x'.repeat(inkLimits.bytes+1))).status,413);assert.equal((await r.post({since:0,facts:[]},true)).status,403);assert.deepEqual(Object.keys(markOf({...m,extra:'x'})).sort(),Object.keys(m).sort());
});
