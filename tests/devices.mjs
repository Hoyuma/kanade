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
 const as=(uid,key)=>(action,data)=>registry(sql,env,{uid,id:key.repeat(64),action,data});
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
