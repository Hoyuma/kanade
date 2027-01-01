import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile as readText} from 'node:fs/promises';
import {latest,checkRelease} from '../tools/updates.mjs';
import {releaseNotes} from '../tools/release-notes.mjs';

const payload='synthetic installer';
const sum=createHash('sha256').update(payload).digest('hex');
function release(v){
 const name='Kanade_'+v+'_x64-setup.exe';
 return {tag_name:'v'+v,prerelease:true,assets:['','.sha256'].map(s=>({
   name:name+s,state:'uploaded',size:payload.length,digest:'sha256:'+sum,
   browser_download_url:'https://github.com/Hoyuma/kanade/releases/download/v'+v+'/'+name+s
 }))};
}
test('Windows release selection includes published trials, not drafts, downgrades or third-party links',()=>{
 const fake=release('3.0.0');fake.assets[0].browser_download_url='https://example.org/';
 assert.equal(latest([fake,{...release('4.0.0'),draft:true},release('0.4.10'),release('0.4.9')],'0.4.1').v,'0.4.10');
 assert.equal(latest([release('0.4.1'),release('0.4.0')],'0.4.1'),undefined);
});
test('a list of 30 releases with the longest notes still finds the update, an endless one does not',async()=>{
 const rows=Array.from({length:30},(_,i)=>({...release('0.5.'+i),body:'奏'.repeat(125000)}));
 assert.deepEqual(await checkRelease('0.4.1','',async()=>Response.json(rows)),{available:'0.5.29'});
 await assert.rejects(checkRelease('0.4.1','',async()=>new Response('['+' '.repeat(17*1024*1024)+']')));
});
test('release notes hold only the section of that version, and this version has one',async()=>{
 const text='## 奏\r\n\r\n## 1.0.10　新\r\n\r\nあ\r\n\r\n### 細目\r\n\r\nい\r\n\r\n## 1.0.1 の変更点\r\n\r\nう\r\n';
 const notes=releaseNotes(text,'1.0.10');
 assert.ok(notes.startsWith('## 1.0.10　新\n\nあ\n\n### 細目\n\nい\n'));assert.ok(!notes.includes('う'));
 assert.ok(releaseNotes(text,'1.0.1').includes('う'));
 assert.throws(()=>releaseNotes(text,'1.0.2'));
 const {version}=JSON.parse(await readText(new URL('../package.json',import.meta.url)));
 assert.ok(releaseNotes(await readText(new URL('../docs/WINDOWS.md',import.meta.url),'utf8'),version).length<20000);
});
test('Windows requires exact version, asset size, SHA256 sidecar and release digest',async()=>{
 const v='0.4.2',row=release(v);
 const fixture=(bytes=payload,checksum=sum)=>async url=>{
   if(url.startsWith('https://api.github.com/'))return Response.json([row]);
   if(url.endsWith('.sha256'))return new Response(checksum+'  '+row.assets[0].name+'\r\n');
   return new Response(bytes);
 };
 const check=(...args)=>checkRelease('0.4.1',v,fixture(...args));
 assert.equal((await check()).data.toString(),payload);
 await assert.rejects(check('X'+payload.slice(1)));
 await assert.rejects(check(payload+'x'));
 await assert.rejects(check(payload,'a'.repeat(64)));
 await assert.rejects(checkRelease('0.4.1','0.4.3',fixture()));
 await assert.rejects(checkRelease('0.4.1',v,async()=>Response.redirect('https://example.org/')));
});

import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,copyFile,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {EventEmitter} from 'node:events';
import {updater} from '../tools/updates.mjs';
import {install,setupArguments} from '../tools/update-install.mjs';

