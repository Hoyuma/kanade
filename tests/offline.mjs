// クラウドにつながらなくても、PC の奏のサーバーは動き続ける。一時フォルダーと合成の相手だけを使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const free=()=>new Promise(ok=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>ok(port))})});
test('届かない・途中で切れる・返事がある、のどれでもサーバーは落ちず、理由を返す',async()=>{
 const home=mkdtempSync(join(tmpdir(),'kanade-offline-')),port=await free(),gone=await free();let mode='cut';mkdirSync(join(home,'v'));
 const cloud=http.createServer((q,r)=>{if(mode==='cut')return r.destroy();if(mode==='half'){r.writeHead(200,{'content-length':'100'});r.write('{');return setTimeout(()=>r.destroy(),50)}r.writeHead(200,{'content-type':'application/json'});r.end('[]')});await new Promise(ok=>cloud.listen(0,'127.0.0.1',ok));
 const run=async target=>{const env={...process.env,KANADE_TEST_PORT:String(port),KANADE_VAULT:join(home,'v'),KANADE_COMPOSE:join(home,'p'),KANADE_SOUNDS:join(home,'s'),KANADE_BACKUP:join(home,'b'),KANADE_DIST:'dist',KANADE_CLOUD:'http://127.0.0.1:'+target,LOCALAPPDATA:home},p=spawn(process.execPath,['tools/serve.mjs'],{env,stdio:'ignore'}),url='http://127.0.0.1:'+port;
   const alive=async()=>(await fetch(url+'/')).status;for(let i=0;;i++)try{await alive();break}catch(e){if(i>80)throw e;await new Promise(ok=>setTimeout(ok,100))}
   const ask=()=>fetch(url+'/api/list',{method:'POST',body:'{}',headers:{'X-Kanade':'1',Origin:url}}).then(async r=>[r.status,await r.text()],()=>['cut']);return {ask,alive:async()=>{await new Promise(ok=>setTimeout(ok,150));assert.equal(p.exitCode,null,'サーバーが落ちた');assert.notEqual(await alive(),500)},stop:()=>new Promise(ok=>{p.once('exit',ok);p.kill()})}};
 let s;try{
   s=await run(gone);for(let i=0;i<3;i++)assert.deepEqual(await s.ask(),[503,'NET_DOWN']);await s.alive();await s.stop();
   s=await run(cloud.address().port);assert.deepEqual(await s.ask(),[503,'NET_DOWN']);await s.alive();mode='half';await s.ask();await s.alive();mode='ok';assert.deepEqual(await s.ask(),[200,'[]']);await s.alive();
 }finally{await s?.stop();cloud.close();rmSync(home,{recursive:true,force:true})}
});
