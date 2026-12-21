import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacyCloud,diagnostics} from '../tools/desktop-settings.mjs';
test('read only a literal HTTPS origin from K02, never a command',()=>{
 assert.equal(legacyCloud('@echo off\r\nset "KANADE_CLOUD=https://example.org/"\r\nstart node'),'https://example.org');
 for(const value of ['https://example.org/a','http://example.org','https://example.org & echo','%URL%','https://me@example.org']){
   assert.equal(legacyCloud('set "KANADE_CLOUD='+value+'"'),'');
 }
});
test('desktop diagnosis exposes neither credentials nor local paths',()=>{
 const result=diagnostics({KANADE_CLOUD:'https://admin:secret@example.org/private',KANADE_PYTHON:'private'});
 assert.equal(result.origin,'https://example.org');
 assert.doesNotMatch(JSON.stringify(result),/admin|secret|private/);
});
import {seal,unseal} from '../app/remember.mjs';
import {DatabaseSync} from 'node:sqlite';
import {jobs} from '../cloud/jobs.mjs';
test('login memory binds nonexportable key to both origin and device',async()=>{
 const row=structuredClone(await seal('test','https://example.org','device'));
 assert.equal(row.cipher.extractable,false);
 assert.equal(await unseal(row,'https://example.org','device'),'test');
 await assert.rejects(unseal(row,'https://example.net','device'));
 await assert.rejects(unseal(row,'https://example.org','other'));
});
test('only authenticated pc receiver polls signal activity, not manual reads',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const sql={exec:(q,...values)=>{const r=db.prepare(q).all(...values);r.toArray=()=>r;return r}};
 const read=(op,pc,active=false)=>jobs({req:new Request('https://example.org',{headers:active?{'x-kanade-receiving':'1'}:{}}),op,pc,sql,device:'fake',denied:()=>false});
 const status=async()=> (await read('jobhealth',false)).json();
 assert.equal((await status()).last,null);
 assert.equal((await read('joblist',false,true)).status,403);
 await read('joblist',true);
 assert.equal((await status()).last,null);
 await read('joblist',true,true);
 const {now,last}=await status();
 assert.ok(last>0&&last<=now);
});
