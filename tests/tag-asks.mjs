// 結への頼みを預かるクラウドの口。本物の SQLite を使い、時計は手で進める。
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {askLimits as L,askTimes,setupTagAsks,tagAsks} from '../cloud/tag-asks.mjs';
import {aboutView,aiWrites,blankAbout,decideTags,joinAbout} from '../app/about.mjs';
const P='p-00000001',Q='p-00000002',id=n=>'q-0000000'+n;
function box(){
 const db=new DatabaseSync(':memory:'),sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):(s.run(...a),[]);return {toArray:()=>rows}}},lib={sql,storage:{transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}};setupTagAsks(sql);let now=1e12;askTimes.now=()=>now;
 const call=async(who,x,denied=false)=>{const body=typeof x==='string'?x:JSON.stringify(x),r=await tagAsks(lib,{req:new Request('https://x/',{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body))}}),pc:who==='PC',device:who,kind:who==='PC'?'pc':who[0]==='T'?'travel':'mobile',denied:()=>denied});return r.status===200?r.json():r.status};return {call,pass:ms=>now+=ms};
}
const rep=(n,state,more={})=>({host:true,report:{id:id(n),state,done:0,total:2,found:0,...more}});
test('頼みは1台に1つ。続けて押しても増えず、順に始まり、進み具合が頼んだ端末だけに見える',async()=>{
 const r=box();let a=await r.call('A',{ask:{id:id(1),pieces:[P,Q,P],pdf:true}});assert.deepEqual([a.host,a.ask.state,a.ask.total],[null,'waiting',2],'ホストはまだ一度も来ていない');a=await r.call('A',{ask:{id:id(2),pieces:[P]}});assert.equal(a.ask.id,id(1));r.pass(5);
 const t=await r.call('T1',{ask:{id:id(3),pieces:[Q]}});assert.equal(t.ask.ahead,1);const h=await r.call('PC',{host:true});assert.deepEqual(h.asks,[{id:id(1),kind:'mobile',state:'waiting',pieces:[P,Q],pdf:true},{id:id(3),kind:'travel',state:'waiting',pieces:[Q],pdf:false}]);
 await r.call('PC',rep(1,'working',{done:1,note:'架空の曲',begin:true}));r.pass(3000);a=await r.call('A',{});assert.deepEqual([a.ask.state,a.ask.done,a.ask.note,a.host],['working',1,'架空の曲',3000]);assert.equal((await r.call('B',{})).ask,null);
 await r.call('PC',rep(1,'done',{done:2,found:1}));a=await r.call('A',{});assert.deepEqual([a.ask.state,a.ask.found],['done',1]);await r.call('B',{read:id(1)});assert.ok((await r.call('A',{})).ask,'ほかの端末は片付けられない');assert.equal((await r.call('A',{read:id(1)})).ask,null);
});
test('待っている頼みはすぐ取り消せ、動いているものはホストが片付ける。終わった後の古い知らせは効かない',async()=>{
 const r=box();await r.call('A',{ask:{id:id(1),pieces:[P]}});await r.call('B',{stop:id(1)});assert.equal((await r.call('A',{})).ask.state,'waiting');assert.equal((await r.call('A',{stop:id(1)})).ask.state,'stopped');assert.deepEqual((await r.call('PC',{host:true})).asks,[]);
 await r.call('A',{ask:{id:id(2),pieces:[P]}});await r.call('PC',rep(2,'working',{begin:true}));assert.equal((await r.call('A',{stop:id(2)})).ask.state,'stopping');await r.call('PC',rep(2,'working'));assert.equal((await r.call('PC',{host:true})).asks[0].state,'stopping','進み具合の知らせで、やめる頼みが消えない');await r.call('PC',rep(2,'stopped'));await r.call('PC',rep(2,'working'));assert.equal((await r.call('A',{})).ask.state,'stopped');
});
test('ホストが途中で閉じたら待ちに戻り、何度も続けば失敗、開かないままなら時間切れ',async()=>{
 const r=box();await r.call('A',{ask:{id:id(1),pieces:[P]}});for(let i=0;i<L.tries;i++){await r.call('PC',rep(1,'working',{begin:true}));r.pass(L.stall+1);assert.equal((await r.call('A',{})).ask.state,'waiting')}await r.call('PC',rep(1,'working',{begin:true}));let a=(await r.call('A',{})).ask;assert.deepEqual([a.state,a.note],['error','何度も途中で止まりました']);
 await r.call('A',{ask:{id:id(2),pieces:[P]}});r.pass(L.wait+1);a=(await r.call('A',{})).ask;assert.equal(a.state,'late');await r.call('PC',rep(2,'working',{begin:true}));assert.equal((await r.call('A',{})).ask.state,'late');assert.equal((await r.call('A',{ask:{id:id(3),pieces:[P]}})).ask.state,'waiting','もう一度頼める');r.pass(L.wait+1);await r.call('A',{});r.pass(L.keep+1);assert.equal((await r.call('A',{})).ask,null);
});
test('ホスト以外は受け取れず、切り離した端末と形の違うものは断る。決めた結果はホストが受け取るまで残る',async()=>{
 const r=box();assert.equal(await r.call('A',{host:true}),403);assert.equal(await r.call('T1',{host:true}),403);assert.equal(await r.call('A',{ask:{id:id(1),pieces:[P]}},true),403);assert.equal((await r.call('A',{})).ask,null);
 for(const bad of ['{','[]',{ask:{id:'x',pieces:[P]}},{ask:{id:id(1),pieces:[]}},{ask:{id:id(1),pieces:['../x']}},{ask:{id:id(1),pieces:Array(301).fill(P)}},{stop:5},{decide:[{piece:P,name:'',on:true}]},{decide:[{piece:P,name:'a',on:1}]},{decide:[null]}])assert.equal(await r.call('A',bad),400,JSON.stringify(bad).slice(0,60));assert.equal(await r.call('PC',{host:true,report:{id:id(1),state:'late',done:0,total:0,found:0}}),400);
 await r.call('A',{decide:[{piece:P,name:'静か',on:true},{piece:P,name:'短調',on:false}]});for(let i=0;i<2;i++)assert.equal((await r.call('PC',{host:true})).decides.length,2);assert.deepEqual((await r.call('PC',{host:true,decided:[[P,'静か']]})).decides,[{piece:P,name:'短調',on:false}]);
});
test('決めたことは、先に決めた方が残り、二度と聞かれない',()=>{
 let a=aiWrites(blankAbout(),{tags:['静か','短調']},'結',10).about;a=decideTags(a,{静か:true,無い:true},20);assert.deepEqual(aboutView(a).tags.map(t=>t.name),['短調']);const b=decideTags(a,{静か:false,短調:false},30);assert.equal(b.tags.静か[0],'yes');assert.deepEqual(aboutView(b).tags,[]);assert.deepEqual(aboutView(joinAbout(b,a)).tags,[]);assert.deepEqual(aiWrites(b,{tags:['静か','短調']},'結',40).said.tags,[]);
});
