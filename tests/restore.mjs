import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {vault} from '../tools/vault.mjs';
import {history,sourceId} from '../tools/history.mjs';
import {restore} from '../tools/restore.mjs';
import {createScore,digest} from '../app/document.mjs';
import {edition} from '../app/edition.mjs';
import {study,xml} from '../app/score.mjs';

async function fixture(t,originalOnly=false){
 const root=await mkdtemp(join(tmpdir(),'kanade-restore-'));
 const backup=join(root,'Backup'),target=join(root,'Recovered'),old=join(root,'Lost');
 const store=vault(old),h=history(old,store,backup);
 t.after(async()=>{h.close();await rm(root,{recursive:true,force:true})});
 const bytes=Buffer.from('%PDF-1.4\n% synthetic\n%%EOF');
 const m={song:'new',version:'v1',title:'練習曲',part:'Violin',kind:'pdf',size:bytes.length,hash:await digest(new Blob([bytes]))};
 await store.save(m,bytes);
 await h.backupOriginal(m);
 const all=[];
 if(!originalOnly){
   const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'冬の演奏会'});
   Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'private.pdf',size:m.size}});
   const id=n=>'e-00000000-0000-0000-0000-'+String(n).padStart(12,'0');
   const base=edition(m,x,[],false,id(8));
   const a=edition(m,x,[base.id],false,id(7)),b=edition(m,null,[base.id],true,id(6));
   const merged=edition(m,x,[a.id,b.id],false,id(5));
   const limited=edition(m,x,[],false,id(4));
   x.title='新しい版';
   const last=edition(m,x,[],false,id(3));
   all.push(base,a,b,merged,limited,last);
   for(const e of all)await h.save(e,e===limited||e===last);
 }
 h.close();
 await rm(old,{recursive:true});
 await mkdir(join(backup,'.incoming-unfinished'));
 return {root,backup,target,m,bytes,all};
}

test('S08: recover from Backup alone including deleted, merged and PC-only editions',async t=>{
 const {root,backup,target,m,bytes,all}=await fixture(t);
 const original=await readFile(join(backup,all[0].id,'generation.json'));
 const env={...process.env,KANADE_BACKUP:join(root,'unused-backup'),KANADE_VAULT:join(root,'unused-vault')};
 const cli=spawnSync(process.execPath,['tools/restore.mjs',backup,target],{env,encoding:'utf8',windowsHide:true});
 assert.equal(cli.status,0,cli.stderr);
 assert.match(cli.stdout,/原本 1 件、編集 6 世代（うち PC 限定 2 世代）/);
 assert.deepEqual(await readFile(join(backup,all[0].id,'generation.json')),original);
 await assert.rejects(access(env.KANADE_BACKUP));
 await assert.rejects(access(env.KANADE_VAULT));
 const store=vault(target),h=history(target,store,join(target,'Backup'));
 try{
   assert.deepEqual(await store.read(m),bytes);
   const rows=await h.list(m.version);
   assert.deepEqual(rows.map(r=>r.id),all.map(e=>e.id));
   assert.deepEqual(rows.map(r=>r.local),[false,false,false,false,true,true]);
   assert.deepEqual(rows.map(r=>r.head),[false,false,false,true,false,false]);
   assert.ok(rows[2].deleted);
   for(const e of all){
     assert.deepEqual(await h.get(e.id),e);
     assert.deepEqual(await h.get(e.id,true),e);
   }
 }finally{h.close()}
 assert.deepEqual(await restore(join(target,'Backup'),join(root,'Again')),{originals:1,editions:6,local:2});
});

test('S08: original-only backup, existing and nested targets',async t=>{
 const {backup,target,m,bytes}=await fixture(t,true);
 await assert.rejects(restore(backup,join(backup,'inside')),/外/);
 assert.deepEqual(await restore(backup,target),{originals:1,editions:0,local:0});
 await assert.rejects(restore(backup,target),/新しい/);
 await access(join(target,'Editions','index.sqlite'));
 assert.deepEqual(await vault(target).read(m),bytes);
});

