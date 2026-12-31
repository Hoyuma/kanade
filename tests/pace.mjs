// 変化があったものだけを確かめる歩調と、クラウドの計測。合成の記録だけ。
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {backOff,called,steps,waitFor} from '../app/pace.mjs';
import {bump,counter,metered,news,nextDay,setupMeter,spent} from '../cloud/meter.mjs';
import {jobs} from '../cloud/jobs.mjs';
import {byDay} from '../app/usage.mjs';

test('the question comes often while something happens and ever more seldom when nothing does',()=>{
 const at=x=>waitFor({level:0,fails:0,now:0,longest:120000,...x});
 assert.deepEqual([0,1,2,3].map(level=>at({level})),steps);
 const idle=[0,1,2,3,4,5,9,30].map(level=>at({level}));assert.ok(idle.every((x,i)=>!i||x>=idle[i-1]));assert.equal(idle.at(-1),120000);
 assert.equal(at({level:9,longest:75000}),75000,'ほかの端末が待つホストは、ここまでしか延ばさない');
 assert.equal(at({level:9,due:5000}),5000,'動いている処理があれば早める');assert.equal(at({due:-1}),1000);
 assert.ok(at({level:0,old:true})>=30000,'前の版のクラウドには、まとめて聞けないので間をあける');
});
test('after errors it waits longer each time, and rests until the allowance is new',()=>{
 assert.deepEqual([1,2,3,4].map(backOff),[30000,60000,120000,240000]);assert.equal(backOff(40),1800000);
 assert.equal(waitFor({level:0,fails:3,now:0,longest:75000}),120000);assert.equal(waitFor({level:0,fails:1,rest:9e6,now:1e6,longest:75000}),8e6);
 assert.equal(nextDay(Date.UTC(2027,0,1,23,59)),Date.UTC(2027,0,2));
 assert.ok(spent(Error('Exceeded allowed rows read in Durable Objects free tier.')));assert.ok(!spent(Error('no such table')));
});
test('only what changed is looked at, or what has not been for long',()=>{
 const p=(topics,x={})=>({topics,ran:1000,least:1e6,due:Infinity,...x}),a=p(['sound']),b=p(['jobs']),c=p(['tags'],{ran:-1e6}),d=p(['ink'],{due:1500}),l=[a,b,c,d];
 assert.deepEqual(called(l,{sound:1,jobs:4},{sound:2,jobs:4},2000),[a,c,d]);
 assert.deepEqual(called([a,b],{sound:2},{sound:2,jobs:1},2000),[b],'初めて数が付いたもの');assert.deepEqual(called([a,b],null,{},2000),[a,b],'最初は全部');
});
function store(){
 const db=new DatabaseSync(':memory:');
 return {db,exec(q,...a){const s=db.prepare(q);if(/^\s*SELECT/i.test(q)){const rows=s.all(...a);return {rowsRead:rows.length,rowsWritten:0,toArray:()=>rows,[Symbol.iterator]:()=>rows[Symbol.iterator]()}}const {changes}=s.run(...a);return {rowsRead:0,rowsWritten:Number(changes),toArray:()=>[],[Symbol.iterator]:()=>[][Symbol.iterator]()}}};
}
test('a change is told by its kind; a question and a sign of life are not',async()=>{
 const raw=store();setupMeter(raw);const sql=metered(raw),lib={sql};raw.exec('CREATE TABLE tag_host (one INTEGER PRIMARY KEY, seen INTEGER NOT NULL)');raw.exec('CREATE TABLE tag_facts (key TEXT PRIMARY KEY, at INTEGER)');
 const now=async()=>(await news(lib,{}).json()).news;
 sql.exec('INSERT INTO tag_facts VALUES (?,?)','a',1);let used=sql.take();assert.deepEqual([...used.changed],['tags']);bump(raw,used.changed);assert.deepEqual(await now(),{tags:1});sql.take();
 sql.exec('UPDATE tag_facts SET at=2 WHERE key=?','none');sql.exec('SELECT * FROM tag_facts');used=sql.take();assert.equal(used.changed.size,0,'何も変わらない書き込み');assert.equal(used.reads,1);
 const first=await news(lib,{pc:true,receiving:true,now:1e6}).json();assert.equal(first.life,1e6);await news(lib,{pc:true,receiving:true,now:1e6+20000});assert.equal(raw.exec('SELECT seen FROM receiver').toArray()[0].seen,1e6,'1分に1回まで');
 assert.equal(sql.take().changed.size,0,'生きている知らせは変化ではない');
});
test('the open requests are found without reading the finished ones',async()=>{
 const raw=store(),ask=()=>jobs({req:new Request('https://x/',{method:'POST'}),pc:true,device:'d',denied:()=>false,op:'joblist',version:undefined,sql:raw,bucket:{},prefix:'u/'});
 assert.deepEqual(await (await ask()).json(),[]);
 for(let i=0;i<300;i++)raw.exec("INSERT INTO jobs VALUES (?,'v','{}','done',1,NULL,'{}',NULL)",'j'+i);raw.exec("INSERT INTO jobs VALUES ('open','v','{}','waiting',1,NULL,'{}',NULL)");
 assert.equal((await (await ask()).json()).length,1);
 const plan=raw.db.prepare("EXPLAIN QUERY PLAN SELECT * FROM jobs INDEXED BY jobs_open WHERE state IN ('waiting','running') AND (owner IS NULL OR owner=?) ORDER BY rowid").all('d').map(r=>r.detail).join();assert.match(plan,/jobs_open/);
});
test('usage is summed by day and kind, and old days leave',()=>{
 const raw=store();setupMeter(raw);let t=Date.UTC(2027,0,1,12);const c=counter(raw,{now:()=>t,every:3});
 c.note('news',{reads:4,writes:0});c.note('news',{reads:4,writes:1});assert.equal(raw.exec('SELECT * FROM usage').toArray().length,0,'まとめて書く');c.note('list',{reads:50,writes:0});
 assert.deepEqual(raw.exec('SELECT * FROM usage ORDER BY op').toArray().map(r=>[r.op,r.calls,r.reads,r.writes]),[['list',1,50,0],['news',2,8,1]]);
 t+=86400000;c.note('news',{reads:4,writes:0});const days=byDay(c.rows());assert.deepEqual(days.map(d=>[d.day,d.calls,d.reads]),[['2027-01-02',1,4],['2027-01-01',3,58]]);assert.equal(days[1].ops[0].op,'list');
 t+=40*86400000;c.note('news',{reads:1,writes:0});assert.equal(byDay(c.rows()).length,1);
});
