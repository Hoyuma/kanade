import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {vault} from '../tools/vault.mjs';
import {history} from '../tools/history.mjs';
import {createScore,digest,readRecord,annotation} from '../app/document.mjs';
import {study} from '../app/score.mjs';
import {edition,verifyEdition,combineInk} from '../app/edition.mjs';
import {applyEdition,changed,delivered} from '../app/editions.mjs';

async function fixture(){
 const bytes=Buffer.from('%PDF-1.4\n% synthetic\n%%EOF');
 const m={song:'piece',version:'v1',title:'木漏れ日',part:'Violin',kind:'pdf',size:bytes.length,hash:await digest(new Blob([bytes]))};
 const x=createScore({id:m.song,bars:study(),bass:false,title:m.title,part:m.part,genre:'Study',concert:'冬の演奏会'});
 Object.assign(x,{sourceId:m.version,sourceHash:m.hash,file:{name:'private.pdf',size:m.size}});
 return {x,m,bytes};
}

test('S04: version binding and merge only independent ink additions',async()=>{
 const {m,x}=await fixture();
 const base=edition(m,x);
 assert.ok(!JSON.stringify(base).includes('private.pdf'));
 const detached=readRecord({...base.score,file:null});
 assert.deepEqual(edition(m,detached).score,base.score);
 assert.equal(detached.file,null);
 const child=(text)=>{
   const y=readRecord(structuredClone(base.score));
   y.notes.push(...annotation(y,{at:0,j:0,bpm:80,text}));
   return edition(m,y,[base.id]);
 };
 const a=child('up'),b=child('down');
 assert.deepEqual(combineInk(base,a,b).notes.map(n=>n.text),['up','down']);
 const c=readRecord(structuredClone(b.score));
 c.measures[1].events[0].a=1;
 assert.equal(combineInk(base,a,edition(m,c,[base.id])),undefined);
 assert.throws(()=>verifyEdition(m,{...a,score:{...a.score,sourceId:'wrong'}}));
 assert.throws(()=>verifyEdition(m,{...a,parents:[a.id]}));
 assert.throws(()=>verifyEdition(m,{...a,score:{...a.score,musicxml:'wrong'}}));
 assert.equal(combineInk(base,a,edition(m,null,[base.id],true)),undefined);
});
test('S05: out-of-order acknowledgement cannot clear a later edit',()=>{
 const d={serial:7,pending:{serial:7,revision:{id:'first'}}};
 assert.equal(delivered(d,{id:'late'}),d);
 assert.ok(delivered(changed(d),{id:'first',saved:true}).dirty);
 assert.equal(delivered(d,{id:'first'}).dirty,false);
 const resolving={...d,base:'before',pending:{...d.pending,replacing:true}};
 const late=delivered(changed(resolving),{id:'first',saved:true});
 assert.equal(late.base,'before');
 assert.equal(late.dirty,true);
});
test('S05/S08: failed backup, interrupted staging, replay, standard files and independent restore',async t=>{
 const {m,x,bytes}=await fixture();
 const root=await mkdtemp(join(tmpdir(),'kanade-editions-'));
 const v=vault(root),backup=join(root,'separate'),h=history(root,v,backup);
 t.after(async()=>{h.close();await rm(root,{recursive:true,force:true})});
 const a=edition(m,x);
 await assert.rejects(h.save(a));
 await v.save(m,bytes);
 await writeFile(backup,'simulate unwritable volume');
 await assert.rejects(h.save(a));
 assert.deepEqual(await h.list(m.version),[]);
 await rm(backup);
 await mkdir(join(root,'Editions','.incoming-stopped'));
 const receipt=await h.save(a);
 assert.deepEqual(await h.save(a),receipt);
 assert.equal((await h.list(m.version)).length,1);
 assert.deepEqual(await h.get(a.id),a);
 const b=edition(m,x,[a.id]);
 await h.save(b);
 assert.deepEqual((await h.list(m.version)).map(r=>r.head),[false,true]);
 await assert.rejects(h.save({...b,parents:[]}));
 const dir=join(root,'Editions',a.id);
 assert.match(await readFile(join(dir,'edited.musicxml'),'utf8'),/<score-partwise/);
 assert.match(await readFile(join(dir,'annotated.svg'),'utf8'),/^<svg/);
 await writeFile(join(dir,'edited.musicxml'),'corrupt');
 await rm(join(dir,'annotated.svg'));
 await writeFile(join(dir,'title.txt'),'external title');
 await assert.rejects(h.get('invalid'));
 assert.deepEqual(await h.get(a.id),a);
 assert.deepEqual(await h.save(a),{...receipt,head:false});
 const saved=await readdir(dir);
 for(const name of ['edited.musicxml','annotated.svg','title.txt']){
   assert.deepEqual(await readFile(join(dir,name)),await readFile(join(backup,a.id,name)));
 }
 for(const [name,text] of [['edited.musicxml','corrupt'],['title.txt','external title']]){
   const preserved=saved.find(file=>file.startsWith('external-')&&file.endsWith(name));
   assert.equal(await readFile(join(dir,preserved),'utf8'),text);
 }
 assert.deepEqual((await h.list(m.version)).map(r=>r.head),[false,true]);
 assert.deepEqual(await h.get(a.id,true),a);
 const source=(await readdir(backup)).find(n=>n.startsWith('source-'));
 assert.deepEqual(await readFile(join(backup,source,'original.pdf')),bytes);
});