test('S08: interrupted backup on direct PC import only succeeds after replay',async t=>{
 const {root,m,bytes}=await fixture(t,true);
 const env={...process.env,KANADE_BACKUP:join(root,'separate'),KANADE_VAULT:join(root,'pc')};
 const child=`
   import {localApi} from './tools/vault.mjs';
   import {Readable} from 'node:stream';
   const meta=Buffer.from(JSON.stringify(${JSON.stringify(m)})),n=Buffer.alloc(4);
   n.writeUInt32BE(meta.length);
   const req=Readable.from([Buffer.concat([n,meta,Buffer.from(${JSON.stringify(Array.from(bytes))})])]);
   const origin='http://127.0.0.1';
   Object.assign(req,{url:'/vault/save',method:'POST',headers:{origin,'x-kanade':'1'}});
   await localApi(req,{setHeader(){},writeHead(n){this.code=n;return this},end(){console.log(this.code||200)}},origin);
 `;
 const save=()=>spawnSync(process.execPath,['--input-type=module','-e',child],{env,encoding:'utf8',windowsHide:true});
 await writeFile(env.KANADE_BACKUP,'unavailable');
 assert.equal(save().stdout.trim(),'507');
 const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'演奏会'});
 Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'copy.pdf',size:m.size}});
 const e=edition(m,x);
 const rescue=spawnSync(process.execPath,['--input-type=module','-e',`
   import {localApi} from './tools/vault.mjs';
   import {Readable} from 'node:stream';
   const req=Readable.from([Buffer.from(process.env.SYNTHETIC)]);
   const origin='http://127.0.0.1';
   Object.assign(req,{url:'/vault/rescue',method:'POST',headers:{origin,'x-kanade':'1'}});
   await localApi(req,{setHeader(){},writeHead(n){throw Error(String(n))},end(body){console.log(JSON.parse(body).id)}},origin);
 `],{env:{...env,SYNTHETIC:JSON.stringify(e)},encoding:'utf8',windowsHide:true});
 assert.equal(rescue.stdout.trim(),e.id,rescue.stderr);
 assert.deepEqual(await restore(join(env.KANADE_VAULT,'Rescue','Backup'),join(root,'isolated')),{originals:1,editions:1,local:1});
 await assert.rejects(access(join(env.KANADE_VAULT,'Editions',e.id)));
 await rm(env.KANADE_BACKUP);
 assert.equal(save().stdout.trim(),'200');
 assert.deepEqual(await restore(env.KANADE_BACKUP,join(root,'saved')),{originals:1,editions:0,local:0});
});

test('S08: replay parents before children even after clock reset',async t=>{
 const {backup,target,m,all}=await fixture(t);
 const file=join(backup,all[0].id,'generation.json');
 const data=JSON.parse(await readFile(file));
 delete data.checksum;
 data.order=Number.MAX_SAFE_INTEGER;
 data.checksum=createHash('sha256').update(JSON.stringify(data)).digest('hex');
 await writeFile(file,JSON.stringify(data));
 await restore(backup,target);
 const h=history(target,vault(target),join(target,'Backup'));
 try{
   const rows=await h.list(m.version);
   assert.equal(rows[0].id,all[0].id);
   assert.deepEqual(rows.filter(r=>r.head).map(r=>r.id),[all[3].id]);
 }finally{h.close()}
});

test('S08: damaged sources, generation data, side files or missing parents never publish a new vault',async t=>{
 const {root,backup,target,m,all}=await fixture(t);
 const dir=join(backup,all[0].id),source=join(backup,sourceId(m));
 const meta=join(dir,'generation.json');
 for(const file of [join(source,'original.pdf'),join(source,'version.json'),join(dir,'edition.json'),
                   join(dir,'edited.musicxml'),join(dir,'annotated.svg'),join(dir,'title.txt'),meta]){
   const bytes=await readFile(file);
   const damage=file===meta?JSON.stringify({...JSON.parse(bytes),local:true}):'corrupt';
   await writeFile(file,damage);
   await assert.rejects(restore(backup,target));
   await assert.rejects(access(target));
   const repaired=[],repair=id=>repaired.push(id);
   const dest=join(root,'repair');
   if(['edited.musicxml','annotated.svg','title.txt'].some(name=>file===join(dir,name))){
     await restore(backup,dest,{repair});
     assert.deepEqual(repaired,[all[0].id]);
     assert.deepEqual(await readFile(file.replace(backup,join(dest,'Backup'))),bytes);
     await rm(dest,{recursive:true});
   }else await assert.rejects(restore(backup,dest,{repair}));
   assert.equal(await readFile(file,'utf8'),damage);
   await writeFile(file,bytes);
 }
 await rm(dir,{recursive:true});
 await assert.rejects(restore(backup,target),/親世代/);
 assert.deepEqual(await readdir(root),['Backup']);
});

