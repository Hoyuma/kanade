import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {vault} from '../tools/vault.mjs';
import {digest} from '../app/document.mjs';
import {asset,manifest,chunkSize} from '../app/asset.mjs';
import {upload,retrieve,acknowledge} from '../app/sync.mjs';

async function example(version='v1'){
 const bytes=Buffer.from('%PDF-1.4\n% synthetic\n%%EOF');
 const file=new Blob([bytes]);
 const meta={song:'s1',version,kind:'pdf',size:file.size,hash:await digest(file),title:'../test',part:'vn'};
 return {bytes,file,meta};
}

test('PC vault verifies the original, retries idempotently and never replaces a damaged copy',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'kanade-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const {bytes,meta}=await example();
 const v=vault(folder);
 await assert.rejects(v.save(meta,Buffer.from('incorrect')));
 assert.deepEqual(await v.list(),{versions:[],skipped:[]});
 await v.save({...meta,private:'memo'},bytes);
 await v.save(meta,bytes);
 assert.deepEqual(await v.list(),{versions:[meta],skipped:[]});
 assert.deepEqual(await v.read(meta),bytes);
 const [name]=await readdir(folder);
 assert.match(name,/^[a-f0-9]{64}$/);
 await writeFile(join(folder,name,'original.pdf'),'damaged');
 await assert.rejects(v.read(meta));
 await assert.rejects(v.save(meta,bytes));
 await assert.rejects(v.save({...meta,kind:'jpg'},bytes));
});
test('one unreadable vault folder is reported and skipped, never rewritten',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'kanade-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 const v=vault(folder);
 assert.deepEqual(await v.list(),{versions:[],skipped:[]});
 const a=await example('v1'),b=await example('v2');
 await v.save(a.meta,a.bytes);
 await v.save(b.meta,b.bytes);
 const [broken]=await readdir(folder);
 await writeFile(join(folder,broken,'version.json'),'{broken');
 const fake=join(folder,'f'.repeat(64));
 await mkdir(fake);
 await writeFile(join(fake,'version.json'),JSON.stringify(a.meta));
 const {versions,skipped}=await v.list();
 assert.equal(versions.length,1);
 assert.deepEqual(skipped.sort(),[broken,'f'.repeat(64)].sort());
 assert.equal(await readFile(join(folder,broken,'version.json'),'utf8'),'{broken');
});
test('original metadata is bounded and excludes edits, device state and local paths',async()=>{
 const {meta}=await example();
 const h=meta.hash;
 assert.deepEqual(asset({...meta,notes:['private'],file:'private',allowed:true}),meta);
 for(const change of [{version:'../x'},{hash:'bad'},{kind:'svg'},{size:chunkSize*24+1},{kind:'musicxml',size:chunkSize+1}])
   assert.throws(()=>asset({...meta,...change}));
 assert.throws(()=>manifest({...meta,chunks:[h,h]}));
 assert.throws(()=>manifest({...meta,chunks:[]}));
 assert.equal(manifest({...meta,size:chunkSize*24,chunks:Array(24).fill(h)}).chunks.length,24);
});
test('local-only sends nothing, including the index. Recheck permission at every request',async()=>{
 const {meta,file}=await example(),requests=[];
 let allowed=false;
 const send=async(path,body)=>{
   requests.push(path);
   assert.ok(!body.includes('private'));
   allowed=false;
   return Response.json({received:[],accepted:false});
 };
 await assert.rejects(upload(meta,file,()=>allowed,send),/許可/);
 assert.deepEqual(requests,[]);
 allowed=true;
 await assert.rejects(upload({...meta,notes:['private']},file,()=>allowed,send),/許可/);
 assert.deepEqual(requests,['begin/v1']);
});
test('download and PC acknowledgement are bound to the exact original',async()=>{
 const {meta,file}=await example();
 await assert.rejects(retrieve(meta,false,()=>new Response('bad')),/一致/);
 const result=await retrieve(meta,false,()=>new Response(file));
 assert.equal(await digest(result),meta.hash);
 const current={...meta,accepted:true,allowed:true};
 await assert.rejects(acknowledge(current),/PC/);
 await assert.rejects(acknowledge({...current,pc:true},()=>Response.json({...meta,version:'other',saved:true})),/再試行/);
});
