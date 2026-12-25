// タグの記録、端末どうしの持ち寄り、クラウドの受け渡し。合成の名前だけを使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {blank,combine,idOf,tagBook} from '../app/tags.mjs';
import {setupTags,tagLimits,tagTimes,tags} from '../cloud/tags.mjs';
import {setupRemoval} from '../cloud/removal.mjs';
let clock=1e12;const tick=()=>++clock;
function relay(){
 const db=new DatabaseSync(':memory:');tagTimes.now=()=>clock;
 const sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):(s.run(...a),[]);return {toArray:()=>rows,[Symbol.iterator]:()=>rows[Symbol.iterator]()}}},lib={sql,storage:{transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}};setupTags(sql);setupRemoval(sql);
 const post=async(x,denied=false)=>{const body=typeof x==='string'?x:JSON.stringify(x),r=await tags(lib,new Request('https://x/',{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body))}}),()=>denied);return {status:r.status,json:r.status===200?await r.json():null}};
 const share=async(b,lost=false)=>{for(let i=0;i<99;i++){const sent=b.pending(),r=await post({since:b.state.seq,facts:sent});assert.equal(r.status,200);if(lost)return;b.settle(sent,[...r.json.rows,...r.json.now],r.json.seq);if(!r.json.more&&!b.pending(1).length)return}throw Error('終わらない')};
 return {post,share,sql};
}
const device=(by,s=blank())=>tagBook(s,{now:tick,by}),same=(a,b,songs)=>{assert.deepEqual(a.names().sort(),b.names().sort());for(const s of songs)assert.deepEqual(a.of(s).sort(),b.of(s).sort(),s)};
test('1曲にいくつでも付き、名前の変更・まとめる・なくすで曲は残る',()=>{
 const b=device('a');b.make('練習中');b.make(' 冬の　演奏会 ','ふゆ');assert.deepEqual(b.names(),['練習中','冬の 演奏会']);for(const t of b.names())b.add('s1',t);b.add('s2','練習中');assert.equal(b.of('s1').length,2);assert.equal(b.yomi('冬の 演奏会'),'ふゆ');
 b.make('れんしゅう');b.add('s3','れんしゅう');b.rename('れんしゅう','練習中');assert.deepEqual([...b.songs('練習中')].sort(),['s1','s2','s3']);b.remove('s3','練習中');assert.deepEqual(b.of('s3'),[]);
 b.pin('練習中');assert.ok(b.pinned('練習中'));b.drop('練習中');assert.deepEqual(b.of('s1'),['冬の 演奏会']);b.make('練習中');assert.deepEqual([...b.songs('練習中')],[],'作り直した名前に、前の曲は付いてこない');assert.ok(!b.pinned('練習中'));
});
test('今までのフォルダは、同じ名前のタグとして全部引き継ぐ。別の端末でも同じ1つになる',async()=>{
 const r=relay(),a=device('a'),b=device('b');a.carry({names:['演奏会','空の箱'],of:{s1:'演奏会',s2:'名簿にない'}});b.carry({names:['演奏会'],of:{s3:'演奏会'}});assert.deepEqual(a.of('s2'),['名簿にない']);assert.ok(a.known('空の箱'));
 await r.share(a);await r.share(b);await r.share(a);same(a,b,['s1','s2','s3']);assert.deepEqual([...a.songs('演奏会')].sort(),['s1','s3']);assert.equal(a.names().length,3);
 // 引き継ぎは、後からした操作に勝たない
 b.remove('s1','演奏会');await r.share(b);const c=device('c');c.carry({names:['演奏会'],of:{s1:'演奏会'}});await r.share(c);assert.deepEqual(c.of('s1'),[]);
});
test('別々の端末で同時に付け外ししても、互いのタグは消えない。3台目にも届く',async()=>{
 const r=relay(),a=device('a'),b=device('b');a.make('甲');a.add('s1','甲');await r.share(a);await r.share(b);
 a.make('乙');a.add('s1','乙');b.make('丙');b.add('s1','丙');b.remove('s1','甲');a.rename('乙','乙2');await r.share(b);await r.share(a);await r.share(b);same(a,b,['s1']);assert.deepEqual(a.of('s1').sort(),['丙','乙2'].sort());
 const c=device('travel');await r.share(c);same(a,c,['s1']);
 // 同じ名前を別々に作っても、1つに見える
 a.make('旧');a.rename('旧','同名');a.add('s1','同名');b.make('同名');b.add('s2','同名');await r.share(a);await r.share(b);await r.share(a);assert.deepEqual([...a.songs('同名')].sort(),['s1','s2']);a.remove('s2','同名');await r.share(a);await r.share(b);assert.deepEqual([...b.songs('同名')],['s1']);
});
test('でたらめな操作と、応答の消失があっても、最後は全部の端末が同じになる',async()=>{
 let seed=7;const rnd=n=>(seed=seed*16807%2147483647)%n,r=relay(),l=['a','b','c'].map(x=>device(x)),songs=['s1','s2','s3','s4'],words=['い','ろ','は','に','ほ'];
 for(let i=0;i<1500;i++){const b=l[rnd(3)],w=words[rnd(5)],s=songs[rnd(4)];[()=>{b.make(w);b.add(s,w)},()=>{b.make(w);b.add(s,w)},()=>b.remove(s,w),()=>b.rename(w,words[rnd(5)]),()=>b.pin(w),()=>rnd(6)||b.drop(w),()=>0][rnd(7)]();if(!rnd(9))await r.share(b,!rnd(4))}
 for(let i=0;i<2;i++)for(const b of l)await r.share(b);same(l[0],l[1],songs);same(l[0],l[2],songs);assert.ok(l.every(b=>!b.pending().length));
});
test('時計の進んだ端末が勝ち続けない。送っている間の操作も失わない',async()=>{
 const r=relay(),a=tagBook(blank(),{now:()=>clock+9e9,by:'a'}),b=device('b');a.make('甲');a.add('s1','甲');await r.share(a);await r.share(b);tick();b.remove('s1','甲');await r.share(b);await r.share(a);assert.deepEqual(a.of('s1'),[]);
 const sent=(b.add('s1','甲'),b.pending()),reply=await r.post({since:b.state.seq,facts:sent});b.remove('s1','甲');b.settle(sent,[...reply.json.rows,...reply.json.now],reply.json.seq);assert.deepEqual(b.of('s1'),[]);assert.equal(b.pending().length,1);await r.share(b);await r.share(a);assert.deepEqual(a.of('s1'),[]);
});
test('同じ端末の2つの画面が書いても、両方残る。送り終えた記録を何度も送らない',async()=>{
 const base=device('a');base.make('甲');const copy=()=>structuredClone(base.state),x=device('a',copy()),y=device('a',copy());x.add('s1','甲');y.add('s2','甲');x.state=combine(x.state,y.state);assert.deepEqual([...x.songs('甲')].sort(),['s1','s2']);
 const old=structuredClone(x.state),r=relay();await r.share(x);x.state=combine(x.state,old);assert.equal(x.pending().length,0);
});
test('多いタグは分けて届く。形の違うものと、多すぎるものは受けない。消した曲の分は残らない',async()=>{
 const r=relay(),a=device('a'),b=device('b');for(let i=0;i<300;i++){a.make('札'+i);for(let k=0;k<6;k++)a.add('s'+k,'札'+i)}await r.share(a);await r.share(b);same(a,b,['s0','s5']);assert.equal(b.names().length,300);
 const ok=['s/s1/'+idOf('札1'),true,clock,'a'];for(const bad of [['x/1/2',true,1,'a'],['s/s1/t1','はい',1,'a'],['t/t1/name',true,1,'a'],['t/t1/name','あ'.repeat(61),1,'a'],['s/s1/t1',true,-1,'a'],['s/s1/t1',true,1,'a b'],[...ok,1]])assert.equal((await r.post({since:0,facts:[bad]})).status,400,JSON.stringify(bad));
 assert.equal((await r.post('{')).status,400);assert.equal((await r.post({since:0,facts:Array(tagLimits.batch+1).fill(ok)})).status,400);assert.equal((await r.post('x'.repeat(tagLimits.bytes+1))).status,413);assert.equal((await r.post({since:0,facts:[ok]},true)).status,403);
 r.sql.exec('INSERT INTO erased VALUES (?,?)','s9','x');a.add('s9','札1');await r.share(a);assert.equal(r.sql.exec("SELECT count(*) AS n FROM tag_facts WHERE key LIKE 's/s9/%'").toArray()[0].n,0);assert.equal(a.pending().length,0);
});