test('C1: recover a graph crossing XML and PDF sources, never another song',async t=>{
 const {root,backup,target,m,bytes}=await fixture(t,true);
 const lost=join(root,'second'),store=vault(lost),h=history(lost,store,backup);
 const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'合成'});
 const raw=Buffer.from(xml(x));
 const source={...m,kind:'musicxml',version:'sheet',size:raw.length,hash:await digest(new Blob([raw]))};
 const parent=edition(source,x);
 await store.save(source,raw);
 await h.save(parent);
 const foreign={...source,version:'other',song:'different'};
 await store.save(foreign,raw);
 await assert.rejects(h.save(edition(foreign,createScore({id:foreign.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'合成'}),[parent.id])),/変更元/);
 await store.save(m,bytes);
 Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'score.pdf',size:m.size}});
 const child=edition(m,x,[parent.id]);
 await h.save(child);
 h.close();
 await rm(lost,{recursive:true});
 await restore(backup,target);
 const restored=history(target,vault(target),join(target,'Backup'));
 try{
   const rows=await restored.list(source.version,true);
   assert.deepEqual(rows.map(r=>[r.id,r.head]),[[parent.id,false],[child.id,true]]);
   assert.deepEqual((await restored.get(child.id,true)).parents,[parent.id]);
 }finally{restored.close()}
});

test('N5: interrupted pruning, pinned and automatic metadata, default export repair',async t=>{
 const {root,backup,target,m,bytes}=await fixture(t,true);
 const lost=join(root,'lost2'),store=vault(lost),h=history(lost,store,backup);
 await store.save(m,bytes);
 const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'合成'});
 Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'original.pdf',size:m.size}});
 const parent=edition(m,x),manual=edition(m,x,[parent.id]),auto=edition(m,x,[parent.id]);
 await h.save(parent);
 await h.save(manual,true,true);
 await h.save(manual,true);
 const row=await h.save(auto,true,true);
 h.close();
 const trash=join(backup,'.trash-'+edition(m,x).id);
 await mkdir(trash);
 await writeFile(join(trash,'generation.json'),'incomplete');
 await mkdir(join(backup,edition(m,x).id));
 const file=join(backup,auto.id,'edited.musicxml');
 await rm(file);
 const cli=(...args)=>spawnSync(process.execPath,['tools/restore.mjs',...args,backup,target],{encoding:'utf8',windowsHide:true});
 assert.notEqual(cli('--strict').status,0);
 const result=cli();
 assert.equal(result.status,0,result.stderr);
 assert.match(result.stderr,/再生成.*1 世代/);
 const copy=history(target,vault(target),join(target,'Backup'));
 try{
   const rows=await copy.list(m.version);
   assert.equal(rows.length,3);
   assert.equal(rows[1].automatic,undefined);
   assert.equal(rows[2].automatic,row.automatic);
   assert.deepEqual(rows[2].parents,[parent.id]);
   assert.deepEqual(await copy.get(auto.id),auto);
 }finally{copy.close()}
});

