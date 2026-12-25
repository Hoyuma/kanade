import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registry} from '../cloud/registry.mjs';

function fixture(t){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE revoked (device TEXT PRIMARY KEY)');
 t.after(()=>db.close());
 const sql={exec:(s,...args)=>{const a=db.prepare(s).all(...args);a.toArray=()=>a;return a}};
 const env={OWNER_UID:'owner',DEVICES:JSON.stringify({['a'.repeat(64)]:'mobile',['b'.repeat(64)]:'pc'})};
 const as=(uid,key,mark)=>(action,data)=>registry(sql,env,{uid,id:key.repeat(64),mark:mark?.repeat(64),action,data});
 return {admin:as('owner','a'),pc:as('owner','b'),guest:as('guest','c'),as};
}
test('grant matches the exact UID, device ID and requested role',async t=>{
 const {admin,guest,as}=fixture(t);
 const row={uid:'guest',id:'c'.repeat(64),kind:'mobile'};
 assert.equal(guest('devices').status,403);
 assert.equal(guest('apply',row).status,403);
 assert.equal(admin('adduser',row).status,200);
 assert.equal(guest('apply',row).status,200);
 assert.equal(guest('approve',row).status,403);
 assert.equal(admin('approve',{...row,kind:'pc'}).status,409);
 assert.equal(admin('approve',{...row,uid:'owner'}).status,409);
 assert.equal(admin('approve',row).status,200);
 assert.deepEqual(await guest('authorize').json(),{role:'mobile'});
 assert.equal((await guest('devices').json()).rows.length,1);
 assert.equal(as('owner','c')('authorize').status,403);
 assert.equal(as('guest','b')('authorize').status,403);
 assert.equal(guest('remove',{...row,id:'a'.repeat(64)}).status,403);
 assert.equal(admin('setuser',{uid:'guest',enabled:false}).status,200);
 assert.equal(guest('authorize').status,401);
 assert.equal(admin('setuser',{uid:'guest',enabled:true}).status,200);
 assert.equal(guest('authorize').status,200);
 assert.equal(admin('remove',row).status,200);
 assert.equal(guest('apply',row).status,403);
 assert.equal(guest('authorize').status,403);
});
test('owner can approve a new PC from PWA. Revocation beats static registration',async t=>{
 const {admin,pc,as}=fixture(t);
 const fresh=as('owner','d'),row={uid:'owner',id:'d'.repeat(64),kind:'pc'};
 assert.equal(fresh('apply',row).status,200);
 assert.equal(fresh('devices').status,403);
 assert.equal(fresh('approve',row).status,403);
 assert.equal(admin('approve',row).status,200);
 assert.equal((await fresh('authorize').json()).role,'pc');
 assert.equal(admin('remove',{...row,id:'a'.repeat(64)}).status,409);
 assert.equal(admin('remove',{...row,id:'b'.repeat(64)}).status,200);
 assert.equal(pc('devices').status,403);
 assert.equal(admin('setuser',{uid:'owner',enabled:false}).status,400);
});

test('the PC of before stays the host without registering again, in its window and its browser',async t=>{
 const {as,admin}=fixture(t),home=as('owner','b','1'),browser=as('owner','d','1');
 assert.deepEqual(await as('owner','b')('authorize').json(),{role:'pc'},'前の版の奏も今までどおり');
 assert.deepEqual(await home('authorize').json(),{role:'pc'});
 assert.equal((await home('who').json()).host.here,true);
 assert.equal(browser('apply',{kind:'pc'}).status,200,'同じ PC の別の窓');
 assert.equal(admin('approve',{uid:'owner',id:'d'.repeat(64),kind:'pc'}).status,200);
 assert.equal((await browser('authorize').json()).role,'pc');
 assert.equal((await admin('authorize').json()).role,'mobile');
});
test('a second computer cannot become a host; as a travel PC it cannot vouch or shut out others',async t=>{
 const {as,admin}=fixture(t),home=as('owner','b','1'),away=as('owner','e','2'),id='e'.repeat(64);
 home('authorize');home('rename',{name:'書斎の PC'});
 const no=away('apply',{kind:'pc',name:'ノート'});assert.equal(no.status,409);
 const why=await no.json();assert.equal(why.code,'HOST_EXISTS');assert.equal(why.host.name,'書斎の PC');assert.equal(why.host.here,false);
 assert.equal(as('owner','f')('apply',{kind:'pc'}).status,409,'印のない古い奏も2台目になれない');
 assert.equal(away('apply',{kind:'travel',name:'ノート'}).status,200);
 assert.equal((await away('who').json()).pending,true);
 assert.equal(away('authorize').status,403);
 assert.equal(admin('approve',{uid:'owner',id,kind:'pc'}).status,409);
 assert.equal(admin('approve',{uid:'owner',id,kind:'travel'}).status,200);
 assert.equal((await away('authorize').json()).role,'travel');
 assert.deepEqual((await home('authorize',{phones:true}).json()).travels,[id]);
 for(const [op,data] of [['remove',{uid:'owner',id:'b'.repeat(64)}],['approve',{uid:'owner',id:'f'.repeat(64),kind:'mobile'}],['adduser',{uid:'x'}],['host',{}]])assert.notEqual(away(op,data).status,200,op);
 const rows=(await home('devices').json()).rows,row=rows.find(r=>r.id===id);
 assert.deepEqual([row.name,row.kind,row.host],['ノート','travel',false]);assert.equal(rows.find(r=>r.id==='b'.repeat(64)).host,true);
 assert.equal((await away('devices').json()).rows.length,3,'一覧は見られる');
 assert.equal(home('remove',{uid:'owner',id}).status,200);assert.equal(away('authorize').status,403);
});
test('with two PCs registered from before, nothing is guessed until one is chosen',async t=>{
 const {as,admin}=fixture(t),home=as('owner','b','1'),old=as('owner','d'),other=as('owner','d','2');
 old('apply',{kind:'pc'});admin('approve',{uid:'owner',id:'d'.repeat(64),kind:'pc'});
 assert.equal((await home('authorize').json()).role,'pc');assert.equal((await home('who').json()).host,null);
 assert.equal((await other('authorize').json()).role,'pc','決まるまでは今までどおり');
 assert.equal(as('owner','e','3')('apply',{kind:'pc'}).status,409,'決まる前でも増やさない');
 assert.equal(home('host',{name:'書斎の PC'}).status,200);
 assert.equal((await home('authorize').json()).role,'pc');
 assert.equal((await other('authorize').json()).role,'travel');
 assert.equal((await old('authorize').json()).role,'travel','印を隠しても、前に見た印で見分ける');
 assert.equal(other('host',{}).status,409);
});
test('each user has a host of their own',async t=>{
 const {as,admin}=fixture(t),home=as('owner','b','1'),guest=as('guest','c','2');home('authorize');
 admin('adduser',{uid:'guest'});assert.equal(guest('apply',{kind:'pc'}).status,200);
 assert.equal(admin('approve',{uid:'guest',id:'c'.repeat(64),kind:'pc'}).status,200);
 assert.equal((await guest('authorize').json()).role,'pc');assert.equal((await guest('who').json()).host.here,true);
 const second=as('guest','d','3');second('apply',{kind:'travel'});assert.equal(second('apply',{kind:'pc'}).status,409);
});