const hashOf=x=>createHash('sha256').update(x).digest('hex');
async function place(t){
 const dir=await mkdtemp(join(tmpdir(),'kanade-update-test-'));
 t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}));
 const root=join(dir,'奏 app'),home=join(dir,'update');
 await fill(root,'1.0.0');await mkdir(home);
 await writeFile(join(home,'Kanade_1.1.0_x64-setup.exe'),payload);
 return {root,home,version:'1.1.0',from:'1.0.0',hash:sum};
}
async function fill(root,v){
 const runtime=join(root,'runtime');await mkdir(join(runtime,'tools'),{recursive:true});
 await writeFile(join(root,'kanade-desktop.exe'),'exe '+v);
 const files={'package.json':JSON.stringify({version:v}),'tools/a.mjs':'a '+v,'node.exe':'node '+v};
 for(const [name,text] of Object.entries(files))await writeFile(join(runtime,name),text);
 await writeFile(join(runtime,'files.json'),JSON.stringify(Object.fromEntries(Object.entries(files).map(([k,x])=>[k,hashOf(x)]))));
}
const versionIn=async root=>JSON.parse(await readFile(join(root,'runtime','package.json'))).version;
const outcome=async home=>JSON.parse(await readFile(join(home,'result.json')));

test('one press: download, check, hand over and close, with nothing chosen by the page',async t=>{
 const p=await place(t),row=release('1.1.0');let closed=0;const launched=[],work=['結の処理'];let busy=true;
 const u=updater({current:'1.0.0',home:p.home,root:p.root,helper:'tools/update-install.mjs',pids:[1,2],node:join(p.root,'runtime','node.exe'),
   working:()=>busy?work:[],close:()=>closed++,
   request:async url=>url.startsWith('https://api.')?Response.json([row]):url.endsWith('.sha256')?new Response(sum+'  '+row.assets[0].name):new Response(payload),
   launch:(...a)=>{launched.push(a);const c=new EventEmitter();c.unref=()=>{};queueMicrotask(()=>c.emit('spawn'));return c}});
 const until=async state=>{for(let i=0;i<200;i++){const s=await u.state();if(s.state===state)return s;await new Promise(r=>setTimeout(r,10))}assert.fail(JSON.stringify(await u.state()))};
 assert.deepEqual(await u.check(),{available:'1.1.0'});
 u.start('1.1.0');assert.equal((await u.state()).state,'idle','work in progress is told, not cut off');
 assert.deepEqual((await u.state()).working,work);
 u.start('1.1.0',true);await until('ready');
 await u.apply();assert.equal((await u.state()).state,'ready');assert.equal(launched.length,0);
 busy=false;await u.apply();
 assert.equal((await u.state()).state,'closing');assert.equal(closed,1);
 const [file,args,options]=launched[0];
 assert.equal(file,join(p.home,'run','node.exe'));
 assert.deepEqual(args,[join(p.home,'run','update-install.mjs'),p.root,'1.1.0','1.0.0',sum,'1','2']);
 assert.equal(options.detached,true);
 await writeFile(join(p.home,'result.json'),JSON.stringify({ok:false,version:'1.1.0',reason:'閉じられません'}));
 assert.equal((await u.state()).reason,'閉じられません');
});
test('a file that does not match, or a broken line, never reaches the setup',async t=>{
 const p=await place(t),row=release('1.1.0');
 const run=async(body,request)=>{
   let launched=0,closed=0;
   const u=updater({current:'1.0.0',home:p.home,root:p.root,helper:'x',launch:()=>launched++,close:()=>closed++,
     request:request??(async url=>url.startsWith('https://api.')?Response.json([row]):url.endsWith('.sha256')?new Response(sum+'  '+row.assets[0].name):new Response(body()))});
   u.start('1.1.0');let s;do{await new Promise(r=>setTimeout(r,10));s=await u.state()}while(['downloading','checking'].includes(s.state));
   await u.apply(true);assert.equal(launched+closed,0);assert.equal(s.state,'failed');assert.match(s.reason,/今の版のまま使えます/);
   assert.equal(await versionIn(p.root),'1.0.0');return s.reason;
 };
 assert.match(await run(()=>'X'+payload.slice(1)),/公式の配布物と一致しない/);
 assert.match(await run(()=>payload.slice(3)),/通信/);
 assert.match(await run(()=>new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('syn'));setTimeout(()=>c.error(TypeError('terminated')),20)}})),/通信/);
 assert.match(await run(null,async()=>{throw TypeError('fetch failed')}),/通信/);
 assert.match(await run(null,async()=>new Response('',{status:503})),/通信/);
});
test('the helper installs, checks every file and opens the new version',async t=>{
 const p=await place(t);let opened=0;const seen=[];
 const r=await install(p,{setup:async(file,root)=>{seen.push(file,root);await fill(root,'1.1.0');return 0},open:async()=>opened++});
 assert.equal(r.ok,true);assert.equal(opened,1);assert.deepEqual(seen,[join(p.home,'Kanade_1.1.0_x64-setup.exe'),p.root]);
 assert.deepEqual(await outcome(p.home),{ok:true,version:'1.1.0',from:'1.0.0'});
 assert.deepEqual(setupArguments('C:\\a b\\奏'),['/P','/UPDATE','/D=C:\\a b\\奏']);
});
test('a setup that fails, is cancelled or skips a file leaves the old version working',async t=>{
 const cases={
   番号:async(_,root)=>{await writeFile(join(root,'runtime','tools','a.mjs'),'half');await rm(join(root,'kanade-desktop.exe'));return 2},
   一部:async(_,root)=>{await fill(root,'1.1.0');await writeFile(join(root,'runtime','node.exe'),'node 1.0.0');return 0},
   開始:async()=>{throw Error('blocked')}
 };
 for(const [word,setup] of Object.entries(cases)){
   const p=await place(t);let opened=0;
   const r=await install(p,{setup,open:async()=>opened++});
   assert.equal(r.ok,false);assert.match(r.reason,new RegExp(word));assert.equal(opened,1);
   assert.equal(await versionIn(p.root),'1.0.0');
   assert.equal(await readFile(join(p.root,'runtime','tools','a.mjs'),'utf8'),'a 1.0.0');
   assert.equal(await readFile(join(p.root,'kanade-desktop.exe'),'utf8'),'exe 1.0.0');
 }
});
test('a setup changed on disk is not run, and an app that stays open is not touched',async t=>{
 const p=await place(t);let ran=0,opened=0;const with_={setup:async()=>{ran++;return 0},open:async()=>opened++,limit:300};
 const open=await install({...p,pids:[process.pid]},with_);
 assert.match(open.reason,/閉じられなかった/);assert.equal(ran+opened,0);
 await writeFile(join(p.home,'Kanade_1.1.0_x64-setup.exe'),'other');
 assert.match((await install(p,with_)).reason,/一致しない/);assert.equal(ran,0);assert.equal(opened,1);
 await assert.rejects(install({...p,version:'../x'},with_));
});
test('going back works while a program of the installation is running',{skip:process.platform!=='win32',timeout:60000},async t=>{
 const held=[],hold=async file=>{
   await copyFile(process.execPath,file);
   const c=spawn(file,['-e','process.stdin.resume()'],{stdio:['pipe','ignore','ignore']});
   held.push(c);await new Promise((ok,no)=>c.once('spawn',ok).once('error',no));return c;
 };
 const p=await place(t),q=await place(t);
 try{
   // As the setup does it: the file in use is renamed and a new one takes its place.
   const node=join(p.root,'runtime','node.exe'),server=await hold(node),before=await readFile(node);
   await assert.rejects(copyFile(process.execPath,node),'Windows holds a program in use');
   const r=await install(p,{open:async()=>{},setup:async(_,root)=>{await rename(node,node+'.1.kanade-old');await fill(root,'1.1.0');return 2}});
   assert.equal(r.ok,false);assert.equal(server.exitCode,null);
   assert.ok(before.equals(await readFile(node)));
   // The file to be put back is itself in use.
   const other=join(q.root,'runtime','node.exe');
   await install(q,{open:async()=>{},setup:async()=>{await hold(other);return 1}});
   assert.equal(await readFile(other,'utf8'),'node 1.0.0');
   assert.equal((await readdir(join(q.root,'runtime'))).filter(f=>f.endsWith('.kanade-old')).length,1);
 }finally{for(const c of held){const end=new Promise(ok=>c.once('close',ok));c.kill();await end}}
});
test('sending or fetching content counts as work, regular questions do not',async t=>{
 const {transfer}=await import('../tools/vault.mjs');
 for(const u of ['part/v/0','get/v/1','publish/v','sound/part/s-1/2','sound/finish/s-1'])assert.match('/api/'+u,transfer);
 for(const u of ['list','joblist','joblisten','jobhealth','sound/notes','sound/list','sound/noted/a','who'])assert.doesNotMatch('/api/'+u,transfer);
});