test('N10: adopted XML survives queue loss and independent restore, corruption cannot be repaired from projection',async t=>{
 const {root,backup,target,m,bytes}=await fixture(t,true);
 const lost=join(root,'lost2'),store=vault(lost),h=history(lost,store,backup);
 await store.save(m,bytes);
 const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'合成'});
 Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'original.pdf',size:m.size}});
 const raw=Buffer.from('<score-partwise><!-- synthetic --></score-partwise>'),hash=createHash('sha256').update(raw).digest('hex');
 const dir=join(lost,'Yui','j-123-1');
 await mkdir(dir,{recursive:true});
 const result=join(dir,'result.musicxml');
 x.measures[0].recognition={id:'j-123',attempt:1,remote:false,hash};
 const e=edition(m,x);
 await writeFile(result,'other');
 await assert.rejects(h.save(e,true),/認識原文/);
 await writeFile(result,raw);
 await h.save(e,true);
 await rm(result);
 await h.save(edition(m,x));
 h.close();
 await rm(lost,{recursive:true});
 const file=join(backup,e.id,'recognized.musicxml');
 assert.deepEqual(await readFile(file),raw);
 await writeFile(file,'other');
 await assert.rejects(restore(backup,target,{repair:()=>{}}));
 await writeFile(file,raw);
 await restore(backup,target);
 const copy=history(target,vault(target),join(target,'Backup'));
 try{
   assert.deepEqual(await copy.recognition(m.song,hash),raw);
   await assert.rejects(copy.recognition('other',hash));
   assert.deepEqual(await readFile(join(target,'Editions',e.id,'recognized.musicxml')),raw);
   assert.deepEqual(await copy.get(e.id,true),e);
 }finally{copy.close()}
});
test('a PC taken along keeps an edition without what Yui read; the host still insists on it',async t=>{
 const {root,m,bytes}=await fixture(t,true),away=join(root,'away'),store=vault(away),h=history(away,store,join(away,'Backup'));
 try{
 await store.save(m,bytes);
 const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'合成'});
 Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'original.pdf',size:m.size}});
 x.measures[0].recognition={id:'j-123',attempt:1,remote:false,hash:'a'.repeat(64)};
 const e=edition(m,x);
 await assert.rejects(h.save(e),error=>error.missingRecognition===true);
 assert.equal((await h.save(e,false,false,{copy:true})).id,e.id);
 assert.deepEqual(await h.get(e.id),e);assert.equal((await h.list(m.version)).length,1);assert.deepEqual(await h.get(e.id,true),e);
 // Received again, and corrected on the road: both go on without it.
 await h.save(e,false,false,{copy:true});const next=edition(m,x);next.parents=[e.id];
 await h.save(next,false,false,{copy:true});assert.equal((await h.get(next.id)).score.measures[0].recognition.id,'j-123');
 // A malformed mark, or a wrong file, is still refused.
 const odd=structuredClone(x);odd.measures[0].recognition={...x.measures[0].recognition,id:'../x'};
 await assert.rejects(async()=>h.save(edition(m,odd),false,false,{copy:true}));await assert.rejects(h.save(edition(m,x),false,false,{copy:true,recognized:Buffer.from('<x/>')}));
 }finally{h.close()}
});
test('the running server: only a PC taken along takes an edition without what Yui read',async t=>{
 const {root,m,bytes}=await fixture(t,true),{spawn}=await import('node:child_process'),{createServer}=await import('node:net'),{fileURLToPath}=await import('node:url');
 const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'合成'});
 Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'original.pdf',size:m.size}});x.measures[0].recognition={id:'j-123',attempt:1,remote:false,hash:'a'.repeat(64)};
 const e=edition(m,x),head=Buffer.from(JSON.stringify(m)),size=Buffer.alloc(4);size.writeUInt32BE(head.length);
 for(const [role,status] of [['host',424],['travel',200]]){
   const home=join(root,'server-'+role),port=await new Promise(ok=>{const s=createServer().listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>ok(port))})}),origin='http://127.0.0.1:'+port;
   await mkdir(home,{recursive:true});await writeFile(join(home,'role.json'),JSON.stringify({mark:'b'.repeat(64),role,name:'',origin:''}));
   const c=spawn(process.execPath,[fileURLToPath(new URL('../tools/serve.mjs',import.meta.url))],{env:{...process.env,KANADE_TEST_PORT:String(port),KANADE_VAULT:home,KANADE_DIST:home,KANADE_COMPOSE:join(home,'c'),KANADE_BACKUP:join(home,'Backup')},stdio:['ignore','pipe','inherit']}),ended=new Promise(ok=>c.on('close',ok));
   try{
     await new Promise((ok,no)=>{c.stdout.once('data',ok);c.once('close',()=>no(Error('stopped')))});
     const post=(path,body)=>fetch(origin+path,{method:'POST',headers:{origin,'x-kanade':'1'},body});
     assert.equal((await post('/vault/save',Buffer.concat([size,head,bytes]))).status,200,role);
     const r=await post('/vault/edition',JSON.stringify({revision:e,local:false}));assert.equal(r.status,status,role);if(status===200)assert.equal((await r.json()).id,e.id);
   }finally{c.kill();await ended}
 }
});
