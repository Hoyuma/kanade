import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {vault} from '../tools/vault.mjs';
import {history} from '../tools/history.mjs';
import {queue} from '../tools/jobs.mjs';
import {createScore,digest,uid,hydrate,validate} from '../app/document.mjs';
import {study,xml} from '../app/score.mjs';
import {edition,combineInk} from '../app/edition.mjs';
import {pageNote} from '../app/page-ink.mjs';
import {requestSpec,jobBase,resultData} from '../app/jobs.mjs';
import {prepareReview,decide} from '../app/rehearsal.mjs';
import {plans,position,selectPlan,csv} from '../app/practice.mjs';

async function fixture(){
 const c=createScore({title:'Synthetic',concert:'D',genre:'test',part:'vn',bass:false,bars:study()});
 const raw=Buffer.from('%PDF-1.4\n% synthetic\n%%EOF');
 const m={song:c.id,version:uid('s'),hash:await digest(new Blob([raw])),title:c.title,part:c.part,size:raw.length,kind:'pdf'};
 c.sourceId=m.version;c.sourceHash=m.hash;c.file={name:'synthetic.pdf',size:m.size};
 const e=edition(m,c),id=uid('job');
 const spec=requestSpec({id,version:m.version,song:m.song,hash:m.hash,revision:e.id,base:await jobBase(c),
   op:'batch',targets:[{index:1,measure:c.measures[1].id,kinds:['音高'],text:'1音目はファ♯'}],context:'',pages:''});
 return {raw,m,c,e,id,spec};
}
async function spool(t,run){
 const home=await mkdtemp(join(tmpdir(),'kanade-jobs-'));
 const store=vault(home),revisions=history(home,store);
 const q=await queue(store,home,revisions,run);
 t.after(async()=>{q.close();revisions.close();await rm(home,{recursive:true,force:true})});
 return {home,store,revisions,dispatch:(op,data)=>q.dispatch('/vault/job'+op,data)};
}
const pause=()=>new Promise(r=>setTimeout(r,15));
async function until(action){
 for(let i=0;i<200;i++){if(await action())return;await pause()}
 assert.fail('Timed out waiting for queue');
}
test('K07: stored ranges follow measure IDs and never silently include inserted bars',async()=>{
 const {c}=await fixture();
 const prefs=plans(),params={bpm:76,target:120,step:4,lead:true,tick:true,loop:false};
 const plan=selectPlan(c,prefs,2,3,params);
 plan.completed++;
 assert.equal(selectPlan(c,prefs,2,3,{...params,bpm:80}),plan);
 const saved=plans(structuredClone(prefs));
 assert.equal(saved.active,plan.id);assert.equal(saved.plans.length,1);
 assert.equal(saved.plans[0].completed,1);
 c.measures.unshift({id:uid('m')});c.title='=2+2';
 assert.deepEqual(position(c,saved.plans[0]),{first:3,last:4,label:'3〜4'});
 assert.ok(csv(c,saved).includes('"\'=2+2","vn","3","4","80","120","4","1"'));
 c.measures.splice(3,0,{id:uid('m')});
 assert.equal(position(c,saved.plans[0]),undefined);
 assert.throws(()=>selectPlan(c,prefs,3,2,params));
 plan.bpm=Number.NaN;
 assert.deepEqual(plans(prefs),{active:null,plans:[]});
});
test('S10: job requires verified PC source + edition, replays exactly once and saves a standard file',async t=>{
 const {raw,m,c,e,id,spec}=await fixture();
 let runs=0;
 const {home,store,revisions,dispatch}=await spool(t,async(task,bytes,update)=>{
   assert.equal(task.xml,xml(c));assert.deepEqual(bytes,raw);runs++;
   update({stage:'processing'});return {xml:task.xml,report:['ok'],temporaryImage:'must not persist'};
 });
 const submit=()=>dispatch('submit',{id,spec,remote:true});
 await assert.rejects(submit());
 await store.save(m,raw);
 await assert.rejects(submit());
 assert.equal(runs,0);
 await revisions.save(e);
 await Promise.all([submit(),submit()]);
 await until(async()=> (await submit()).state==='done');
 assert.equal(runs,1);
 await assert.rejects(dispatch('submit',{id,spec:{...spec,context:'changed'},remote:true}));
 await assert.rejects(dispatch('result',{id}));
 assert.equal((await dispatch('result',{id,remote:true})).xml,xml(c));
 const dir=join(home,'Yui',id+'-1');
 assert.deepEqual((await readdir(dir)).sort(),['report.json','result.musicxml']);
 assert.equal(await readFile(join(dir,'result.musicxml'),'utf8'),xml(c));
 assert.doesNotMatch(await readFile(join(dir,'report.json'),'utf8'),/temporaryImage/);
});
test('S10: failed attempts retain progress and cancellation wins over a delayed result',async t=>{
 const {raw,m,c,e,id,spec}=await fixture();
 let finish,runs=0;
 const {store,revisions,dispatch}=await spool(t,async(task,bytes,update)=>{
   if(!runs++){update({stage:'working',count:1,total:3});throw Error('interrupted')}
   return new Promise(r=>{finish=r});
 });
 await store.save(m,raw);await revisions.save(e,true);
 const submit=()=>dispatch('submit',{id,spec});
 await submit();
 await until(async()=> (await submit()).state==='failed');
 assert.equal((await submit()).count,1);
 await dispatch('retry',{id});
 await until(()=>finish);
 const body={id,attempt:2};
 await dispatch('cancel',body);
 finish({xml:xml(c)});
 await pause();await pause();
 await assert.rejects(dispatch('result',body));
 assert.equal((await dispatch('list',{version:m.version}))[0].state,'cancelled');
});
test('S10/S11: review validates the edited range, source version, protected pitches and decision undo snapshots',async()=>{
 const {c,spec}=await fixture();
 const row={spec,state:'done'};
 const proposal={bars:structuredClone(c.bars),measureIds:c.measures.map(m=>m.id),numbers:c.measures.map(m=>m.number),
   meters:c.meters,clefs:c.clefs,attributes:c.measures.map(()=>({}))};
 proposal.bars[1][0].p++;
 const before=structuredClone(c);
 const reviewed=await prepareReview(c,row,proposal,{});
 assert.deepEqual(reviewed.bars,c.bars);
 const stale=hydrate(structuredClone(reviewed));stale.sourceId=uid('s');
 assert.throws(()=>decide(stale,1,'accepted'));
 const invalid=hydrate(structuredClone(reviewed));invalid.measures[1].review.changes[0].to=[57,0];
 assert.throws(()=>validate(invalid));
 decide(reviewed,1,'held');decide(reviewed,1,'accepted');
 assert.equal(reviewed.bars[1][0].p,c.bars[1][0].p+1);
 assert.deepEqual(hydrate(before).bars,c.bars);
 await assert.rejects(prepareReview(c,{...row,state:'cancelled'},proposal,{}));
 await assert.rejects(prepareReview(hydrate({...c,sourceId:uid('s')}),row,proposal,{}));
 proposal.bars[0][0].p++;
 await assert.rejects(prepareReview(c,row,proposal,{}));
 proposal.bars[0][0].p--;
 c.bars[1][0].manual=true;
 await assert.rejects(prepareReview(c,row,proposal,{}));
 spec.base=await jobBase(c);
 await assert.rejects(prepareReview(c,row,proposal,{}));
 assert.throws(()=>resultData({xml:xml(c),boxes:{0:{page:1,x:.9,y:0,w:.2,h:.1}}}));
});
test('S11: keep the old source and late marks when a compact edition is proposed',async t=>{
 const {store,revisions}=await spool(t);
 const {m,raw,c,e}=await fixture();
 await store.save(m,raw);await revisions.save(e);
 const compact=Buffer.from('%PDF-1.4\n%%EOF');
 const hash=await digest(new Blob([compact]));
 const candidate={...m,version:uid('s'),hash,size:compact.length};
 const other=hydrate({...structuredClone(c),sourceId:candidate.version,sourceHash:hash,file:{name:c.file.name,size:compact.length}});
 const next=edition(candidate,other);
 await store.save(candidate,compact);await revisions.save(next);
 c.notes.push(pageNote(c,1,{x:.75,y:.2},{text:'A',layer:'source',color:2,bpm:76}));
 const late=edition(m,c,[e.id]);
 await revisions.save(late);
 assert.equal(combineInk(e,next,late),undefined);
 assert.deepEqual(await store.read(m),raw);assert.deepEqual(await store.read(candidate),compact);
 assert.equal((await revisions.get(late.id)).score.notes[0].sourceId,m.version);
 assert.deepEqual((await revisions.get(next.id)).score.notes,[]);
});
test('Cloud S10: queued beyond 24h, no claim before PC verification, no result after cancellation', async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {jobs}=await import('../cloud/jobs.mjs');
 const {m,spec,id,e}=await fixture();
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE uploads(version,metadata,saved,accepted); CREATE TABLE edits(id,song,version,hash,deleted,head,saved)');
 db.prepare('INSERT INTO uploads VALUES(?,?,0,1)').run(m.version,JSON.stringify(m));
 db.prepare('INSERT INTO edits VALUES(?,?,?,?,0,1,0)').run(e.id,m.song,m.version,m.hash);
 const sql={exec(q,...args){
   const rows=db.prepare(q).all(...args);
   rows.toArray=()=>rows;
   return rows;
 }};
 let cancel;
 const bucket={put:async()=>{if(cancel)await cancel()}};
 function request(op,data,pc=true,version=id){
   const body=JSON.stringify(data);
   return jobs({req:new Request('https://example.invalid/',{method:'POST',body,headers:{'content-length':String(Buffer.byteLength(body))}}),
     pc,device:pc?'pc':'phone',denied:()=>false,op:'job'+op,version,sql,bucket,prefix:'test/'});
 }
 const attempt={attempt:1};
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 assert.equal((await request('submit',spec,false)).status,200);
 assert.equal((await request('submit',{...spec,context:'other'},false)).status,409);
 t.mock.timers.tick(26*60*60*1000);
 assert.deepEqual((await (await request('list',{},true,null)).json()).map(r=>r.spec),[spec]);
 assert.equal((await request('claim',attempt)).status,409);
 db.exec('UPDATE uploads SET saved=1');
 assert.equal((await request('claim',attempt)).status,409);
 db.exec('UPDATE edits SET saved=1');
 assert.equal((await request('claim',attempt,false)).status,403);
 assert.equal((await request('claim',attempt)).status,200);
 assert.equal((await request('fail',{...attempt,reason:'interrupted'})).status,200);
 assert.equal((await request('retry',attempt,false)).status,200);
 assert.equal((await request('claim',attempt)).status,409);
 assert.equal((await request('claim',{attempt:2})).status,200);
 cancel=()=>request('cancel',{attempt:2},false);
 assert.equal((await request('done',{attempt:2,result:{xml:e.score.musicxml}})).status,409);
 assert.equal((await request('result',{},false)).status,409);
});
