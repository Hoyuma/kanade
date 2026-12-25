// 表紙と曲の情報だけの受け渡し。本物の SQLite と、合成の情報だけを使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {aboutLimits,abouts,setupAbout} from '../cloud/about.mjs';
import {aboutView,aiWrites,blankAbout,cleanAbout,forPhone,putPdf,putPicture,userWrites} from '../app/about.mjs';
import {showAbout} from '../app/about-share.mjs';
const P='p-00000001',Q='p-00000002',url=c=>'data:image/jpeg;base64,'+c.repeat(400),mark=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex'),row=(piece,a)=>({piece,sum:mark(forPhone(a)),about:a});
function relay(){
 const db=new DatabaseSync(':memory:'),sql={exec(q,...a){const s=db.prepare(q),rows=/^\s*SELECT/i.test(q)?s.all(...a):(s.run(...a),[]);return {toArray:()=>rows}}},lib={sql,storage:{transactionSync(f){db.exec('BEGIN');try{f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}};setupAbout(sql);let phones=['A','B'];
 const call=async(who,x)=>{const body=typeof x==='string'?x:JSON.stringify(x),r=await abouts(lib,{req:new Request('https://x/',{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body))}}),pc:who==='PC',device:who,denied:()=>false,mobiles:phones});return r.status===200?r.json():r.status};
 return {call,sql,phones:l=>phones=l,raw:()=>JSON.stringify(sql.exec('SELECT * FROM about_rows').toArray())};
}
test('変わった曲だけが届き、受け取ったことが PC に分かる。案と PDF の本体は出ない',async()=>{
 const r=relay();let a=aiWrites(userWrites(blankAbout(),{composer:'架空'},10),{fields:{composer:'案の人'},tags:['内緒の候補']},'Claude',20).about;await r.call('PC',{put:[row(P,a),row(Q,blankAbout())]});assert.ok(!/案の人/.test(r.raw()));
 let got=await r.call('A',{since:0});assert.deepEqual(got.rows.map(x=>x.piece),[P,Q]);assert.deepEqual(Object.keys(got.rows[0].about.tags),['内緒の候補'],'候補は、決められるように届く');let have=(await r.call('PC',{list:true})).have;assert.deepEqual(have.map(h=>h.got),[0,0],'渡しただけでは、受け取ったことにしない');
 assert.deepEqual((await r.call('A',{since:got.seq})).rows,[]);assert.deepEqual((await r.call('PC',{list:true})).have.map(h=>h.got),[1,1]);
 // 続けて変えても、最後のものだけ。変わらないものは送っても増えない
 for(let i=0;i<5;i++){a=putPicture(a,'own',url('ABCDE'[i]),'user',30+i);await r.call('PC',{put:[row(P,a)]})}await r.call('PC',{put:[row(P,a),row(Q,blankAbout())]});const next=await r.call('A',{since:got.seq});assert.deepEqual(next.rows.map(x=>x.piece),[P]);assert.equal(next.rows[0].about.own[0],url('E'));
 have=(await r.call('PC',{list:true}));assert.deepEqual([have.phones,have.have.find(h=>h.piece===P).got],[2,0]);await r.call('A',{since:next.seq});await r.call('B',{since:0});r.phones(['A']);assert.equal((await r.call('PC',{list:true})).have.find(h=>h.piece===P).got,1,'外した端末は待たない');
});
test('連携をやめた曲はクラウドから消える。PC でない端末は書けない。形の違うものは受けない',async()=>{
 const r=relay();await r.call('PC',{put:[row(P,putPicture(blankAbout(),'own',url('A')))]});assert.equal(await r.call('A',{put:[row(P,blankAbout())]}),403);assert.equal(await r.call('A',{list:true}),403);assert.deepEqual((await r.call('PC',{drop:[P]})).have,[]);assert.equal(r.raw(),'[]');assert.deepEqual({...r.sql.exec('SELECT rows,bytes FROM about_sum').toArray()[0]},{rows:0,bytes:0});
 for(const bad of ['{','[]x',{since:-1},{since:'1'},{put:[{piece:'x',sum:mark(1),about:{}}]},{put:[{piece:P,sum:'x',about:{}}]},{put:'x'},{drop:['x']},{}])assert.equal(await r.call('PC',bad),400,JSON.stringify(bad));assert.equal(await r.call('PC','x'.repeat(aboutLimits.bytes+1)),413);
 await r.call('PC',{put:[{piece:P,sum:mark(2),about:{cover:['<svg><script/></svg>',5,'x'],own:['javascript:1',5,'x'],facts:{composer:[{},5,'x'],memo:['正しい',5,'x']}}}]});assert.deepEqual((await r.call('A',{since:0})).rows[0].about.facts,{memo:['正しい',5,'x']});assert.ok(!/script/.test(r.raw()));
 const was=aboutLimits.total;aboutLimits.total=10;assert.equal(await r.call('PC',{put:[row(Q,blankAbout())]}),507);aboutLimits.total=was;assert.equal((await r.call('A',{since:9e9})).rows.length,0,'クラウドより先に進んだ端末も止まらない');
});
test('多い表紙は分けて届く。消した曲は戻らず、PDF を替える前の1ページ目は出さない',async()=>{
 const r=relay(),n=40;for(let i=0;i<n;i++){const id='p-'+String(i).padStart(8,'0'),a=putPicture(blankAbout(),'own','data:image/png;base64,'+'A'.repeat(60000));await r.call('PC',{put:[row(id,a)]})}let since=0,seen=0,turns=0;for(;;){const g=await r.call('A',{since});assert.ok(JSON.stringify(g).length<1.1e6);seen+=g.rows.length;since=g.seq;turns++;if(!g.more)break}assert.equal(seen,n);assert.ok(turns>2);
 const view=aboutView,art=a=>a.own?.[0];assert.equal(showAbout({piece:P,gone:true},blankAbout(),view,art),null);assert.equal(showAbout(undefined,blankAbout(),view,art),null);
 const pdf=c=>({name:'架空.pdf',size:9,hash:c.repeat(64)});let a=putPicture(putPdf(blankAbout(),pdf('a'),'user',10),'page',url('A'),'user',20);assert.ok(forPhone(a).page);a=putPdf(a,pdf('b'),'user',30);assert.ok(!forPhone(a).page);assert.deepEqual(cleanAbout(forPhone(a),99),forPhone(a));
});