test('N15: an unverified backup or edition cannot authorize repair of a synced export',async t=>{
 const {m,x,bytes}=await fixture();
 const root=await mkdtemp(join(tmpdir(),'kanade-damaged-'));
 const v=vault(root),backup=join(root,'Backup'),h=history(root,v,backup);
 t.after(async()=>{h.close();await rm(root,{recursive:true,force:true})});
 await v.save(m,bytes);
 const e=edition(m,x);
 await h.save(e);
 const dir=join(root,'Editions',e.id),copy=join(backup,e.id);
 const file=join(dir,'edited.musicxml');
 await writeFile(file,'hand edit');
 for(const target of [join(copy,'generation.json'),join(copy,'edition.json'),join(copy,'edited.musicxml'),join(dir,'edition.json')]){
   const intact=await readFile(target);
   await writeFile(target,'damaged');
   await assert.rejects(h.get(e.id),{editionDamaged:true});
   assert.equal(await readFile(file,'utf8'),'hand edit');
   await writeFile(target,intact);
 }
 await h.save(e);
 assert.equal(await readFile(file,'utf8'),e.score.musicxml);
 assert.equal((await h.list(m.version)).length,1);
});

test('H1: trim only auto revisions, pin manual saves, invalidate checked originals on change',async t=>{
 const {m,x,bytes}=await fixture();
 const root=await mkdtemp(join(tmpdir(),'kanade-auto-'));
 const v=vault(root),backup=join(root,'Backup');
 let reads=0;
 const h=history(root,{...v,read:m=>{reads++;return v.read(m)}},backup);
 t.after(async()=>{h.close();await rm(root,{recursive:true,force:true})});
 await v.save(m,bytes);
 const head=edition(m,x);
 await h.save(head);
 const initial=edition(m,x);
 await h.save(initial,true,true);
 await h.save(initial,true,false);
 for(let n=0;n<16;n++){
   x.title='Auto '+n;
   await h.save(edition(m,x),true,true);
 }
 assert.equal(reads,1);
 const rows=await h.list(m.version);
 assert.equal(rows.filter(r=>r.automatic).length,12);
 assert.deepEqual(rows.filter(r=>!r.automatic).map(r=>r.id),[head.id,initial.id]);
 for(const dir of ['Editions','Backup'])
   assert.equal((await readdir(join(root,dir))).filter(id=>id.startsWith('e-')).length,14);
 const original=(await readdir(root)).find(s=>s.length===64);
 await writeFile(join(root,original,'original.pdf'),'bad');
 await assert.rejects(h.save(edition(m,x),true));
 assert.equal(reads,2);
});

test('T10: an ensemble revision binds the original, retains redo and never leaks into an older edition',async()=>{
 const {x,m}=await fixture();
 m.kind='mxl';x.sourceId=x.sourceHash=null;delete x.file;
 const base=edition(m,x);
 const redo={kind:'staff',serial:2,from:'1',to:'2'};
 const change={serial:1,from:[28,0],to:[27,-.5]};
 x.ensemble={hash:m.hash,draft:{version:1,undo:[change],redo:[redo]}};
 const newer=edition(m,x,[base.id]);
 assert.equal(newer.score.schemaVersion,3);
 assert.throws(()=>verifyEdition(m,{...newer,score:{...newer.score,schemaVersion:2}}));
 const restored=readRecord(JSON.parse(JSON.stringify(newer.score)));
 assert.deepEqual(restored.ensemble,x.ensemble);
 assert.equal(combineInk(base,base,newer),undefined);
 assert.throws(()=>verifyEdition({...m,hash:'a'.repeat(64)},{...newer,hash:'a'.repeat(64)}));
 for(const bad of [{version:2},{undo:[{...change,serial:-1}]},{redo:[{...redo,to:'0'}]},
     {undo:[{...change,to:[27,NaN]}]},{undo:[{...change,other:'untrusted'}]},
     {redo:new Array(4097).fill(redo)},{redo:[null]}]){
   const score=structuredClone(newer.score);
   Object.assign(score.ensemble.draft,bad);
   assert.throws(()=>verifyEdition(m,{...newer,score}));
 }
 applyEdition(restored,readRecord(base.score));
 assert.ok(!Object.hasOwn(restored,'ensemble'));
 assert.deepEqual(edition(m,restored,[newer.id]).score,base.score);
 applyEdition(restored,readRecord(newer.score));
 assert.deepEqual(restored.ensemble.draft.redo,[redo]);
});
