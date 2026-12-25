import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legacyCloud,diagnostics,unreached} from '../tools/desktop-settings.mjs';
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
test('a cloud that is not reached says why, and Windows certificates are used without turning checks off',async()=>{
 const why=(code,name)=>unreached(Object.assign(new TypeError('fetch failed'),name?{name}:{},{cause:{code}}));
 for(const c of ['SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','UNABLE_TO_VERIFY_LEAF_SIGNATURE','CERT_HAS_EXPIRED','ERR_TLS_CERT_ALTNAME_INVALID'])assert.equal(why(c),'NET_CERT',c);
 assert.equal(why('ENOTFOUND'),'NET_NAME');assert.equal(why('UND_ERR_CONNECT_TIMEOUT'),'NET_SLOW');assert.equal(why('','TimeoutError'),'NET_SLOW');assert.equal(why('ECONNRESET'),'NET_DOWN');assert.equal(unreached(new TypeError('redirect')),'NET_DOWN');
 assert.equal(unreached(await fetch('http://127.0.0.1:1/').catch(e=>e)),'NET_DOWN');
 const {readFileSync}=await import('node:fs'),read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),page=read('app/sync.mjs');
 for(const w of ['NET_CERT','NET_NAME','NET_SLOW','NET_DOWN','NO_CLOUD'])assert.ok(page.includes(w+':'),w);
 assert.match(read('desktop/src/main.rs'),/env\("NODE_USE_SYSTEM_CA", "1"\)/);
 for(const f of ['desktop/src/main.rs','tools/vault.mjs','tools/updates.mjs','tools/sounds.mjs'])assert.doesNotMatch(read(f),/TLS_REJECT_UNAUTHORIZED|rejectUnauthorized/);
});
